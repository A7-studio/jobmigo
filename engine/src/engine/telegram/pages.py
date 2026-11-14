"""Read a public Telegram channel's web preview and turn it into posts.

Only `https://t.me/s/<channel>` is read: the public preview any visitor sees, with no
login and no Telegram account. The channel name is checked before it is put in an
address, redirects are refused (a name that is not a public channel redirects), and the
page has a size cap and a total deadline. Posts are plain text; nothing from a page is
trusted or executed.
"""

import asyncio
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from html.parser import HTMLParser

import httpx

CHANNEL = re.compile(r"[A-Za-z][A-Za-z0-9_]{4,31}")
MAX_BYTES = 2 * 1024 * 1024
TOTAL_SECONDS = 20.0
USER_AGENT = "Jobmigo/1.0 (personal job search)"

PageGetter = Callable[[str], Awaitable[str]]


class PageError(Exception):
    """A channel could not be read. The message is safe to show."""


@dataclass
class RawPost:
    channel: str
    post_id: int
    text: str
    posted_at: datetime | None
    hrefs: list[str] = field(default_factory=list)


def channel_name(raw: str) -> str | None:
    """`@name`, `t.me/name` or `name` as a clean channel name, or None."""
    cleaned = raw.strip()
    cleaned = re.sub(r"^https?://", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"^(?:www\.)?t\.me/(?:s/)?", "", cleaned, flags=re.IGNORECASE)
    cleaned = cleaned.lstrip("@").split("/")[0].split("?")[0]
    return cleaned if CHANNEL.fullmatch(cleaned) else None


async def get_page(url: str) -> str:
    """GET one page of text with a size cap, a deadline and no redirects."""
    try:
        async with (
            asyncio.timeout(TOTAL_SECONDS),
            httpx.AsyncClient(
                timeout=TOTAL_SECONDS,
                headers={"User-Agent": USER_AGENT, "Accept": "text/html"},
                follow_redirects=False,
            ) as client,
            client.stream("GET", url) as response,
        ):
            if response.status_code != 200:
                raise PageError("is not a public channel we can read")
            body = bytearray()
            async for chunk in response.aiter_bytes():
                body.extend(chunk)
                if len(body) > MAX_BYTES:
                    raise PageError("sent more than the size limit")
        return bytes(body).decode("utf-8", errors="replace")
    except PageError:
        raise
    except TimeoutError:
        raise PageError("took too long to answer") from None
    except httpx.HTTPError:
        raise PageError("could not be reached") from None


class _Preview(HTMLParser):
    def __init__(self, channel: str) -> None:
        super().__init__(convert_charrefs=True)
        self.channel = channel
        self.posts: list[RawPost] = []
        self._current: RawPost | None = None
        self._text: list[str] | None = None
        self._depth = 0

    def _classes(self, attrs: list[tuple[str, str | None]]) -> set[str]:
        return set((dict(attrs).get("class") or "").split())

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = dict(attrs)
        if tag == "div" and a.get("data-post"):
            self._finish()
            name, _, number = (a["data-post"] or "").partition("/")
            if name.casefold() == self.channel.casefold() and number.isdigit():
                self._current = RawPost(self.channel, int(number), "", None)
            return
        if self._current is None:
            return
        if tag == "div" and "tgme_widget_message_text" in self._classes(attrs):
            self._text, self._depth = [], 1
            return
        if self._text is not None:
            if tag == "div":
                self._depth += 1
            elif tag == "br":
                self._text.append("\n")
            elif tag == "a" and a.get("href"):
                self._current.hrefs.append(a["href"] or "")
            return
        if tag == "time" and a.get("datetime"):
            try:
                moment = datetime.fromisoformat(
                    (a["datetime"] or "").replace("Z", "+00:00")
                )
                self._current.posted_at = (
                    moment if moment.tzinfo else moment.replace(tzinfo=UTC)
                )
            except ValueError:
                pass

    def handle_endtag(self, tag: str) -> None:
        if tag == "div" and self._text is not None:
            self._depth -= 1
            if self._depth == 0 and self._current is not None:
                self._current.text = re.sub(
                    r"\n{3,}", "\n\n", "".join(self._text)
                ).strip()
                self._text = None

    def handle_data(self, data: str) -> None:
        if self._text is not None:
            self._text.append(data)

    def _finish(self) -> None:
        if self._current is not None and self._current.text:
            self.posts.append(self._current)
        self._current = None
        self._text = None

    def close(self) -> None:
        super().close()
        self._finish()


def parse_posts(html: str, channel: str) -> list[RawPost]:
    """The text posts of one preview page, oldest first as the page lists them."""
    parser = _Preview(channel)
    parser.feed(html)
    parser.close()
    return parser.posts
