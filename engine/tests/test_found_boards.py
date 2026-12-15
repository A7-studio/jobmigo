"""Company boards found by site-limited searches, and read in the daily search."""

import asyncio
from collections import Counter
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import unquote

import asyncpg
import pytest
from fastapi import FastAPI

from engine.discovery import found, scheduler, service, sources
from tests.test_cv_routes import USER_A, auth, http
from tests.test_discovery import LONG, app, feed_date, setup_person, turn_on_serpapi

__all__ = ["app"]

KEY = "test-key-never-shown"
NOW = datetime.now(UTC).replace(hour=12, minute=0, second=0, microsecond=0)


def results(*links: str) -> dict[str, Any]:
    return {"organic_results": [{"link": link, "title": "x"} for link in links]}


class Web:
    """Stands in for SerpApi and the board feeds. Records every address asked."""

    def __init__(self, links: tuple[str, ...] = (), missing: tuple[str, ...] = ()):
        self.links = links
        self.missing = missing
        self.asked: list[str] = []

    async def __call__(self, url: str) -> Any:
        self.asked.append(url)
        if "serpapi.com" in url:
            return (
                results(*self.links)
                if "engine=google&" in url
                else {"jobs_results": []}
            )
        if any(f"/{token}" in url for token in self.missing):
            raise sources.FeedError("answered with status 404", 404)
        if "ashbyhq" in url:
            token = url.rsplit("/", 1)[1]
            return {
                "jobs": [
                    {
                        "title": "Flutter Engineer",
                        "location": "Remote",
                        "jobUrl": f"https://jobs.ashbyhq.com/{token}/1",
                        "descriptionPlain": LONG,
                        "publishedAt": feed_date(2, "+00:00"),
                    }
                ]
            }
        raise sources.FeedError("could not be reached or answered badly")

    @property
    def searches(self) -> list[str]:
        return [unquote(u) for u in self.asked if "engine=google&" in u]


async def rows(db_url: str, query: str, *args: Any) -> list[Any]:
    connection = await asyncpg.connect(db_url)
    try:
        return list(await connection.fetch(query, *args))
    finally:
        await connection.close()


async def remember(
    db_url: str, board: str, words: str, days_ago: int = 0, country: str = ""
) -> None:
    await rows(
        db_url,
        "insert into engine.found_board (board, words, country, found_at) "
        "values ($1, $2, $3, $4)",
        board,
        words,
        country,
        datetime.now(UTC) - timedelta(days=days_ago),
    )


async def used(db_url: str) -> int:
    answer = await rows(
        db_url,
        "select coalesce(sum(calls), 0) as n from engine.source_call "
        "where source = 'serpapi_sites'",
    )
    return int(answer[0]["n"])


async def ready(app: FastAPI, db_url: str) -> str:
    """A person with tracks who ticked Google Jobs. Returns their first search words."""
    await setup_person(app, db_url)
    await turn_on_serpapi(app)
    track = await rows(
        db_url,
        "select target_roles from engine.track where user_id = $1 order by name",
        USER_A,
    )
    words = found.words_of([r["target_roles"] for r in track])
    assert words
    return words[0]


# --- search and results ----------------------------------------------------------


@pytest.mark.parametrize(
    ("kind", "link", "board"),
    [
        ("ashby", "https://jobs.ashbyhq.com/Acme/123", "ashby:acme"),
        ("greenhouse", "https://boards.greenhouse.io/acme/jobs/1", "greenhouse:acme"),
        ("greenhouse", "https://job-boards.greenhouse.io/acme", "greenhouse:acme"),
        ("lever", "https://jobs.lever.co/acme/abc?x=1", "lever:acme"),
    ],
)
def test_a_board_link_becomes_a_board(kind: str, link: str, board: str) -> None:
    assert sources.board_from_link(link, kind) == board


@pytest.mark.parametrize(
    "link",
    [
        "http://jobs.ashbyhq.com/acme",
        "https://jobs.ashbyhq.com.evil.example/acme",
        "https://evil.example/jobs.ashbyhq.com/acme",
        "https://jobs.ashbyhq.com@evil.example/acme",
        "https://jobs.ashbyhq.com:8443/acme",
        "https://jobs.ashbyhq.com/",
        "https://jobs.ashbyhq.com/a%20b",
        "https://jobs.ashbyhq.com/..",
        "https://jobs.lever.co/acme",
        "https://[broken",
        None,
        7,
    ],
)
def test_other_links_are_refused(link: object) -> None:
    assert sources.board_from_link(link, "ashby") is None


def test_the_embed_path_is_not_a_company() -> None:
    link = "https://boards.greenhouse.io/embed/job_app?for=acme"
    assert sources.board_from_link(link, "greenhouse") is None


def test_role_words_lose_quotes_and_operators() -> None:
    assert (
        sources.search_words('Flutter" OR site:evil.example -remote (Dev)')
        == "flutter site evil.example remote dev"
    )
    assert sources.search_words("C++ / C# Engineer") == "c++ c# engineer"
    assert len(sources.search_words("word " * 40)) <= 60
    assert sources.search_words('"" -- ()') == ""


async def test_a_search_is_limited_to_the_site_and_the_past_week() -> None:
    web = Web(
        links=(
            "https://jobs.ashbyhq.com/acme/1",
            "https://jobs.ashbyhq.com/acme/2",
            "https://example.com/acme",
        )
    )
    boards = await sources.find_boards(web, KEY, "flutter developer", "ashby")
    assert boards == ["ashby:acme"]
    assert 'q=site:jobs.ashbyhq.com "flutter developer" remote' in web.searches[0]
    assert "tbs=qdr:w" in web.searches[0]


async def test_empty_and_error_answers() -> None:
    async def nothing(url: str) -> Any:
        return {"error": "Google hasn't returned any results for this query."}

    async def broken(url: str) -> Any:
        return {"error": f"Invalid API key {KEY}"}

    assert await sources.find_boards(nothing, KEY, "x", "lever") == []
    with pytest.raises(sources.FeedError) as caught:
        await sources.find_boards(broken, KEY, "x", "lever")
    assert KEY not in str(caught.value)


# --- finding and the allowance ---------------------------------------------------


async def test_two_searches_a_day_rotating_and_none_repeated_in_a_week(
    app: FastAPI, db_url: str
) -> None:
    await ready(app, db_url)
    web = Web(links=("https://jobs.ashbyhq.com/acme/1",))
    assert await found.find(app.state.database, KEY, web, NOW) == 2
    assert await found.find(app.state.database, KEY, web, NOW) == 0
    assert len(web.searches) == 2 and await used(db_url) == 2
    for day in range(1, 7):
        await found.find(app.state.database, KEY, web, NOW + timedelta(days=day))
    assert len(web.searches) == len(set(web.searches))  # no pair twice within 7 days
    kinds = await rows(db_url, "select distinct kind from engine.board_search")
    assert {r["kind"] for r in kinds} == {"ashby", "greenhouse", "lever"}
    stored = await rows(db_url, "select distinct board from engine.found_board")
    assert [r["board"] for r in stored] == ["ashby:acme"]


async def test_two_callers_at_once_still_make_two_searches(
    app: FastAPI, db_url: str
) -> None:
    await ready(app, db_url)
    web = Web()
    made = await asyncio.gather(
        *(found.find(app.state.database, KEY, web, NOW) for _ in range(4))
    )
    assert sum(made) == 2 and len(web.searches) == 2


@pytest.mark.parametrize(
    ("source", "calls", "expected"),
    [
        ("serpapi_sites", 59, 1),
        ("serpapi_sites", 60, 0),
        ("serpapi", 199, 1),
        ("serpapi", 200, 0),
    ],
)
async def test_the_monthly_limits(
    app: FastAPI, db_url: str, source: str, calls: int, expected: int
) -> None:
    await ready(app, db_url)
    await rows(
        db_url,
        "insert into engine.source_call (user_id, source, month, calls) "
        "values ($1, $2, $3, $4)",
        found.EVERYONE,
        source,
        NOW.strftime("%Y-%m"),
        calls,
    )
    assert await found.find(app.state.database, KEY, Web(), NOW) == expected


async def test_nothing_is_searched_without_a_key_or_a_google_jobs_tick(
    app: FastAPI, db_url: str
) -> None:
    await setup_person(app, db_url)  # tracks, but Google Jobs never ticked
    web = Web()
    assert await found.find(app.state.database, KEY, web, NOW) == 0
    await turn_on_serpapi(app)
    assert await found.find(app.state.database, None, web, NOW) == 0
    await rows(db_url, "update engine.discovery_setting set enabled = false")
    assert await found.find(app.state.database, KEY, web, NOW) == 0
    assert web.asked == []


async def test_a_guest_cannot_switch_it_on(app: FastAPI) -> None:
    async with http(app) as client:
        answer = await client.put(
            "/internal/discovery/settings",
            headers={**auth(USER_A), "x-jobmigo-guest": "1"},
            json={},
        )
    assert answer.status_code == 403


async def test_a_failed_search_is_not_counted_and_stops_this_round(
    app: FastAPI, db_url: str, caplog: pytest.LogCaptureFixture
) -> None:
    await ready(app, db_url)
    asked: list[str] = []

    async def down(url: str) -> Any:
        asked.append(url)
        raise sources.FeedError("answered with status 500", 500)

    assert await found.find(app.state.database, KEY, down, NOW) == 0
    assert len(asked) == 1 and await used(db_url) == 0
    assert KEY not in caplog.text


async def test_an_unexpected_failure_does_not_stop_the_daily_searches(
    app: FastAPI,
    db_url: str,
    caplog: pytest.LogCaptureFixture,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await ready(app, db_url)
    await rows(db_url, "update engine.discovery_setting set run_hour = 0")

    async def odd(url: str) -> Any:
        if "engine=google&" in url:
            raise RuntimeError(url)
        return {"jobs_results": []}

    monkeypatch.setattr(sources, "http_get", odd)
    assert await scheduler.tick(app.state.database, NOW, KEY) == 1
    assert KEY not in caplog.text and await used(db_url) == 0


async def test_every_pair_gets_its_turn_over_many_months(
    app: FastAPI, db_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    # 25 titles on 3 hosts: more pairs than two searches a day can cover in 30 days.
    titles = [f"role {number:02}" for number in range(25)]

    async def wanted(session: object) -> list[found.Want]:
        # No place is named, so only the remote ring is searched: 75 pairs.
        return [found.Want(title, "", ()) for title in titles]

    monkeypatch.setattr(found, "_wanted", wanted)
    web = Web()
    for day in range(90):
        await found.find(app.state.database, KEY, web, NOW + timedelta(days=day))
    times = Counter(web.searches)
    assert len(times) == 75
    assert min(times.values()) >= 2 and max(times.values()) - min(times.values()) <= 1


async def test_old_rows_are_forgotten(app: FastAPI, db_url: str) -> None:
    words = await ready(app, db_url)
    await remember(db_url, "ashby:old", "flutter", days_ago=31)
    await remember(db_url, "ashby:new", "flutter", days_ago=1)
    for title, days_ago in ((words, 31), ("gone", 31), ("recent", 1)):
        await rows(
            db_url,
            "insert into engine.board_search (words, kind, searched_at) "
            "values ($1, 'ashby', $2)",
            title,
            datetime.now(UTC) - timedelta(days=days_ago),
        )
    await found.find(app.state.database, None, Web())
    left = await rows(db_url, "select board from engine.found_board")
    assert [r["board"] for r in left] == ["ashby:new"]
    # An old search is kept only while someone's search still uses its words.
    kept = await rows(db_url, "select words from engine.board_search")
    assert {r["words"] for r in kept} == {words, "recent"}
    await rows(db_url, "update engine.discovery_setting set enabled = false")
    await found.find(app.state.database, None, Web())
    kept = await rows(db_url, "select words from engine.board_search")
    assert [r["words"] for r in kept] == ["recent"]


# --- reading found boards --------------------------------------------------------


async def search(app: FastAPI, web: Web, key: str | None = KEY) -> Any:
    return await service.run_discovery(
        user_id=USER_A,
        trigger="manual",
        database=app.state.database,
        get=web,
        serpapi_key=key,
    )


async def test_a_run_reads_found_boards_for_its_roles(
    app: FastAPI, db_url: str
) -> None:
    words = await ready(app, db_url)
    await remember(db_url, "ashby:newco", words)
    await remember(db_url, "ashby:other", "gardener")
    web = Web()
    result = await search(app, web)
    assert result.added == 1 and result.problems == []
    assert any(u.endswith("/job-board/newco") for u in web.asked)
    assert not any(u.endswith("/job-board/other") for u in web.asked)
    async with http(app) as client:
        matches = await client.get("/internal/discovery/matches", headers=auth(USER_A))
    assert matches.json()[0]["source"] == "ashby"


async def test_at_most_fifteen_newest_and_never_an_own_board(
    app: FastAPI, db_url: str
) -> None:
    words = await ready(app, db_url)
    for number in range(20):
        await remember(db_url, f"ashby:co{number:02}", words, days_ago=number)
    web = Web()
    roles = [[words]]
    postings, problems = await found.read(
        app.state.database, roles, ["ashby:CO00"], web
    )
    assert len(web.asked) == 15 and len(postings) == 15 and problems == []
    assert web.asked[0].endswith("/co01") and web.asked[-1].endswith("/co15")


async def test_a_gone_board_is_removed_quietly_and_others_get_one_sentence(
    app: FastAPI, db_url: str
) -> None:
    words = await ready(app, db_url)
    await remember(db_url, "ashby:gone", words)
    await remember(db_url, "lever:flaky", words)
    await remember(db_url, "greenhouse:flaky", words)
    postings, problems = await found.read(
        app.state.database, [[words]], [], Web(missing=("gone",))
    )
    assert postings == []
    assert problems == ["2 newly found company boards could not be read."]
    left = await rows(db_url, "select board from engine.found_board order by board")
    assert [r["board"] for r in left] == ["greenhouse:flaky", "lever:flaky"]


async def test_the_time_limit_keeps_what_was_read(
    app: FastAPI, db_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    words = await ready(app, db_url)
    await remember(db_url, "ashby:quick", words, days_ago=0)
    await remember(db_url, "ashby:slow", words, days_ago=1)
    monkeypatch.setattr(found, "READ_SECONDS", 0.3)
    fast = Web()

    async def get(url: str) -> Any:
        if url.endswith("/slow"):
            await asyncio.sleep(5)
        return await fast(url)

    postings, problems = await found.read(app.state.database, [[words]], [], get)
    assert [p.company for p in postings] == ["quick"] and problems == []


async def test_nothing_is_read_without_google_jobs_or_a_key(
    app: FastAPI, db_url: str
) -> None:
    words = await ready(app, db_url)
    await remember(db_url, "ashby:newco", words)
    web = Web()
    await search(app, web, key=None)
    await rows(db_url, "update engine.discovery_setting set sources = '{}'")
    await search(app, web)
    assert not any("ashbyhq" in u for u in web.asked)


# --- rings: the nearest places are searched first ---------------------------------

SITES = "site:jobs.lever.co"


def test_the_local_ring_asks_for_the_role_in_the_persons_place() -> None:
    query = sources.board_query("accountant", "lever", "local", ("Nairobi",), "Kenya")
    assert query == f'{SITES} "accountant" ("nairobi" OR "kenya")'


def test_the_remote_ring_asks_for_remote_roles_open_to_the_country() -> None:
    query = sources.board_query("accountant", "lever", "remote", ("Nairobi",), "Kenya")
    assert query == (
        f'{SITES} "accountant" remote '
        '("kenya" OR "Africa" OR "EMEA" OR "worldwide" OR "anywhere")'
    )
    greenhouse = sources.board_query("x", "greenhouse", "local", (), "Kenya")
    assert greenhouse == (
        'site:boards.greenhouse.io OR site:job-boards.greenhouse.io "x" ("kenya")'
    )


def test_without_a_place_there_is_no_local_search_and_the_remote_one_is_open() -> None:
    assert sources.board_query("x", "lever", "local", (), "") is None
    assert sources.board_query("x", "lever", "remote", (), "") == (
        f'{SITES} "x" remote ("worldwide" OR "anywhere")'
    )


def test_hostile_place_words_cannot_change_the_search() -> None:
    query = sources.board_query(
        "x", "lever", "local", ('Nairobi" OR site:evil.com', "-Kenya"), ""
    )
    assert query is not None
    assert "site:evil.com" not in query.replace("site:jobs.lever.co", "")
    assert query.count('"') % 2 == 0


async def locate(db_url: str, place: str = "Nairobi, Kenya") -> None:
    await rows(db_url, "update engine.track set locations = array[$1]", place)
    await rows(
        db_url, "update engine.discovery_setting set timezone = 'Africa/Nairobi'"
    )


async def test_local_searches_run_before_remote_ones_and_boards_keep_their_country(
    app: FastAPI, db_url: str
) -> None:
    await ready(app, db_url)
    await locate(db_url)
    web = Web(links=("https://jobs.ashbyhq.com/Kenyaco/1",))
    assert await found.find(app.state.database, KEY, web, NOW) == 2
    assert all(
        '"nairobi" OR "kenya"' in q and " remote " not in q for q in web.searches
    )
    # Local ring has 3 hosts: the third local one comes next day, remote after that.
    await found.find(app.state.database, KEY, web, NOW + timedelta(days=1))
    await found.find(app.state.database, KEY, web, NOW + timedelta(days=2))
    assert [" remote " in q for q in web.searches] == [False] * 3 + [True] * 3
    saved = await rows(
        db_url, "select distinct country, ring from engine.board_search order by ring"
    )
    assert [(r["country"], r["ring"]) for r in saved] == [
        ("Kenya", "local"),
        ("Kenya", "remote"),
    ]
    boards = await rows(db_url, "select board, country from engine.found_board")
    assert {(r["board"], r["country"]) for r in boards} == {("ashby:kenyaco", "Kenya")}


async def test_a_person_reads_only_boards_found_for_their_country(
    app: FastAPI, db_url: str
) -> None:
    words = await ready(app, db_url)
    await remember(db_url, "ashby:kenyaco", words, country="Kenya")
    await remember(db_url, "ashby:usco", words, country="United States")
    await remember(db_url, "ashby:oldco", words)  # found before countries were kept
    web = Web()
    await found.read(app.state.database, [[words]], [], web, "Kenya")
    assert [u.rsplit("/", 1)[1] for u in web.asked] == ["kenyaco"]


async def test_the_budget_counts_both_kinds_of_search_for_everyone(
    app: FastAPI, db_url: str
) -> None:
    month = NOW.strftime("%Y-%m")
    for source, calls in (("serpapi", 12), ("serpapi_sites", 5)):
        await rows(
            db_url,
            "insert into engine.source_call (user_id, source, month, calls) "
            "values ($1, $2, $3, $4)",
            found.EVERYONE,
            source,
            month,
            calls,
        )
    report = await found.budget(app.state.database, NOW)
    assert (report.google_jobs, report.site_searches) == (12, 5)
    assert (report.used, report.left, report.limit) == (17, 183, 200)
    async with http(app) as client:
        r = await client.get("/internal/admin/search-budget", headers=auth(USER_A))
        assert r.status_code == 200
        assert r.json()["left"] <= 200 and set(r.json()) >= {
            "googleJobs",
            "siteSearches",
        }
