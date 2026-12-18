"""The discovery routes. Auth is applied by the parent router."""

import contextlib
from typing import Annotated

from fastapi import APIRouter, Query, Request

from engine.auth import CurrentUser
from engine.discovery import service
from engine.discovery.models import (
    BrowseOut,
    MatchOut,
    OverviewOut,
    RunOut,
    SettingsOut,
)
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


@router.get("/browse")
async def browse(
    request: Request,
    user_id: CurrentUser,
    q: Annotated[str, Query()] = "",
    reach: Annotated[int | None, Query()] = None,
    source: Annotated[str | None, Query()] = None,
    days: Annotated[int, Query()] = 0,
    work_mode: Annotated[str | None, Query(alias="workMode")] = None,
    level: Annotated[str | None, Query()] = None,
    job_type: Annotated[str | None, Query(alias="jobType")] = None,
    fit: Annotated[str | None, Query()] = None,
    sort: Annotated[str, Query()] = "foryou",
    page: Annotated[int, Query()] = 1,
    size: Annotated[int, Query()] = 25,
    others: Annotated[bool, Query()] = False,
    place: Annotated[str | None, Query()] = None,
    paid: Annotated[bool, Query()] = False,
) -> BrowseOut:
    return await service.browse(
        user_id=user_id,
        database=_database(request),
        q=q,
        reach=reach,
        source=source,
        days=days,
        work_mode=work_mode,
        level=level,
        job_type=job_type,
        fit=fit,
        sort=sort,
        page=page,
        size=size,
        others=others,
        place=place,
        paid=paid,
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
