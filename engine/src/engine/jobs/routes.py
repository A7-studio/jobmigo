"""The job routes. Auth is applied by the parent router."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response

from engine.auth import CurrentUser
from engine.guest import forbid_guest, spend
from engine.jobs import (
    evaluating,
    kitting,
    post_check,
    preparing,
    screening,
    service,
    targets,
)
from engine.jobs.applied_for_url import AppliedOut, applied_for_url
from engine.jobs.apply_queue import ApplyLinkOut, QueueItem, apply_queue, link_form
from engine.jobs.form_answer import FormAnswerOut, form_answer
from engine.jobs.models import MAX_BODY_BYTES, FetchOut, JobFull, JobOut
from engine.jobs.resume_for_url import ResumeOut, resume_for_url
from engine.profile.routes import _body, _database
from engine.research import outreach_service
from engine.research.models import OutreachSummary

router = APIRouter()


@router.post("", status_code=201)
async def create_job(request: Request, user_id: CurrentUser) -> JobFull:
    return await service.create_job(
        user_id=user_id,
        body=await _body(request, MAX_BODY_BYTES),
        database=_database(request),
    )


@router.post("/fetch")
async def fetch_page(request: Request, user_id: CurrentUser) -> FetchOut:
    return await service.fetch_job_page(
        user_id=user_id, body=await _body(request, 32 * 1024)
    )


@router.post("/resume-for-url", dependencies=[Depends(forbid_guest)])
async def resume_for_url_route(request: Request, user_id: CurrentUser) -> ResumeOut:
    """The newest CV for the saved job at a page address, as a PDF (paid passes)."""
    return await resume_for_url(
        user_id=user_id,
        body=await _body(request, 8 * 1024),
        database=_database(request),
    )


@router.post("/applied-for-url", dependencies=[Depends(forbid_guest)])
async def applied_for_url_route(request: Request, user_id: CurrentUser) -> AppliedOut:
    """Move the saved job at a page address to Applied (never backwards)."""
    return await applied_for_url(
        user_id=user_id,
        body=await _body(request, 8 * 1024),
        database=_database(request),
    )


@router.post("/form-answer", dependencies=[Depends(forbid_guest)])
async def form_answer_route(request: Request, user_id: CurrentUser) -> FormAnswerOut:
    """A drafted answer to one question on the application form of a saved job."""
    return await form_answer(
        user_id=user_id,
        body=await _body(request, 8 * 1024),
        database=_database(request),
    )


@router.get("")
async def list_jobs(
    request: Request, user_id: CurrentUser, status: str | None = None
) -> list[JobOut]:
    return await service.list_jobs(
        user_id=user_id, status=status, database=_database(request)
    )


@router.get("/preparations")
async def recent_preparations(
    request: Request, user_id: CurrentUser
) -> list[preparing.PreparationItem]:
    return await preparing.recent_preparations(
        user_id=user_id, database=_database(request)
    )


@router.get("/apply-queue", dependencies=[Depends(forbid_guest)])
async def apply_queue_route(request: Request, user_id: CurrentUser) -> list[QueueItem]:
    """Jobs with a CV made for them and not applied to yet, best first."""
    return await apply_queue(user_id=user_id, database=_database(request))


@router.get("/outreach-summary")
async def outreach_summary(request: Request, user_id: CurrentUser) -> OutreachSummary:
    return await outreach_service.summary(user_id=user_id, database=_database(request))


@router.get("/targets")
async def get_targets(request: Request, user_id: CurrentUser) -> targets.TargetsOut:
    return await targets.get_targets(user_id=user_id, database=_database(request))


@router.put("/targets")
async def put_targets(request: Request, user_id: CurrentUser) -> targets.TargetsOut:
    return await targets.set_targets(
        user_id=user_id, body=await _body(request, 1024), database=_database(request)
    )


@router.get("/sent-messages")
async def sent_messages(
    request: Request, user_id: CurrentUser
) -> list[targets.SentMessage]:
    return await targets.sent_messages(user_id=user_id, database=_database(request))


@router.get("/{job_id}")
async def get_job(request: Request, job_id: str, user_id: CurrentUser) -> JobFull:
    return await service.get_job(
        user_id=user_id, job_id=job_id, database=_database(request)
    )


@router.put("/{job_id}/apply-link", dependencies=[Depends(forbid_guest)])
async def apply_link_route(
    request: Request, job_id: str, user_id: CurrentUser
) -> ApplyLinkOut:
    """Remember the application form the person confirmed is for this job."""
    return await link_form(
        user_id=user_id,
        job_id=job_id,
        body=await _body(request, 8 * 1024),
        database=_database(request),
    )


@router.post("/{job_id}/screen", dependencies=[Depends(forbid_guest)])
async def screen_job(
    request: Request, job_id: str, user_id: CurrentUser
) -> list[screening.JobScreenOut]:
    return await screening.screen_job(
        user_id=user_id, job_id=job_id, database=_database(request)
    )


@router.get("/{job_id}/screens")
async def list_screens(
    request: Request, job_id: str, user_id: CurrentUser
) -> list[screening.JobScreenOut]:
    return await screening.list_screens(
        user_id=user_id, job_id=job_id, database=_database(request)
    )


@router.post("/{job_id}/evaluate", dependencies=[Depends(spend("evaluate"))])
async def evaluate_job(
    request: Request, job_id: str, user_id: CurrentUser
) -> evaluating.EvaluationOut:
    return await evaluating.evaluate_job(
        user_id=user_id,
        job_id=job_id,
        body=await _body(request),
        database=_database(request),
    )


@router.get("/{job_id}/evaluations")
async def list_evaluations(
    request: Request, job_id: str, user_id: CurrentUser
) -> list[evaluating.EvaluationOut]:
    return await evaluating.list_evaluations(
        user_id=user_id, job_id=job_id, database=_database(request)
    )


@router.patch("/{job_id}")
async def set_status(request: Request, job_id: str, user_id: CurrentUser) -> JobFull:
    return await service.set_status(
        user_id=user_id,
        job_id=job_id,
        body=await _body(request),
        database=_database(request),
    )


@router.delete("/{job_id}", status_code=204)
async def delete_job(request: Request, job_id: str, user_id: CurrentUser) -> Response:
    await service.delete_job(
        user_id=user_id, job_id=job_id, database=_database(request)
    )
    return Response(status_code=204)


@router.post("/{job_id}/kit", dependencies=[Depends(forbid_guest)])
async def write_kit(
    request: Request, job_id: str, user_id: CurrentUser
) -> list[kitting.KitVersionOut]:
    return await kitting.generate_kit(
        user_id=user_id,
        job_id=job_id,
        body=await _body(request),
        database=_database(request),
    )


@router.get("/{job_id}/kits")
async def list_kits(
    request: Request,
    job_id: str,
    user_id: CurrentUser,
    track_id: Annotated[str | None, Query(alias="trackId")] = None,
) -> list[kitting.KitVersionOut]:
    return await kitting.list_kits(
        user_id=user_id,
        job_id=job_id,
        track_id=track_id,
        database=_database(request),
    )


@router.patch("/{job_id}/kits/{kit_id}")
async def edit_kit(
    request: Request, job_id: str, kit_id: str, user_id: CurrentUser
) -> kitting.KitVersionOut:
    return await kitting.edit_kit(
        user_id=user_id,
        job_id=job_id,
        kit_id=kit_id,
        body=await _body(request),
        database=_database(request),
    )


@router.post("/{job_id}/kits/{kit_id}/preview")
async def preview_kit(
    request: Request, job_id: str, kit_id: str, user_id: CurrentUser
) -> kitting.PreviewOut:
    return await kitting.preview_kit(
        user_id=user_id,
        job_id=job_id,
        kit_id=kit_id,
        body=await _body(request),
        database=_database(request),
    )


@router.post("/{job_id}/kits/{kit_id}/export")
async def export_kit(
    request: Request, job_id: str, kit_id: str, user_id: CurrentUser
) -> kitting.ExportOut:
    """The file, only while the job's post is there to apply to."""
    body = await _body(request)
    seen = body.pop("postSeen", False)
    await post_check.require_post(
        user_id=user_id,
        job_id=job_id,
        seen=seen is True,
        database=_database(request),
    )
    return await kitting.export_kit(
        user_id=user_id,
        job_id=job_id,
        kit_id=kit_id,
        body=body,
        database=_database(request),
    )


@router.get("/{job_id}/post")
async def job_post(
    request: Request, job_id: str, user_id: CurrentUser
) -> post_check.PostOut:
    """Whether the job's link still opens its post."""
    return await post_check.check_post(
        user_id=user_id, job_id=job_id, database=_database(request)
    )


@router.post("/{job_id}/prepare", dependencies=[Depends(forbid_guest)])
async def prepare_job(
    request: Request, job_id: str, user_id: CurrentUser
) -> preparing.PreparationOut:
    return await preparing.start_preparation(
        user_id=user_id,
        job_id=job_id,
        body=await _body(request),
        database=_database(request),
        jobs=request.app.state.prepare_jobs,
    )


@router.get("/{job_id}/preparation")
async def get_preparation(
    request: Request, job_id: str, user_id: CurrentUser
) -> preparing.PreparationOut | None:
    return await preparing.get_preparation(
        user_id=user_id, job_id=job_id, database=_database(request)
    )
