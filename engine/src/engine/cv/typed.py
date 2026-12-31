"""A first CV for someone who has none: their own words, kept as a small Word file.

From there it is a CV like any other: stored, read, shown to the person to check, and
deleted the same way. Nothing is added to what they wrote but one heading.
"""

import io
from typing import Annotated

from docx import Document
from pydantic import BaseModel, ConfigDict, StringConstraints, ValidationError

from engine.cv.extract import normalise
from engine.errors import ApiError

# The web app knows a typed CV by this name (`lib/first-visit.ts`).
FILENAME = "My work, in my words.docx"
HEADING = "Work experience"
MIN_CHARS = 10
MAX_CHARS = 4000


class TypedIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=MIN_CHARS, max_length=MAX_CHARS
        ),
    ]


def typed_cv(body: object) -> bytes:
    """The Word file, or one plain refusal."""
    try:
        text = normalise(TypedIn.model_validate(body).text)
    except ValidationError:
        text = ""
    if len(text) < MIN_CHARS:
        raise ApiError(
            422, "validation_failed", "Say a little more about your work."
        ) from None
    document = Document()
    document.add_heading(HEADING, level=1)
    for line in text.split("\n"):
        if line:
            document.add_paragraph(line)
    out = io.BytesIO()
    document.save(out)
    return out.getvalue()
