"""What a fully used month on each plan would cost, and what each person has cost.

The ledger holds tokens per call. Today's models may be free, so cost recorded is not a
guide to a paid launch: this prices the tokens at the comparison price the owner set
(`AI_COMPARE_PRICE`) and multiplies by each plan's monthly allowance. Reads counts and
tokens only, never text. Nothing here guesses a price.
"""

import os
import uuid
from datetime import UTC, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel
from sqlalchemy import Integer, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from engine.ai.config import Env, cost_usd
from engine.ai.usage_report import MAX_DAYS, _price
from engine.db import Database
from engine.models import UsageEvent
from engine.quota import PLANS

_CENT = Decimal("0.01")
_MICRO = Decimal("0.000001")


class _Out(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class WorkflowCost(_Out):
    workflow: str
    allowance: int
    avg_tokens_in: int
    avg_tokens_out: int
    # False when there were no answers of this kind yet, so the overall average is used.
    sampled: bool
    cost_usd: Decimal | None


class PlanCost(_Out):
    plan: str
    workflows: list[WorkflowCost]
    full_month_usd: Decimal | None


class PersonCost(_Out):
    person: str
    calls: int
    tokens_in: int
    tokens_out: int
    cost_usd: Decimal | None


class PlanCostReport(_Out):
    days: int
    label: str
    configured: bool
    plans: list[PlanCost]
    people: list[PersonCost]
    active_people: int
    avg_calls_per_person: Decimal | None
    avg_cost_per_person_usd: Decimal | None


def _whole(total: Any, n: int) -> int:
    return int(Decimal(total) / n) if n else 0


async def plan_cost_report(
    database: Database,
    *,
    days: int = 30,
    env: Env | None = None,
    now: datetime | None = None,
) -> PlanCostReport:
    days = max(1, min(days, MAX_DAYS))
    since = (now or datetime.now(UTC)) - timedelta(days=days)
    source = os.environ if env is None else env
    price = _price(source.get("AI_COMPARE_PRICE"))
    label = (source.get("AI_COMPARE_LABEL") or "").strip()[:60] or "a paid model"
    live = (~UsageEvent.cache_hit) & (UsageEvent.outcome == "ok")

    by_work = (
        select(
            UsageEvent.workflow,
            func.count().cast(Integer).label("n"),
            func.coalesce(func.sum(UsageEvent.tokens_in), 0).label("ti"),
            func.coalesce(func.sum(UsageEvent.tokens_out), 0).label("to"),
        )
        .where(live, UsageEvent.created_at >= since)
        .group_by(UsageEvent.workflow)
    )
    by_person = (
        select(
            UsageEvent.user_id,
            func.count().cast(Integer).label("n"),
            func.coalesce(func.sum(UsageEvent.tokens_in), 0).label("ti"),
            func.coalesce(func.sum(UsageEvent.tokens_out), 0).label("to"),
        )
        .where(live, UsageEvent.created_at >= since)
        .group_by(UsageEvent.user_id)
        .order_by(func.count().desc())
    )
    async with AsyncSession(database.engine) as session:
        work = (await session.execute(by_work)).all()
        people = (await session.execute(by_person)).all()

    seen = {r.workflow: (int(r.n), int(r.ti), int(r.to)) for r in work}
    all_n = sum(v[0] for v in seen.values())
    overall = (
        _whole(sum(v[1] for v in seen.values()), all_n),
        _whole(sum(v[2] for v in seen.values()), all_n),
    )

    plans: list[PlanCost] = []
    for plan, limits in PLANS.items():
        rows: list[WorkflowCost] = []
        total = Decimal(0)
        for workflow, allowance in limits.items():
            n, ti, to = seen.get(workflow, (0, 0, 0))
            avg_in, avg_out = (_whole(ti, n), _whole(to, n)) if n else overall
            each = cost_usd(avg_in, avg_out, price)
            cost = each * allowance if each is not None else None
            if cost is not None:
                total += cost
            rows.append(
                WorkflowCost(
                    workflow=workflow,
                    allowance=allowance,
                    avg_tokens_in=avg_in,
                    avg_tokens_out=avg_out,
                    sampled=n > 0,
                    cost_usd=cost.quantize(_CENT, rounding=ROUND_HALF_UP)
                    if cost is not None
                    else None,
                )
            )
        plans.append(
            PlanCost(
                plan=plan,
                workflows=rows,
                full_month_usd=total.quantize(_CENT, rounding=ROUND_HALF_UP)
                if price is not None
                else None,
            )
        )

    out: list[PersonCost] = []
    spent = Decimal(0)
    for r in people[:10]:
        each = cost_usd(int(r.ti), int(r.to), price)
        out.append(
            PersonCost(
                person=_short(r.user_id),
                calls=int(r.n),
                tokens_in=int(r.ti),
                tokens_out=int(r.to),
                cost_usd=each.quantize(_MICRO) if each is not None else None,
            )
        )
    everyone = cost_usd(
        sum(int(r.ti) for r in people), sum(int(r.to) for r in people), price
    )
    if everyone is not None:
        spent = everyone
    count = len(people)
    calls = sum(int(r.n) for r in people)
    return PlanCostReport(
        days=days,
        label=label,
        configured=price is not None,
        plans=plans,
        people=out,
        active_people=count,
        avg_calls_per_person=(Decimal(calls) / count).quantize(_CENT)
        if count
        else None,
        avg_cost_per_person_usd=(spent / count).quantize(_MICRO)
        if count and price is not None
        else None,
    )


def _short(user_id: uuid.UUID) -> str:
    """Enough of an id to tell people apart, not enough to name anyone."""
    return str(user_id)[:8]
