# ruff: noqa: E501
"""Searching public Telegram job channels, and who posted each job."""

from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import AsyncClient

from engine import guest
from engine.config import Settings
from engine.main import create_app
from engine.telegram import pages, people, search
from tests.conftest import TOKEN
from tests.test_cv_routes import USER_A, auth, http

PAGE = """
<html><body>
<div class="tgme_widget_message_wrap"><div class="tgme_widget_message" data-post="web3_jobs/101">
 <div class="tgme_widget_message_bubble">
  <div class="tgme_widget_message_text js-message_text">
   Solidity Developer (Remote)<br/>We are hiring at Acme Labs.<br/>
   Apply: <a href="https://t.me/recruiter_amy">@recruiter_amy</a> or jobs@acme.io
   <div class="x">nested</div>
  </div>
  <a class="tgme_widget_message_date" href="https://t.me/web3_jobs/101">
   <time datetime="2026-11-12T10:00:00+00:00">10:00</time></a>
 </div></div></div>
<div class="tgme_widget_message_wrap"><div class="tgme_widget_message" data-post="web3_jobs/102">
 <div class="tgme_widget_message_text">Weekly newsletter: nothing here about work.</div>
 <time datetime="2026-11-12T11:00:00+00:00">11:00</time>
</div></div>
<div class="tgme_widget_message_wrap"><div class="tgme_widget_message" data-post="other_channel/9">
 <div class="tgme_widget_message_text">web3 job that is from another channel</div>
</div></div>
<div class="tgme_widget_message_wrap"><div class="tgme_widget_message" data-post="web3_jobs/103">
 <div class="tgme_widget_message_text">Old web3 remote post
 DM @carl_hr or @web3_jobs_bot or @web3_jobs</div>
 <time datetime="2026-09-01T10:00:00+00:00">old</time>
</div></div>
</body></html>
"""
NOW = datetime(2026, 11, 14, 12, 0, tzinfo=UTC)


def test_channel_names_are_checked_before_they_reach_an_address() -> None:
    assert pages.channel_name("@web3_jobs") == "web3_jobs"
    assert pages.channel_name("https://t.me/web3_jobs") == "web3_jobs"
    assert pages.channel_name("t.me/s/web3_jobs/123") == "web3_jobs"
    for bad in (
        "",
        "a",
        "x" * 40,
        "../etc/passwd",
        "name with space",
        "1abcde",
        "a.b.c.d.e",
    ):
        assert pages.channel_name(bad) is None, bad


def test_a_preview_page_becomes_posts_of_that_channel_only() -> None:
    posts = pages.parse_posts(PAGE, "web3_jobs")
    assert [p.post_id for p in posts] == [101, 102, 103]  # not the other channel
    first = posts[0]
    assert first.text.startswith("Solidity Developer (Remote)\nWe are hiring")
    assert "nested" in first.text  # a nested block does not cut the text short
    assert first.posted_at == datetime(2026, 11, 12, 10, 0, tzinfo=UTC)
    assert "https://t.me/recruiter_amy" in first.hrefs


def test_people_are_only_what_the_post_shows() -> None:
    text = "Apply to @recruiter_amy, or jobs@Acme.io. Not @web3_jobs or @some_bot."
    found = people.find_people(text, ["https://t.me/recruiter_amy"], "web3_jobs")
    assert [(p.kind, p.value) for p in found] == [
        ("telegram", "@recruiter_amy"),
        ("email", "jobs@acme.io"),
    ]
    assert found[0].link == "https://t.me/recruiter_amy"
    # A link to a post, to a group invite, or a short handle is not a person.
    none = people.find_people(
        "see t.me/joinchat/abc and @abc",
        ["https://t.me/chan/12", "https://t.me/joinchat"],
        "x",
    )
    assert none == []


async def test_search_keeps_recent_matching_posts_with_who_posted_them() -> None:
    async def fake(url: str) -> str:
        assert url == "https://t.me/s/web3_jobs"
        return PAGE

    body = search.SearchIn(
        channels=["@web3_jobs"], keywords=["solidity", "web3"], days=14
    )
    result = await search.search(body, get=fake, now=NOW)
    assert [p.post_id for p in result.posts] == [101]  # 102 no match, 103 too old
    post = result.posts[0]
    assert post.url == "https://t.me/web3_jobs/101"
    assert post.matched == ["solidity"] and post.title == "Solidity Developer (Remote)"
    assert [(p.kind, p.value) for p in post.people] == [
        ("telegram", "@recruiter_amy"),
        ("email", "jobs@acme.io"),
    ]
    assert result.problems == []


async def test_one_channel_that_cannot_be_read_does_not_stop_the_rest() -> None:
    async def fake(url: str) -> str:
        if "gone_channel" in url:
            raise pages.PageError("is not a public channel we can read")
        return PAGE

    body = search.SearchIn(
        channels=["gone_channel", "web3_jobs"], keywords=["solidity"]
    )
    result = await search.search(body, get=fake, now=NOW)
    assert len(result.posts) == 1
    assert result.problems == ["@gone_channel is not a public channel we can read."]


def test_the_search_request_is_bounded_and_checked() -> None:
    ok: dict[str, Any] = {"channels": ["web3_jobs"], "keywords": ["web3"]}
    assert search.SearchIn.model_validate(ok).days == 14
    for bad in (
        {**ok, "channels": []},
        {**ok, "channels": ["../x"]},
        {**ok, "channels": [f"chan{i:03d}" for i in range(21)]},
        {**ok, "keywords": []},
        {**ok, "keywords": ["a"]},
        {**ok, "days": 0},
        {**ok, "days": 61},
        {**ok, "surprise": 1},
    ):
        with pytest.raises(ValueError):
            search.SearchIn.model_validate(bad)


async def test_a_guest_cannot_search_and_a_bad_request_is_a_plain_refusal() -> None:
    app: FastAPI = create_app(
        Settings(
            engine_token=TOKEN,
            database_url="postgresql://x:y@localhost:1/none",
            discovery_scheduler=False,
        )
    )
    async with http(app) as client:
        client_: AsyncClient = client
        guest_call = await client_.post(
            "/internal/telegram/search",
            headers={**auth(USER_A), guest.GUEST_HEADER: "1"},
            json={"channels": ["web3_jobs"], "keywords": ["web3"]},
        )
        assert guest_call.status_code == 403
        bad = await client_.post(
            "/internal/telegram/search",
            headers=auth(USER_A),
            json={"channels": ["../x"], "keywords": ["web3"]},
        )
        assert bad.status_code == 422 and "x" not in bad.text.replace("code", "")
