"""The discovery routes. Auth is applied by the parent router."""

import contextlib
from typing import Annotated

from fastapi import APIRouter, Query, Request

from engine.auth import CurrentUser
from engine.discovery import service
from engine.discovery.models import MatchOut, OverviewOut, RunOut, SettingsOut
from engine.errors import ApiError
from engine.jobs import preparing
from engine.profile.routes import _body, _database

router = APIRouter()


@router.get("")
async def overview(request: Request, user_id: CurrentUser) -> OverviewOut:
    return await service.overview(
        user_id=user_id,
        database=_database(request),
        serpapi_key=request.app.state.settings.serpapi_api_key,
    )


@router.put("/settings")
async def put_settings(request: Request, user_id: CurrentUser) -> SettingsOut:
    return await service.put_settings(
        user_id=user_id, body=await _body(request), database=_database(request)
    )


@router.post("/run")
async def run_now(request: Request, user_id: CurrentUser) -> RunOut:
    return await service.run_discovery(
        user_id=user_id,
        trigger="manual",
        database=_database(request),
        serpapi_key=request.app.state.settings.serpapi_api_key,
        reliefweb_appname=request.app.state.settings.reliefweb_appname,
    )


@router.get("/matches")
async def list_matches(
    request: Request,
    user_id: CurrentUser,
    state: Annotated[str | None, Query()] = None,
) -> list[MatchOut]:
    return await service.list_matches(
        user_id=user_id, state=state, database=_database(request)
    )


@router.patch("/matches/{match_id}")
async def decide(request: Request, match_id: str, user_id: CurrentUser) -> MatchOut:
    match = await service.decide(
        user_id=user_id,
        match_id=match_id,
        body=await _body(request),
        database=_database(request),
    )
    if match.state == "kept" and match.job_id is not None:
        # Keeping is the moment the person says "I am interested": start the work.
        with contextlib.suppress(ApiError):  # the job page starts it when opened
            await preparing.start_preparation(
                user_id=user_id,
                job_id=str(match.job_id),
                body={"trackId": str(match.track_id)},
                database=_database(request),
                jobs=request.app.state.prepare_jobs,
            )
    return match
