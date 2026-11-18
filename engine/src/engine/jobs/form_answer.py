"""Draft the answer to one open question on an application form, from confirmed facts.

The browser extension sends the page address and the question's text. If the person
saved that job, the saved posting and only the facts they confirmed or edited go to
the same writer and fact checker the application kit uses. The result is a suggestion:
the text, the facts it cites, and any flags the fact check raised. A job that is not
saved is "not matched". The question and the draft are never logged. One drafted answer
is one model call, counted with the person's other tailoring work; a failed one is
never counted.
"""

import uuid
from typing import Any
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.ext.asyncio import AsyncSession

from engine.ai.config import Env
from engine.ai.provider import AiProvider
from engine.db import Database
from engine.errors import ApiError
from engine.jobs import kit_write
from engine.jobs.eval_evidence import load_facts
from engine.jobs.kit_write import MAX_QUESTION_CHARS, PostingIn
from engine.jobs.models import MAX_URL_CHARS, url_key
from engine.jobs.resume_for_url import _find_job
from engine.profile.service import _validated, latest_profile


class FormAnswerIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    url: str = Field(min_length=1, max_length=MAX_URL_CHARS)
    question: str = Field(min_length=3, max_length=MAX_QUESTION_CHARS)


class FormAnswerOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    matched: bool
    job_id: uuid.UUID | None = Field(default=None, serialization_alias="jobId")
    text: str = ""
    sources: list[dict[str, str]] = Field(default_factory=list)
    # Why the person should check it: "no_source", "unsupported_number", ...
    flags: list[str] = Field(default_factory=list)
    numbers: list[str] = Field(default_factory=list)


async def form_answer(
    *,
    user_id: uuid.UUID,
    body: dict[str, object],
    database: Database,
    env: Env | None = None,
    provider: AiProvider | None = None,
) -> FormAnswerOut:
    wanted = _validated(FormAnswerIn, body)
    try:
        key = url_key(wanted.url)
    except ValueError:
        return FormAnswerOut(matched=False)
    if key is None or not urlsplit(key).hostname:
        return FormAnswerOut(matched=False)
    async with AsyncSession(database.engine) as session:
        job = await _find_job(session, user_id, key)
        if job is None:
            return FormAnswerOut(matched=False)
        profile = await latest_profile(session, user_id)
        facts = await load_facts(session, user_id, profile.id) if profile else []
        if profile is None or not facts:
            raise ApiError(
                409, "no_confirmed_profile", "Confirm some of your profile first."
            )
        job_id = job.id
        posting = PostingIn(
            company=job.company,
            title=job.title,
            location=job.location,
            description=job.description,
        )
        session.expunge_all()
    written = await kit_write.write_answers(
        kit_write.kit_input(posting, facts, [wanted.question]),
        facts,
        user_id=user_id,
        database=database,
        env=env,
        provider=provider,
    )
    answer: dict[str, Any] = written.content["answers"][0]
    return FormAnswerOut(
        matched=True,
        job_id=job_id,
        text=answer["text"],
        sources=answer["sources"],
        flags=[str(f) for f in answer["flags"]],
        numbers=[str(n) for n in answer["numbers"]],
    )
