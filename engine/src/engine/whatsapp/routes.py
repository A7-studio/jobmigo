"""WhatsApp number routes. Reached through the web server, for signed-in people only."""

from fastapi import APIRouter, Request

from engine.auth import CurrentUser
from engine.whatsapp import contact

router = APIRouter()


def _sender(request: Request) -> contact.Sender:
    sender: contact.Sender | None = getattr(request.app.state, "whatsapp_sender", None)
    return sender or contact.UnavailableSender()


@router.get("")
async def get_state(request: Request, user_id: CurrentUser) -> contact.WhatsappState:
    return await contact.state(request.app.state.database, user_id)


@router.post("/number")
async def add_number(
    request: Request, user_id: CurrentUser, body: contact.NumberIn
) -> contact.WhatsappState:
    """Send a code to the number."""
    return await contact.start(
        request.app.state.database, _sender(request), user_id, body
    )


@router.post("/verify")
async def verify(
    request: Request, user_id: CurrentUser, body: contact.CodeIn
) -> contact.WhatsappState:
    return await contact.confirm(request.app.state.database, user_id, body)


@router.post("/stop")
async def stop(request: Request, user_id: CurrentUser) -> contact.WhatsappState:
    return await contact.stop(request.app.state.database, user_id)


@router.post("/resume")
async def resume(request: Request, user_id: CurrentUser) -> contact.WhatsappState:
    return await contact.resume(request.app.state.database, user_id)


@router.delete("")
async def remove(request: Request, user_id: CurrentUser) -> contact.WhatsappState:
    return await contact.remove(request.app.state.database, user_id)
