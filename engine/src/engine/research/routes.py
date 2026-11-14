"""The research routes. Auth is applied by the parent router."""

from fastapi import APIRouter, Request, Response

from engine.auth import CurrentUser
from engine.profile.routes import _body, _database
from engine.research import outreach_service, service
from engine.research.models import BriefOut, ContactOut, OutreachOut, ResearchOut

router = APIRouter()


@router.get("/{job_id}/research")
async def get_research(
    request: Request, job_id: str, user_id: CurrentUser
) -> ResearchOut:
    return await service.get_research(
        user_id=user_id,
        job_id=job_id,
        database=_database(request),
        hunter_key=request.app.state.settings.hunter_api_key,
    )


@router.post("/{job_id}/research/brief")
async def make_brief(request: Request, job_id: str, user_id: CurrentUser) -> BriefOut:
    return await service.make_brief(
        user_id=user_id, job_id=job_id, database=_database(request)
    )


@router.post("/{job_id}/research/find")
async def find_contacts(
    request: Request, job_id: str, user_id: CurrentUser
) -> list[ContactOut]:
    return await service.find_contacts(
        user_id=user_id,
        job_id=job_id,
        database=_database(request),
        hunter_key=request.app.state.settings.hunter_api_key,
    )


@router.post("/{job_id}/research/contacts", status_code=201)
async def add_contact(
    request: Request, job_id: str, user_id: CurrentUser
) -> ContactOut:
    return await service.add_contact(
        user_id=user_id,
        job_id=job_id,
        body=await _body(request),
        database=_database(request),
    )


@router.patch("/{job_id}/research/contacts/{contact_id}")
async def update_contact(
    request: Request, job_id: str, contact_id: str, user_id: CurrentUser
) -> ContactOut:
    return await service.update_contact(
        user_id=user_id,
        job_id=job_id,
        contact_id=contact_id,
        body=await _body(request),
        database=_database(request),
    )


@router.delete("/{job_id}/research/contacts/{contact_id}", status_code=204)
async def delete_contact(
    request: Request, job_id: str, contact_id: str, user_id: CurrentUser
) -> Response:
    await service.delete_contact(
        user_id=user_id,
        job_id=job_id,
        contact_id=contact_id,
        database=_database(request),
    )
    return Response(status_code=204)


@router.post("/{job_id}/research/contacts/{contact_id}/draft", status_code=201)
async def draft_outreach(
    request: Request, job_id: str, contact_id: str, user_id: CurrentUser
) -> OutreachOut:
    return await outreach_service.draft(
        user_id=user_id,
        job_id=job_id,
        contact_id=contact_id,
        body=await _body(request),
        database=_database(request),
    )


@router.patch("/{job_id}/outreach/{outreach_id}")
async def update_outreach(
    request: Request, job_id: str, outreach_id: str, user_id: CurrentUser
) -> OutreachOut:
    return await outreach_service.update(
        user_id=user_id,
        job_id=job_id,
        outreach_id=outreach_id,
        body=await _body(request),
        database=_database(request),
    )


@router.delete("/{job_id}/outreach/{outreach_id}", status_code=204)
async def delete_outreach(
    request: Request, job_id: str, outreach_id: str, user_id: CurrentUser
) -> Response:
    await outreach_service.remove(
        user_id=user_id,
        job_id=job_id,
        outreach_id=outreach_id,
        database=_database(request),
    )
    return Response(status_code=204)
