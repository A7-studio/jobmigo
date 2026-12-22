from datetime import UTC, datetime, timedelta
from typing import Any

import asyncpg
import pytest

from engine.catalogue import companies
from engine.catalogue.companies import (
    boards_in_page,
    check,
    found_board,
    open_jobs,
    parse_company,
)
from engine.db import Database
from engine.discovery.sources import FeedError
from engine.errors import ApiError
from engine.jobs.fetch import Page
from tests.db import upgrade

ACME = """---
title: "Acme"
slug: acme
website: https://acme.example/
careers_url: https://acme.example/careers/
region: worldwide
remote_policy: fully-remote
technologies:
  - python
---

## Company blurb

slug: not-this
"""


def page(markup: str, url: str = "https://acme.example/careers/") -> Page:
    return Page(text="", title=None, final_url=url, truncated=False, markup=markup)


def test_a_company_file_gives_its_fields() -> None:
    company = parse_company(ACME)
    assert company is not None
    assert (company.slug, company.name, company.region) == ("acme", "Acme", "worldwide")
    assert company.careers_url == "https://acme.example/careers/"
    assert company.remote_policy == "fully-remote"


@pytest.mark.parametrize(
    "text",
    [
        "no front matter",
        '---\ntitle: "X"\n---\n',
        "---\ntitle: X\nslug: ../etc\n---\n",
        "---\nslug: acme\n---\n",
    ],
)
def test_a_file_without_a_name_and_slug_is_left_out(text: str) -> None:
    assert parse_company(text) is None


def test_a_link_that_is_not_http_is_dropped() -> None:
    company = parse_company(
        ACME.replace("https://acme.example/careers/", "javascript:x")
    )
    assert company is not None and company.careers_url is None


def test_board_links_are_found_most_linked_first() -> None:
    markup = """
      <a href="https://jobs.lever.co/acme/123">a</a>
      <a href="https://jobs.lever.co/acme/456">b</a>
      <script src="https://boards.greenhouse.io/embed/job_board/js?for=acmeco"></script>
      <a href="https://jobs.ashbyhq.com/acme-labs">c</a>
      <a href="https://apply.workable.com/acme-w/">d</a>
      <a href="https://jobs.lever.co/embed">e</a>
      <a href="https://example.com/jobs.lever.co.html">f</a>
    """
    found = boards_in_page(markup)
    assert found[0] == "lever:acme"
    assert set(found) == {
        "lever:acme",
        "greenhouse:acmeco",
        "ashby:acme-labs",
        "workable:acme-w",
    }


def test_board_api_addresses_count_too() -> None:
    markup = """
      fetch("https://api.lever.co/v0/postings/fifteen?mode=json")
      fetch("https://boards-api.greenhouse.io/v1/boards/acme/jobs")
      fetch("https://api.ashbyhq.com/posting-api/job-board/beta")
    """
    assert set(boards_in_page(markup)) == {
        "lever:fifteen",
        "greenhouse:acme",
        "ashby:beta",
    }


def test_no_board_on_a_plain_page() -> None:
    assert boards_in_page("<a href='/careers/engineer'>Engineer</a>") == []


async def test_a_workable_board_counts_its_jobs() -> None:
    async def get(url: str) -> Any:
        assert url == "https://apply.workable.com/api/v1/widget/accounts/acme"
        return {"name": "Acme", "jobs": [{"title": "A"}, {"title": "B"}]}

    assert await open_jobs("workable:acme", get) == 2


async def test_a_board_that_answers_badly_is_not_a_board() -> None:
    async def get(url: str) -> Any:
        return {"error": "nope"}

    with pytest.raises(FeedError):
        await open_jobs("workable:acme", get)
    with pytest.raises(FeedError):
        await open_jobs("other:acme", get)


async def test_check_keeps_the_first_board_that_answers() -> None:
    async def get(url: str) -> Any:
        if "lever" in url:
            raise FeedError("answered with status 404", 404)
        return {"jobs": [{"title": "Engineer", "absolute_url": "https://x"}]}

    async def read(url: str) -> Page:
        return page(
            '<a href="https://jobs.lever.co/gone">x</a>'
            '<a href="https://jobs.lever.co/gone">x</a>'
            '<a href="https://boards.greenhouse.io/acme">y</a>'
        )

    result = await check("https://acme.example/careers/", None, None, get, read)
    assert (result.board, result.open_jobs, result.problem) == (
        "greenhouse:acme",
        1,
        None,
    )


async def test_check_says_why_there_is_no_board() -> None:
    async def get(url: str) -> Any:
        raise AssertionError("no board to read")

    async def blocked(url: str) -> Page:
        raise ApiError(422, "robots", "That site asks not to be read.")

    async def plain(url: str) -> Page:
        return page("<p>We are hiring</p>")

    first = await check("https://acme.example/careers/", None, None, get, blocked)
    assert first.board is None and first.problem == (
        "Careers page: That site asks not to be read."
    )
    second = await check(None, "https://acme.example/", None, get, plain)
    assert second.problem == "No Greenhouse, Lever, Ashby or Workable board linked."
    third = await check(None, None, None, get, plain)
    assert third.problem == "No careers page or website listed."


async def test_a_careers_link_that_is_itself_a_board_needs_no_page() -> None:
    async def get(url: str) -> Any:
        return [{"text": "Engineer", "hostedUrl": "https://x"}]

    async def read(url: str) -> Page:
        raise ApiError(422, "robots", "That site asks not to be read.")

    result = await check("https://jobs.lever.co/acme", None, None, get, read)
    assert (result.board, result.open_jobs) == ("lever:acme", 1)


def test_a_found_slug_names_its_board() -> None:
    assert found_board("found-lever-acme-labs") == "lever:acme-labs"
    assert found_board("acme") is None
    assert found_board("found-other-acme") is None


async def rows(db_url: str, query: str) -> list[Any]:
    connection = await asyncpg.connect(db_url)
    try:
        return list(await connection.fetch(query))
    finally:
        await connection.close()


async def test_a_run_lists_companies_adds_found_boards_and_checks_them(
    db_url: str,
) -> None:
    await upgrade(db_url)
    connection = await asyncpg.connect(db_url)
    try:
        await connection.execute(
            "insert into engine.found_board (board, words, country) values "
            "('ashby:beta', 'flutter', 'KE'), ('ashby:beta', 'react', ''), "
            "('greenhouse:acme', 'python', '')"
        )
    finally:
        await connection.close()
    other = ACME.replace("Acme", "Zed").replace("acme", "zed")

    async def get(url: str) -> Any:
        if url == companies.LIST_TREE:
            return {
                "tree": [
                    {"type": "blob", "path": "src/companies/acme.md"},
                    {"type": "blob", "path": "src/companies/zed.md"},
                    {"type": "blob", "path": "src/assets/logo.png"},
                ]
            }
        if "greenhouse" in url:
            return {"jobs": [{"title": "A"}, {"title": "B"}]}
        if "ashbyhq" in url:
            return {"jobs": [{"title": "C"}]}
        raise FeedError("answered with status 404", 404)

    async def get_text(url: str) -> str:
        return ACME if url.endswith("acme.md") else other

    seen: list[str] = []

    async def read(url: str) -> Page:
        seen.append(url)
        if "acme" in url:
            return page('<a href="https://boards.greenhouse.io/acme">Jobs</a>')
        return page("<p>No board here</p>", url)

    database = Database(db_url)
    try:
        at = datetime(2026, 12, 22, tzinfo=UTC)
        summary = await companies.run(
            database, get=get, get_text=get_text, read_page=read, now=at
        )
        assert summary == {
            "listed": 2,
            "found_boards_added": 2,
            "checked": 4,
            "with_board": 3,
        }
        stored = {
            r["slug"]: r
            for r in await rows(
                db_url,
                "select slug, source, board, open_jobs, problem, checked_at "
                "from engine.catalogue_company",
            )
        }
        assert stored["acme"]["board"] == "greenhouse:acme"
        assert stored["acme"]["open_jobs"] == 2
        assert stored["zed"]["board"] is None
        assert stored["zed"]["problem"].startswith("No Greenhouse")
        assert stored["found-ashby-beta"]["source"] == "found"
        assert stored["found-ashby-beta"]["open_jobs"] == 1
        # The found board turned out to be the listed company's own, so it was removed.
        assert "found-greenhouse-acme" not in stored
        assert sorted(seen) == [
            "https://acme.example/careers/",
            "https://zed.example/careers/",
        ]

        # A day later nothing is due, and a known board is not added again.
        again = await companies.run(
            database,
            get=get,
            get_text=get_text,
            read_page=read,
            now=at + timedelta(days=1),
        )
        assert again["checked"] == 0
        assert again["found_boards_added"] == 0
        count = await rows(db_url, "select count(*) as n from engine.catalogue_company")
        assert count[0]["n"] == 3
    finally:
        await database.dispose()


async def test_one_company_failing_does_not_stop_the_others(db_url: str) -> None:
    await upgrade(db_url)

    async def get(url: str) -> Any:
        if url == companies.LIST_TREE:
            return {"tree": [{"type": "blob", "path": "src/companies/acme.md"}]}
        raise FeedError("answered with status 404", 404)

    async def get_text(url: str) -> str:
        return ACME

    async def read(url: str) -> Page:
        raise RuntimeError("odd")

    database = Database(db_url)
    try:
        summary = await companies.run(
            database, get=get, get_text=get_text, read_page=read
        )
    finally:
        await database.dispose()
    assert summary["checked"] == 1
    stored = await rows(db_url, "select problem from engine.catalogue_company")
    assert stored[0]["problem"] == "Could not be checked."
