"""The Telegram search route. Staff access is checked by the web server."""

from fastapi import APIRouter, Request

from engine.auth import CurrentUser
from engine.profile.routes import _body
from engine.profile.service import _validated
from engine.telegram import search

router = APIRouter()


@router.post("/search")
async def search_channels(request: Request, user_id: CurrentUser) -> search.SearchOut:
    del user_id
    parsed = _validated(search.SearchIn, await _body(request, 16 * 1024))
    return await search.search(parsed)
