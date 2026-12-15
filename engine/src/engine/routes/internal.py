"""Routes only the web server may call."""

from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from engine import autofill, lifecycle, quota
from engine.accounts import delete_account, export_account
from engine.ai.plan_cost import PlanCostReport, plan_cost_report
from engine.ai.usage_report import UsageReport, usage_report
from engine.auth import CurrentUser, require_user
from engine.cv import routes as cv_routes
from engine.discovery import found
from engine.discovery import routes as discovery_routes
from engine.guest import forbid_guest
from engine.jobs import routes as job_routes
from engine.profile import routes as profile_routes
from engine.research import routes as research_routes
from engine.telegram import routes as telegram_routes
from engine.tracks import routes as track_routes
from engine.whatsapp import routes as whatsapp_routes

# Auth is required by the router itself, so a route added here later cannot forget it.
router = APIRouter(prefix="/internal", dependencies=[Depends(require_user)])

router.include_router(cv_routes.router, prefix="/cv")
router.include_router(profile_routes.router, prefix="/profile")
router.include_router(track_routes.router, prefix="/tracks")
router.include_router(job_routes.router, prefix="/jobs")
router.include_router(
    telegram_routes.router, prefix="/telegram", dependencies=[Depends(forbid_guest)]
)
router.include_router(
    whatsapp_routes.router, prefix="/whatsapp", dependencies=[Depends(forbid_guest)]
)
router.include_router(
    research_routes.router, prefix="/jobs", dependencies=[Depends(forbid_guest)]
)
router.include_router(
    discovery_routes.router, prefix="/discovery", dependencies=[Depends(forbid_guest)]
)


class WhoAmI(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    user_id: UUID = Field(alias="userId")


@router.get("/whoami")
async def whoami(user_id: CurrentUser) -> WhoAmI:
    """Prove the boundary: echo the user id the caller vouched for."""
    return WhoAmI(user_id=user_id)


@router.get("/admin/ai-usage")
async def ai_usage(request: Request, days: int = 30) -> UsageReport:
    """Aggregates over every user's ledger rows. The web server checks staff access."""
    return await usage_report(request.app.state.database, days=days)


@router.get("/admin/plan-cost")
async def plan_cost(request: Request, days: int = 30) -> PlanCostReport:
    """What a full month on each plan costs, and what each person has cost."""
    return await plan_cost_report(request.app.state.database, days=days)


@router.get("/admin/search-budget")
async def search_budget(request: Request) -> found.SearchBudget:
    """Searches the shared SerpApi key has made this month. Staff only (web checks)."""
    return await found.budget(request.app.state.database)


@router.get("/admin/pass/{target}")
async def get_pass(request: Request, target: UUID) -> quota.PassOut:
    """The plan a person is on. The web server checks staff access."""
    return await quota.current_pass(request.app.state.database, target)


@router.put("/admin/pass/{target}")
async def put_pass(
    request: Request, target: UUID, grant: quota.GrantIn
) -> quota.PassOut:
    """Give a person a pass, or end theirs. The web server checks staff access."""
    return await quota.grant_pass(request.app.state.database, target, grant)


@router.delete("/account", status_code=204)
async def delete_my_account(request: Request, user_id: CurrentUser) -> Response:
    """Remove everything held for the caller, files included."""
    # Work in progress would go on sending their data and writing rows.
    await request.app.state.parse_jobs.cancel(user_id)
    await request.app.state.prepare_jobs.cancel(user_id)
    await request.app.state.research_jobs.cancel(user_id)
    await delete_account(
        user_id=user_id,
        database=request.app.state.database,
        store_factory=lambda: cv_routes._store(request),
    )
    return Response(status_code=204)


@router.get("/usage")
async def my_usage(request: Request, user_id: CurrentUser) -> quota.UsageOut:
    """What the caller has used this month against their plan."""
    return await quota.report(request.app.state.database, user_id)


@router.get("/autofill/usage", dependencies=[Depends(forbid_guest)])
async def autofill_usage(
    request: Request, user_id: CurrentUser
) -> autofill.AutofillUsage:
    """Forms the extension may still fill this period."""
    return await autofill.usage(request.app.state.database, user_id)


@router.post("/autofill/fills", status_code=201, dependencies=[Depends(forbid_guest)])
async def autofill_fill(
    request: Request, user_id: CurrentUser, body: autofill.FillIn
) -> autofill.AutofillUsage:
    """Count one form filled; refused at the limit."""
    return await autofill.record_fill(request.app.state.database, user_id, body)


@router.get("/account/export")
async def export_my_account(
    request: Request, user_id: CurrentUser
) -> dict[str, object]:
    """Everything held for the caller, as one document."""
    return await export_account(user_id=user_id, database=request.app.state.database)


@router.get("/lifecycle", dependencies=[Depends(forbid_guest)])
async def my_lifecycle(
    request: Request, user_id: CurrentUser
) -> lifecycle.LifecycleOut:
    """Pass dates and the last day's new matches, for the web server's emails."""
    return await lifecycle.summary(request.app.state.database, user_id)
