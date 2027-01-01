"""Public job feeds, each turned into the same `Posting`.

Only public, documented feeds that allow this use are read. Nothing is scraped from
LinkedIn or Indeed. Every fetch has a timeout and a size cap; a feed that fails or
answers badly gives no postings and one plain problem sentence, never an exception.
Each posting keeps its source link, which is where the person applies.
"""

import asyncio
import html
import json
import re
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from email.utils import parsedate_to_datetime
from typing import Any
from urllib.parse import quote, urlsplit

import httpx
from defusedxml import ElementTree

from engine.discovery.world import AFRICA, AREAS, CODES

TIMEOUT_SECONDS = 20.0
# The whole answer, not one read: a feed that drips bytes cannot hold a run for long.
TOTAL_SECONDS = 30.0
MAX_BYTES = 8 * 1024 * 1024
USER_AGENT = "Jobmigo/1.0 (personal job search)"
PER_FEED_LIMIT = 150

SOURCE_NAMES = {
    "remotive": "Remotive",
    "remoteok": "Remote OK",
    "jobicy": "Jobicy",
    "himalayas": "Himalayas",
    "greenhouse": "Greenhouse",
    "lever": "Lever",
    "ashby": "Ashby",
    "reliefweb": "ReliefWeb",
    "serpapi": "Google Jobs",
    "jobgether": "Jobgether",
    "myjobmag": "MyJobMag",
    "careerpoint": "Career Point Kenya",
    "weworkremotely": "We Work Remotely",
}
_TOKEN = re.compile(r"[a-z0-9][a-z0-9_-]{0,59}", re.I)


@dataclass(frozen=True)
class Posting:
    source: str
    company: str
    title: str
    location: str | None
    url: str
    html: str
    posted_at: datetime | None = None
    salary: str | None = None
    # Whether `html` holds markup. Only a feed's plain-text field says no.
    markup: bool = True


Getter = Callable[[str], Awaitable[Any]]


class FeedError(Exception):
    """A feed could not be read. The message is safe to show."""

    def __init__(self, message: str, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status


async def http_get(url: str) -> Any:
    """GET one JSON document with a timeout and a size cap."""
    try:
        async with (
            asyncio.timeout(TOTAL_SECONDS),
            httpx.AsyncClient(
                timeout=TIMEOUT_SECONDS,
                headers={
                    "User-Agent": USER_AGENT,
                    "Accept": "application/json, application/rss+xml;q=0.9",
                },
                follow_redirects=False,
            ) as client,
            client.stream("GET", url) as response,
        ):
            if response.status_code != 200:
                raise FeedError(
                    f"answered with status {response.status_code}",
                    response.status_code,
                )
            body = bytearray()
            async for chunk in response.aiter_bytes():
                body.extend(chunk)
                if len(body) > MAX_BYTES:
                    raise FeedError("sent more than the size limit")
            kind = response.headers.get("content-type", "")
        # An RSS feed comes back as raw bytes for its reader to parse.
        if "xml" in kind:
            return bytes(body)
        return json.loads(bytes(body))
    except FeedError:
        raise
    except TimeoutError:
        raise FeedError("took too long to answer") from None
    except (httpx.HTTPError, ValueError):
        raise FeedError("could not be reached or answered badly") from None


_MOJIBAKE = re.compile(
    "[\u00c2-\u00f4][\u0080-\u00bf\u0152-\u02dc\u2013-\u203a\u20ac\u2122]{1,3}"
)


def _fix(found: re.Match[str]) -> str:
    for codec in ("cp1252", "latin-1"):
        try:
            return found.group().encode(codec).decode("utf-8")
        except (UnicodeEncodeError, UnicodeDecodeError):
            continue
    return found.group()


def _mend(text: str) -> str:
    """Undo UTF-8 text that was read as a single-byte encoding, piece by piece."""
    return _MOJIBAKE.sub(_fix, text)


def _text(value: object) -> str:
    return _mend(value.strip()) if isinstance(value, str) else ""


def _when(value: object) -> datetime | None:
    try:
        if isinstance(value, (int, float)) or (
            isinstance(value, str) and value.strip().isdigit()
        ):
            seconds = int(value)
            if seconds > 100_000_000_000:  # milliseconds, as Lever sends them
                seconds //= 1000
            return datetime.fromtimestamp(seconds, UTC)
        if isinstance(value, str) and value.strip():
            moment = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
            return moment if moment.tzinfo else moment.replace(tzinfo=UTC)
    except (ValueError, OverflowError, OSError):
        return None
    return None


def _items(data: Any, key: str | None) -> list[dict[str, Any]]:
    found = data.get(key) if key and isinstance(data, dict) else data
    if not isinstance(found, list):
        raise FeedError("answered in a shape we do not know")
    return [item for item in found if isinstance(item, dict)][:PER_FEED_LIMIT]


def _salary(low: object, high: object, currency: object, period: object) -> str | None:
    try:
        a, b = int(float(str(low))), int(float(str(high)))
    except (ValueError, OverflowError):  # "inf" and "1e999" are not amounts
        return None
    if a <= 0 and b <= 0:
        return None
    span = f"{a:,}-{b:,}" if b > a > 0 else f"{max(a, b):,}"
    return " ".join(p for p in (span, _text(currency), _text(period)) if p)


async def remotive(get: Getter, terms: Sequence[str]) -> list[Posting]:
    out: list[Posting] = []
    seen: set[str] = set()
    for term in terms:
        data = await get(
            f"https://remotive.com/api/remote-jobs?search={quote(term)}&limit=50"
        )
        before = len(seen)
        for j in _items(data, "jobs"):
            link = _text(j.get("url"))
            if link in seen:
                continue
            seen.add(link)
            out.append(
                Posting(
                    "remotive",
                    _text(j.get("company_name")),
                    _text(j.get("title")),
                    _text(j.get("candidate_required_location")) or None,
                    link,
                    _text(j.get("description")),
                    _when(j.get("publication_date")),
                    _text(j.get("salary")) or None,
                )
            )
        # The feed has at times ignored the words asked for. Nothing new means asking
        # again is only load on them.
        if len(seen) == before:
            break
    return out


async def remoteok(get: Getter, terms: Sequence[str]) -> list[Posting]:
    data = await get("https://remoteok.com/api")
    out: list[Posting] = []
    for j in _items(data, None):
        if "position" not in j:  # the first element is a legal notice
            continue
        out.append(
            Posting(
                "remoteok",
                _text(j.get("company")),
                _text(j.get("position")),
                _text(j.get("location")) or None,
                _text(j.get("url")),
                _text(j.get("description")),
                _when(j.get("date")),
                _salary(j.get("salary_min"), j.get("salary_max"), "USD", "yearly"),
            )
        )
    return out


async def jobicy(get: Getter, terms: Sequence[str]) -> list[Posting]:
    out: list[Posting] = []
    # Tags shorter than three characters are refused. The last request is for the jobs
    # open to anyone, whatever they are called: they are few, and the tags miss them.
    asks = [f"&tag={quote(term)}" for term in terms if len(term) >= 3]
    for ask in [*asks, "&geo=anywhere"]:
        data = await get(f"https://jobicy.com/api/v2/remote-jobs?count=50{ask}")
        for j in _items(data, "jobs"):
            out.append(
                Posting(
                    "jobicy",
                    _text(j.get("companyName")),
                    _text(j.get("jobTitle")),
                    _text(j.get("jobGeo")) or None,
                    _text(j.get("url")),
                    _text(j.get("jobDescription")) or _text(j.get("jobExcerpt")),
                    _when(j.get("pubDate")),
                    _salary(
                        j.get("salaryMin"),
                        j.get("salaryMax"),
                        j.get("salaryCurrency"),
                        j.get("salaryPeriod"),
                    ),
                )
            )
    return out


HIMALAYAS_PAGES = 3  # of 20 jobs each, for every title asked for
_LISTED_PLACES = 6


def _open_to(restrictions: object, countries: Sequence[str]) -> str:
    """Who may apply, in a line short enough to keep.

    Himalayas lists every country a job accepts, often 50 or more, and none when it
    accepts all. A long list is cut later, so the person's own country comes first.
    """
    names = [str(r) for r in restrictions] if isinstance(restrictions, list) else []
    if not names:
        return "Worldwide"
    mine = [n for n in names if n in countries]
    if len(names) <= _LISTED_PLACES:
        return "Remote: " + ", ".join([*mine, *(n for n in names if n not in mine)])
    first = mine or names[:3]
    return f"Remote: {', '.join(first)} and {len(names) - len(first)} other countries"


async def himalayas(
    get: Getter, terms: Sequence[str], countries: Sequence[str] = ()
) -> list[Posting]:
    """Himalayas jobs open to people in the person's country (the first they name)."""
    code = next((CODES[c] for c in countries if c in CODES), None)
    out: list[Posting] = []
    seen: set[str] = set()
    for term in terms:
        for page in range(1, HIMALAYAS_PAGES + 1):
            where = f"&country={code}" if code else ""
            try:
                data = await get(
                    f"https://himalayas.app/jobs/api/search?q={quote(term)}"
                    f"{where}&page={page}"
                )
                rows = _items(data, "jobs")
            except FeedError:
                if out:  # keep what was found before it stopped answering
                    return out
                raise
            for j in rows:
                link = _text(j.get("applicationLink")) or _text(j.get("guid"))
                if link in seen:
                    continue
                seen.add(link)
                out.append(
                    Posting(
                        "himalayas",
                        _text(j.get("companyName")),
                        _text(j.get("title")),
                        _open_to(j.get("locationRestrictions"), countries),
                        link,
                        _text(j.get("description")) or _text(j.get("excerpt")),
                        _when(j.get("pubDate")),
                        _salary(
                            j.get("minSalary"),
                            j.get("maxSalary"),
                            j.get("currency"),
                            j.get("salaryPeriod"),
                        ),
                    )
                )
            if len(rows) < 20:
                break
    return out


async def greenhouse(get: Getter, token: str) -> list[Posting]:
    data = await get(
        f"https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true"
    )
    out: list[Posting] = []
    for j in _items(data, "jobs"):
        place = j.get("location")
        out.append(
            Posting(
                "greenhouse",
                _text(j.get("company_name")) or token,
                _text(j.get("title")),
                _text(place.get("name")) if isinstance(place, dict) else None,
                _text(j.get("absolute_url")),
                _unescape(_text(j.get("content"))),
                _when(j.get("first_published")) or _when(j.get("updated_at")),
            )
        )
    return out


async def lever(get: Getter, token: str) -> list[Posting]:
    data = await get(f"https://api.lever.co/v0/postings/{token}?mode=json")
    out: list[Posting] = []
    for j in _items(data, None):
        cats = j.get("categories")
        out.append(
            Posting(
                "lever",
                token,
                _text(j.get("text")),
                _text(cats.get("location")) if isinstance(cats, dict) else None,
                _text(j.get("hostedUrl")),
                _text(j.get("descriptionPlain")) or _text(j.get("description")),
                _when(j.get("createdAt")),
                markup=not _text(j.get("descriptionPlain")),
            )
        )
    return out


async def ashby(get: Getter, token: str) -> list[Posting]:
    data = await get(f"https://api.ashbyhq.com/posting-api/job-board/{token}")
    out: list[Posting] = []
    for j in _items(data, "jobs"):
        if j.get("isListed") is False:
            continue
        place = _text(j.get("location")) or None
        if j.get("isRemote") and place and "remote" not in place.casefold():
            place = f"{place} (remote)"
        out.append(
            Posting(
                "ashby",
                token,
                _text(j.get("title")),
                place,
                _text(j.get("jobUrl")),
                _text(j.get("descriptionPlain")) or _text(j.get("descriptionHtml")),
                _when(j.get("publishedAt")),
                markup=not _text(j.get("descriptionPlain")),
            )
        )
    return out


def _names(value: object) -> list[str]:
    """The names in a ReliefWeb list such as `country` or `city`."""
    if not isinstance(value, list):
        return []
    return [n for v in value if isinstance(v, dict) if (n := _text(v.get("name")))]


async def reliefweb(
    get: Getter, appname: str, countries: Sequence[str]
) -> list[Posting]:
    """Jobs in the given countries from ReliefWeb (UN OCHA), newest first.

    ReliefWeb only answers a registered `appname`. The name is in the address, so, as
    with the SerpApi key, no address or response is ever put into an error.
    """
    out: list[Posting] = []
    for country in countries:
        data = await get(
            "https://api.reliefweb.int/v2/jobs?"
            f"appname={quote(appname)}&limit={PER_FEED_LIMIT}&sort[]=date.created:desc"
            f"&filter[field]=country.name&filter[value]={quote(country)}"
            "&fields[include][]=title&fields[include][]=url&fields[include][]=source"
            "&fields[include][]=country&fields[include][]=city"
            "&fields[include][]=body-html&fields[include][]=date.created"
        )
        for item in _items(data, "data"):
            f = item.get("fields")
            if not isinstance(f, dict):
                continue
            company = ", ".join(_names(f.get("source"))[:1])
            where = ", ".join(
                [*_names(f.get("city"))[:1], *_names(f.get("country"))[:1]]
            )
            date = f.get("date")
            out.append(
                Posting(
                    "reliefweb",
                    company,
                    _text(f.get("title")),
                    where or country,
                    _text(f.get("url")),
                    _text(f.get("body-html")),
                    _when(date.get("created")) if isinstance(date, dict) else None,
                )
            )
    return out


def _unescape(markup: str) -> str:
    return html.unescape(markup)


_AGO = re.compile(r"(\d+)\s*\+?\s*(hour|day|week|month|year)", re.I)
_UNITS = {"hour": 1 / 24, "day": 1, "week": 7, "month": 30, "year": 365}


def _ago(text: object, now: datetime | None = None) -> datetime | None:
    """ "3 days ago" as a time, or None when the words are not a plain age."""
    if not isinstance(text, str):
        return None
    now = now or datetime.now(UTC)
    found = _AGO.search(text)
    if found:
        days = int(found.group(1)) * _UNITS[found.group(2).lower()]
        return now - timedelta(days=days)
    if re.search(r"just|today|minute", text, re.I):
        return now
    return None


def _google_posted(job: dict[str, Any]) -> datetime | None:
    """When Google Jobs says a job was posted, from either place it may say so."""
    detected = job.get("detected_extensions")
    if isinstance(detected, dict):
        when = _ago(detected.get("posted_at"))
        if when is not None:
            return when
    shown = job.get("extensions")
    for words in shown if isinstance(shown, list) else []:
        # Only an age: other labels ("Full-time", "2 years experience") are not dates.
        if isinstance(words, str) and words.strip().lower().endswith(" ago"):
            return _ago(words)
    return None


async def serpapi(
    get: Getter,
    key: str,
    searches: Sequence[tuple[str, str]],
    counted: Callable[[], Awaitable[None]] | None = None,
) -> list[Posting]:
    """Google Jobs through SerpApi: one paid search for each (words, place).

    The key is in the address, so nothing here puts an address or a response into an
    error or a log line.
    """
    out: list[Posting] = []
    base = "https://serpapi.com/search.json?engine=google_jobs&hl=en"
    for words, place in searches:
        try:
            data = await get(
                f"{base}&q={quote(words)}&location={quote(place)}&api_key={quote(key)}"
            )
        except FeedError as error:
            # SerpApi only takes exact Google place names. For any other, ask in words.
            if "400" not in str(error):
                raise
            data = await get(
                f"{base}&q={quote(f'{words} {place}')}&api_key={quote(key)}"
            )
        if counted is not None:  # only a search that was answered uses the allowance
            await counted()
        if isinstance(data, dict) and data.get("error"):
            if "hasn't returned any results" in str(data["error"]).lower():
                continue
            raise FeedError("answered with an error")
        for j in _items(data, "jobs_results"):
            options = j.get("apply_options")
            links = j.get("related_links")
            link = ""
            for group in (options, links):
                if isinstance(group, list) and group and isinstance(group[0], dict):
                    link = _text(group[0].get("link"))
                    break
            extensions = j.get("detected_extensions")
            ext = extensions if isinstance(extensions, dict) else {}
            out.append(
                Posting(
                    "serpapi",
                    _text(j.get("company_name")),
                    _text(j.get("title")),
                    _text(j.get("location")) or None,
                    link or _text(j.get("share_link")),
                    _text(j.get("description")),
                    _google_posted(j),
                    _text(ext.get("salary")) or None,
                    markup=False,
                )
            )
    return out


# Where Jobgether is asked to look, widest first: Kenya, then Africa and its biggest
# job markets. Remote roles open to anyone are matched by the rules afterwards.
JOBGETHER_PLACES = "kenya,africa,sub-saharan-africa,nigeria,south-africa,ghana,egypt"


def _jobgether_places(countries: Sequence[str]) -> str:
    """The places to ask Jobgether about: the person's country and its region."""
    if not countries or countries[0] in AFRICA:
        return JOBGETHER_PLACES
    region = next(
        (r for r in _JOBGETHER_REGIONS if countries[0] in AREAS[r]), "worldwide"
    )
    return ",".join(p.casefold().replace(" ", "-") for p in (countries[0], region))


_JOBGETHER_REGIONS = ("europe", "asia", "latin america", "north america", "oceania")


async def jobgether(
    get: Getter, terms: Sequence[str], countries: Sequence[str] = ()
) -> list[Posting]:
    places = _jobgether_places(countries)
    out: list[Posting] = []
    for term in terms:
        data = await get(
            "https://jobgether.com/api/v1/jobs?keyword="
            f"{quote(term)}&locations={places}&sort=date&limit=25"
        )
        for j in _items(data, "jobs"):
            if not (_text(j.get("title")) and _text(j.get("url"))):
                continue
            functions = j.get("jobFunctions")
            about = (
                ", ".join(str(f) for f in functions)
                if isinstance(functions, list)
                else ""
            )
            # The listing carries no description, so the facts it does give stand in.
            facts = [
                _text(j.get("title")),
                about,
                _text(j.get("contractType")),
                _text(j.get("experience")),
                _text(j.get("remote")),
            ]
            out.append(
                Posting(
                    "jobgether",
                    _text(j.get("company")),
                    _text(j.get("title")),
                    _text(j.get("location")) or None,
                    _text(j.get("url")),
                    "\n".join(f for f in facts if f),
                    _when(j.get("postedAt")),
                    _text(j.get("salaryRange")) or None,
                    markup=False,
                )
            )
    return out


MYJOBMAG_FEED = "https://www.myjobmag.co.ke/jobsxml.xml"
# "Accountant at Acme Ltd": the role, then the employer after the last " at ".
_ROLE_AT = re.compile(r"^(?P<title>.+?)\s+at\s+(?P<company>[^@]+)$", re.I)
# Posts that bundle several roles under one heading name no single job to match.
_BUNDLE = re.compile(
    r"^(?:vacant positions|job openings|job vacancies|vacancies|"
    r"various positions|multiple positions|recruitment|jobs)\b",
    re.I,
)


def _rss_when(value: str | None) -> datetime | None:
    """An RSS date ("Thu, 19 Nov 2026 09:00:34 GMT"), or None."""
    try:
        moment = parsedate_to_datetime((value or "").strip())
    except (TypeError, ValueError, IndexError):
        return None
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)


async def myjobmag(get: Getter, terms: Sequence[str]) -> list[Posting]:
    """MyJobMag Kenya's public RSS feed of its newest jobs.

    The feed cannot be searched, so every recent job comes back and the matching rules
    decide which fit. Each item gives the role and employer in its title and a short
    note about the employer; the full posting is on the link.
    """
    del terms  # one feed for everyone
    data = await get(MYJOBMAG_FEED)
    if not isinstance(data, bytes):
        raise FeedError("did not send its RSS feed")
    if b"<!DOCTYPE" in data[:2048] or b"<!ENTITY" in data:
        raise FeedError("sent a feed we will not read")
    try:
        root = ElementTree.fromstring(data)
    except ElementTree.ParseError:
        raise FeedError("sent a feed we could not read") from None
    out: list[Posting] = []
    for item in root.iter("item"):
        heading = _text(item.findtext("title"))
        link = _text(item.findtext("link"))
        found = _ROLE_AT.match(heading)
        if not (found and link.startswith("https://www.myjobmag.co.ke/")):
            continue
        title = found.group("title").strip()
        if _BUNDLE.match(title):
            continue
        industry = _text(item.findtext("industry"))
        note = _text(item.findtext("description"))
        out.append(
            Posting(
                "myjobmag",
                found.group("company").strip(),
                title,
                "Kenya",
                link,
                "\n".join(p for p in [title, industry, note] if p),
                _rss_when(item.findtext("pubDate")),
                markup=False,
            )
        )
        if len(out) >= PER_FEED_LIMIT:
            break
    return out


CAREERPOINT_FEED = "https://www.careerpointkenya.co.ke/feed/"
# "Dentist Job Lodwar Hills Hospital": the role, then the employer after " Job ".
_ROLE_JOB = re.compile(r"^(?P<title>.+?)\s+Job\s+(?P<company>\S.*)$")
_TAG = re.compile(r"<[^>]+>")


async def careerpoint(get: Getter, terms: Sequence[str]) -> list[Posting]:
    """Career Point Kenya's public RSS feed of its newest jobs.

    Same care as MyJobMag: the feed cannot be searched, nothing but the role, employer,
    date, a short excerpt and the link is taken, and the link must stay on its site.
    """
    del terms
    data = await get(CAREERPOINT_FEED)
    if not isinstance(data, bytes):
        raise FeedError("did not send its RSS feed")
    if b"<!DOCTYPE" in data[:2048] or b"<!ENTITY" in data:
        raise FeedError("sent a feed we will not read")
    try:
        root = ElementTree.fromstring(data)
    except ElementTree.ParseError:
        raise FeedError("sent a feed we could not read") from None
    out: list[Posting] = []
    for item in root.iter("item"):
        found = _ROLE_JOB.match(html.unescape(_text(item.findtext("title"))))
        link = _text(item.findtext("link"))
        if not (found and link.startswith("https://www.careerpointkenya.co.ke/")):
            continue
        title = found.group("title").strip()
        excerpt = html.unescape(_TAG.sub(" ", _text(item.findtext("description"))))
        excerpt = re.sub(r"\s+The post .* appeared first on .*$", "", excerpt).strip()
        out.append(
            Posting(
                "careerpoint",
                found.group("company").strip(),
                title,
                "Kenya",
                link,
                "\n".join(p for p in [title, excerpt] if p),
                _rss_when(item.findtext("pubDate")),
                markup=False,
            )
        )
        if len(out) >= PER_FEED_LIMIT:
            break
    return out


WWR_FEED = "https://weworkremotely.com/remote-jobs.rss"
# "Acme Inc.: Senior PHP Developer": the employer, then the role after the first ": ".
_COMPANY_ROLE = re.compile(r"^(?P<company>[^:]+?):\s+(?P<title>\S.*)$")


async def weworkremotely(get: Getter, terms: Sequence[str]) -> list[Posting]:
    """We Work Remotely's public RSS feed of its newest remote jobs.

    Anyone may use the feed if each job links back to We Work Remotely, which every
    posting here does: its link is the job's page there. The feed cannot be searched,
    so the matching rules decide which jobs fit. `region` says who may apply, for
    example "Anywhere in the World" or "USA Only", and is kept as the place.
    """
    del terms  # one feed for everyone
    data = await get(WWR_FEED)
    if not isinstance(data, bytes):
        raise FeedError("did not send its RSS feed")
    if b"<!DOCTYPE" in data[:2048] or b"<!ENTITY" in data:
        raise FeedError("sent a feed we will not read")
    try:
        root = ElementTree.fromstring(data)
    except ElementTree.ParseError:
        raise FeedError("sent a feed we could not read") from None
    out: list[Posting] = []
    for item in root.iter("item"):
        link = _text(item.findtext("link"))
        found = _COMPANY_ROLE.match(_text(item.findtext("title")))
        if not (found and link.startswith("https://weworkremotely.com/")):
            continue
        # "USA Only" reads as "USA": the matching rules say who it is open to.
        region = re.sub(r"\s+only$", "", _text(item.findtext("region")), flags=re.I)
        out.append(
            Posting(
                "weworkremotely",
                found.group("company").strip(),
                found.group("title").strip(),
                region or "Remote",
                link,
                _text(item.findtext("description")),
                _rss_when(item.findtext("pubDate")),
            )
        )
        if len(out) >= PER_FEED_LIMIT:
            break
    return out


FEEDS: dict[str, Callable[[Getter, Sequence[str]], Awaitable[list[Posting]]]] = {
    "remotive": remotive,
    "remoteok": remoteok,
    "jobicy": jobicy,
    "himalayas": himalayas,
    "jobgether": jobgether,
    "myjobmag": myjobmag,
    "careerpoint": careerpoint,
    "weworkremotely": weworkremotely,
}
BOARDS = {"greenhouse": greenhouse, "lever": lever, "ashby": ashby}


def parse_board(entry: str) -> tuple[str, str] | None:
    """`greenhouse:stripe` as ("greenhouse", "stripe"), or None when it is not valid."""
    kind, _, token = entry.partition(":")
    if kind in BOARDS and _TOKEN.fullmatch(token):
        return kind, token.lower()
    return None


async def collect(
    sources: Sequence[str],
    boards: Sequence[str],
    terms: Sequence[str],
    get: Getter = http_get,
    countries: Sequence[str] = (),
) -> tuple[list[Posting], list[str]]:
    """Every posting the chosen feeds and boards give, and a sentence per failure."""
    postings: list[Posting] = []
    problems: list[str] = []
    # Each feed is started only when its turn comes, so one failing never leaves another
    # unawaited, and nothing one feed sends can stop the others.
    jobs: list[tuple[str, Callable[[], Awaitable[list[Posting]]]]] = []

    def feed(name: str) -> Callable[[], Awaitable[list[Posting]]]:
        # These two can be asked for one country; the rest are sorted out afterwards.
        if name == "himalayas":
            return lambda: himalayas(get, terms, countries)
        if name == "jobgether":
            return lambda: jobgether(get, terms, countries)
        return lambda: FEEDS[name](get, terms)

    def board(kind: str, token: str) -> Callable[[], Awaitable[list[Posting]]]:
        return lambda: BOARDS[kind](get, token)

    for name in sources:
        if name in FEEDS:
            jobs.append((SOURCE_NAMES[name], feed(name)))
    for entry in boards:
        parsed = parse_board(entry)
        if parsed:
            kind, token = parsed
            jobs.append((f"{SOURCE_NAMES[kind]} board {token}", board(kind, token)))
    for label, start in jobs:
        try:
            postings.extend(await start())
        except FeedError as error:
            problems.append(f"{label} {error}.")
        except Exception:  # a feed's own oddity must not stop the run
            problems.append(f"{label} sent something we could not read.")
    return postings, problems


# The hosts a company board is found on. Only these exact hosts count.
BOARD_HOSTS = {
    "ashby": ("jobs.ashbyhq.com",),
    "greenhouse": ("boards.greenhouse.io", "job-boards.greenhouse.io"),
    "lever": ("jobs.lever.co",),
}
MAX_WORDS = 60
_NOT_WORDS = re.compile(r"[^\w+#./ -]")


def search_words(role: str) -> str:
    """A target role as plain search words: no quotes, operators or leading signs."""
    cleaned = _NOT_WORDS.sub(" ", role.casefold())
    words = [w.lstrip("-./") for w in cleaned.split()]
    return " ".join(w for w in words if w and w not in ("or", "and"))[
        :MAX_WORDS
    ].strip()


def board_from_link(link: object, kind: str) -> str | None:
    """`ashby:acme` from a link to that company's board, or None for any other link."""
    if not isinstance(link, str):
        return None
    try:
        parts = urlsplit(link.strip())
    except ValueError:
        return None
    if parts.scheme != "https" or parts.netloc.lower() not in BOARD_HOSTS[kind]:
        return None
    segments = parts.path.split("/")
    token = segments[1] if len(segments) > 1 else ""
    if token.lower() == "embed":
        return None
    parsed = parse_board(f"{kind}:{token}")
    return f"{parsed[0]}:{parsed[1]}" if parsed else None


LOCAL = "local"
REMOTE = "remote"
RINGS = (LOCAL, REMOTE)
# Where a remote job says it is open to people in the person's part of the world.
OPEN_WORDS = ("Africa", "EMEA", "worldwide", "anywhere")
MAX_PLACES = 3


def place_terms(places: Sequence[str]) -> list[str]:
    """Place names as plain quoted-safe words: no quotes, operators or leading signs."""
    clean = (search_words(p) for p in places)
    return list(dict.fromkeys(c for c in clean if c))[:MAX_PLACES]


def _any(terms: Sequence[str]) -> str:
    return "(" + " OR ".join(f'"{t}"' for t in terms) + ")"


def board_query(
    words: str, kind: str, ring: str, places: Sequence[str], country: str
) -> str | None:
    """The site-limited Google query for one ring, or None when it has no place to use.

    Ring `local` looks for the role in the person's own town or country. Ring `remote`
    looks for remote roles that name the person's country or an open region.
    """
    sites = " OR ".join(f"site:{host}" for host in BOARD_HOSTS[kind])
    if ring == LOCAL:
        named = place_terms([*places, country])
        return f'{sites} "{words}" {_any(named)}' if named else None
    own = place_terms([country])
    # Without a country there is no region to name, so ask only for open roles.
    wide = [*own, *OPEN_WORDS] if own else ["worldwide", "anywhere"]
    return f'{sites} "{words}" remote {_any(wide)}'


async def find_boards(
    get: Getter,
    key: str,
    words: str,
    kind: str,
    answered: Callable[[], None] | None = None,
    *,
    ring: str = REMOTE,
    places: Sequence[str] = (),
    country: str = "",
) -> list[str]:
    """One paid, site-limited Google search of the past week, for board names only.

    The key is in the address, so neither it nor the answer is put into an error.
    """
    query = board_query(words, kind, ring, places, country)
    if query is None:
        return []
    data = await get(
        "https://serpapi.com/search.json?engine=google&hl=en&num=20&tbs=qdr:w"
        f"&q={quote(query)}&api_key={quote(key)}"
    )
    if answered is not None:  # only a search that was answered uses the allowance
        answered()
    if isinstance(data, dict) and data.get("error"):
        if "hasn't returned any results" in str(data["error"]).lower():
            return []
        raise FeedError("answered with an error")
    found = (
        board_from_link(item.get("link"), kind)
        for item in _items(data, "organic_results")
    )
    return list(dict.fromkeys(board for board in found if board))
