"""Run one model task for one user.

Validate the input, reuse a cached result if there is one, otherwise call the
configured model, validate the JSON reply (one retry), write a usage row for every
response and cache the validated output. Prompts, inputs and outputs are never
logged and never written to the ledger.
"""

import asyncio
import hashlib
import json
import logging
import time
import uuid
import weakref
from collections.abc import Awaitable
from dataclasses import dataclass
from decimal import Decimal
from typing import Any, ClassVar

from pydantic import BaseModel, ValidationError
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from engine import quota
from engine.ai.config import (
    Env,
    ModelSetting,
    cost_usd,
    create_provider,
    read_paid_tier,
    read_tier,
)
from engine.ai.errors import (
    AiInputInvalidError,
    AiOutputInvalidError,
    AiUnavailableError,
)
from engine.ai.json import parse_model_output
from engine.ai.provider import AiProvider, AiRequest
from engine.ai.tasks import AiTask
from engine.db import Database
from engine.models import AiCache, UsageEvent

log = logging.getLogger("engine")

_JSON_INSTRUCTION = (
    "Reply with a single JSON object and nothing else: no prose, no code fences."
)


@dataclass(frozen=True)
class RunResult[O: BaseModel]:
    output: O
    cache_hit: bool
    prompt_version: str
    usage_event_id: uuid.UUID


def canonical_json(value: Any) -> str:
    """JSON with object keys sorted, so equal inputs always hash equally.

    NaN and infinity are refused rather than collapsed, so two different inputs can
    never share a cache key.
    """
    return json.dumps(
        value,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        allow_nan=False,
    )


def cache_key_for(task: str, prompt_version: str, model: str, input_: Any) -> str:
    material = canonical_json(
        {
            "task": task,
            "promptVersion": prompt_version,
            "model": model,
            "input": input_,
        }
    )
    return hashlib.sha256(material.encode()).hexdigest()


@dataclass(frozen=True)
class _Ledger:
    """The ledger columns that stay the same for every row of one run."""

    user_id: uuid.UUID
    workflow: str
    provider: str
    model: str
    prompt_version: str


async def _record(
    database: Database,
    base: _Ledger,
    *,
    tokens_in: int,
    tokens_out: int,
    cost: Decimal | None,
    cache_hit: bool,
    outcome: str = "ok",
) -> uuid.UUID:
    async with AsyncSession(database.engine, expire_on_commit=False) as session:
        row = UsageEvent(
            user_id=base.user_id,
            workflow=base.workflow,
            provider=base.provider,
            model=base.model,
            prompt_version=base.prompt_version,
            tokens_in=tokens_in,
            tokens_out=tokens_out,
            cost_usd=cost,
            cache_hit=cache_hit,
            outcome=outcome,
        )
        session.add(row)
        await session.flush()
        event_id = row.id
        await session.commit()
    return event_id


async def _mark_rejected(database: Database, event_id: uuid.UUID) -> None:
    """The reply paid for in this row did not pass validation."""
    async with AsyncSession(database.engine) as session:
        await session.execute(
            update(UsageEvent)
            .where(UsageEvent.id == event_id)
            .values(outcome="rejected")
        )
        await session.commit()


async def _store(
    database: Database,
    task: AiTask[Any, Any],
    user_id: uuid.UUID,
    key: str,
    output: BaseModel,
    setting: ModelSetting,
) -> None:
    """Cache the validated output. Best effort: the answer is already paid for.

    A failure is logged with a code only, because the database error text can carry
    the model output.
    """
    stored = output.model_dump(mode="json")
    try:
        statement = insert(AiCache).values(
            user_id=user_id,
            cache_key=key,
            task=task.name,
            prompt_version=task.prompt_version,
            output=stored,
        )
        async with AsyncSession(database.engine) as session:
            await session.execute(
                statement.on_conflict_do_update(
                    index_elements=["user_id", "cache_key"],
                    set_={"output": stored, "created_at": func.now()},
                )
            )
            await session.commit()
    except Exception:
        log.warning(
            "ai cache write failed",
            extra={
                "task": task.name,
                "provider": setting.provider,
                "model": setting.model,
                "code": "ai_cache_write_failed",
            },
        )


class _Slot:
    """One request's claim on a person's allowance while its model call is running.

    The ledger row is written only after the answer comes back, so without this a burst
    of parallel requests could all read "allowance left" and all run. A claim counts
    against the limit until the ledger row that replaces it is written, or the request
    ends. Calls still run side by side.
    """

    _pending: ClassVar[dict[tuple[uuid.UUID, str], int]] = {}
    _locks: ClassVar[
        weakref.WeakValueDictionary[tuple[uuid.UUID, str], asyncio.Lock]
    ] = weakref.WeakValueDictionary()

    def __init__(self, user_id: uuid.UUID, workflow: str) -> None:
        self.key = (user_id, workflow)
        self.taken = False

    def _lock(self) -> asyncio.Lock:
        lock = self._locks.get(self.key)
        if lock is None:
            lock = self._locks[self.key] = asyncio.Lock()
        return lock

    async def take(self, database: Database) -> None:
        async with self._lock():
            await quota.check(
                database,
                self.key[0],
                self.key[1],
                pending=self._pending.get(self.key, 0),
            )
            self.hold()

    def hold(self) -> None:
        """Claim without asking: also used to retry a call already allowed."""
        if not self.taken:
            self._pending[self.key] = self._pending.get(self.key, 0) + 1
            self.taken = True

    async def settle(self, write: Awaitable[uuid.UUID]) -> uuid.UUID:
        """Swap the claim for its ledger row, so a check never counts the call twice."""
        async with self._lock():
            event_id = await write
            self.release()
        return event_id

    def release(self) -> None:
        if not self.taken:
            return
        self.taken = False
        left = self._pending.get(self.key, 1) - 1
        if left > 0:
            self._pending[self.key] = left
        else:
            self._pending.pop(self.key, None)


@dataclass(frozen=True)
class _Chosen(ModelSetting):
    paid: bool = False


async def _setting_for(
    task: AiTask[Any, Any],
    user_id: uuid.UUID,
    database: Database,
    env: Env | None,
) -> _Chosen:
    """The tier's model, or its faster paid model while the person's pass runs."""
    paid = read_paid_tier(task.tier, env)
    if paid is not None:
        async with AsyncSession(database.engine) as session:
            plan = await quota.plan_of(session, user_id)
        if plan != "free":
            return _Chosen(paid.provider, paid.model, paid.price, paid=True)
    base = read_tier(task.tier, env)
    return _Chosen(base.provider, base.model, base.price)


async def run_task[I: BaseModel, O: BaseModel](
    task: AiTask[I, O],
    raw_input: object,
    *,
    user_id: uuid.UUID,
    database: Database,
    env: Env | None = None,
    provider: AiProvider | None = None,
) -> RunResult[O]:
    slot = _Slot(user_id, task.workflow)
    try:
        return await _run_task(
            task,
            raw_input,
            user_id=user_id,
            database=database,
            env=env,
            provider=provider,
            slot=slot,
        )
    finally:
        slot.release()


async def _run_task[I: BaseModel, O: BaseModel](
    task: AiTask[I, O],
    raw_input: object,
    *,
    user_id: uuid.UUID,
    database: Database,
    env: Env | None = None,
    provider: AiProvider | None = None,
    slot: _Slot,
) -> RunResult[O]:
    started = time.monotonic()

    try:
        task_input = task.input_model.model_validate(raw_input)
    except ValidationError:
        raise AiInputInvalidError from None

    setting = await _setting_for(task, user_id, database, env)
    fallback = read_tier(task.tier, env) if setting.paid else None
    model_id = f"{setting.provider}/{setting.model}"
    try:
        key = cache_key_for(
            task.name,
            task.prompt_version,
            model_id,
            task_input.model_dump(mode="json"),
        )
    except ValueError:
        raise AiInputInvalidError from None
    base = _Ledger(
        user_id=user_id,
        workflow=task.workflow,
        provider=setting.provider,
        model=setting.model,
        prompt_version=task.prompt_version,
    )

    if task.cache:
        async with AsyncSession(database.engine) as session:
            cached = await session.scalar(
                select(AiCache.output).where(
                    AiCache.user_id == user_id, AiCache.cache_key == key
                )
            )
        if cached is not None:
            try:
                hit = task.output_model.model_validate(cached)
            except ValidationError:
                hit = None  # a stored value that no longer fits is a miss
            if hit is not None:
                event_id = await _record(
                    database,
                    base,
                    tokens_in=0,
                    tokens_out=0,
                    cost=Decimal(0),
                    cache_hit=True,
                )
                log.info(
                    "ai task",
                    extra={
                        "task": task.name,
                        "provider": setting.provider,
                        "model": setting.model,
                        "cacheHit": True,
                        "durationMs": round((time.monotonic() - started) * 1000),
                    },
                )
                return RunResult(hit, True, task.prompt_version, event_id)

    # A fresh answer is about to cost something: is there allowance left this month?
    await slot.take(database)

    adapter = provider or create_provider(setting, env)
    system = f"{task.system}\n\n{_JSON_INSTRUCTION}"
    user_message = task.user(task_input)
    message = user_message

    for attempt in (1, 2):
        try:
            response = await adapter.complete(
                AiRequest(
                    model=setting.model,
                    system=system,
                    user=message,
                    timeout_s=task.timeout_s,
                )
            )
        except AiUnavailableError:
            await _record(
                database,
                base,
                tokens_in=0,
                tokens_out=0,
                cost=Decimal(0),
                cache_hit=False,
                outcome="failed",
            )
            if fallback is None or provider is not None:
                raise
            # The paid model is down: answer with everyone's model rather than fail.
            log.warning(
                "paid model unavailable, using the tier model",
                extra={"task": task.name, "model": setting.model},
            )
            setting = _Chosen(fallback.provider, fallback.model, fallback.price)
            fallback = None
            adapter = create_provider(setting, env)
            base = _Ledger(
                user_id=user_id,
                workflow=task.workflow,
                provider=setting.provider,
                model=setting.model,
                prompt_version=task.prompt_version,
            )
            try:
                response = await adapter.complete(
                    AiRequest(
                        model=setting.model,
                        system=system,
                        user=message,
                        timeout_s=task.timeout_s,
                    )
                )
            except AiUnavailableError:
                await _record(
                    database,
                    base,
                    tokens_in=0,
                    tokens_out=0,
                    cost=Decimal(0),
                    cache_hit=False,
                    outcome="failed",
                )
                raise
        event_id = await slot.settle(
            _record(
                database,
                base,
                tokens_in=response.tokens_in,
                tokens_out=response.tokens_out,
                cost=cost_usd(response.tokens_in, response.tokens_out, setting.price),
                cache_hit=False,
            )
        )

        parsed = parse_model_output(response.text, task.output_model)
        if parsed.ok and parsed.value is not None:
            if task.cache:
                await _store(database, task, user_id, key, parsed.value, setting)
            log.info(
                "ai task",
                extra={
                    "task": task.name,
                    "provider": setting.provider,
                    "model": setting.model,
                    "cacheHit": False,
                    "attempts": attempt,
                    "durationMs": round((time.monotonic() - started) * 1000),
                },
            )
            return RunResult(parsed.value, False, task.prompt_version, event_id)

        # A rejected reply does not count, so the claim covers the retry again.
        slot.hold()
        await _mark_rejected(database, event_id)
        log.warning(
            "ai output rejected",
            extra={
                "task": task.name,
                "provider": setting.provider,
                "model": setting.model,
                "attempt": attempt,
                "reason": parsed.reason,
            },
        )
        message = (
            f"{user_message}\n\nYour previous reply was rejected: {parsed.reason}. "
            "Reply again with only a valid JSON object."
        )
    raise AiOutputInvalidError
