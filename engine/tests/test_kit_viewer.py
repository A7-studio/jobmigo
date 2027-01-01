"""The CV page a person looks at: a preview with line positions, and added lines."""

import base64
import json
import uuid
from typing import Any

from fastapi import FastAPI

from engine.jobs import kit_export
from tests.profile_seed import seed_profile
from tests.test_cv_routes import USER_A, USER_B, auth, http
from tests.test_jobs_routes import add
from tests.test_kit_routes import add_track, app, run  # noqa: F401  (app is a fixture)

TAKEN = "Used Kafka to send 300 events a second."
WHO = {"name": "Sam Gichu", "contact": "sam@example.com"}


def block(text: str, sources: list[dict[str, str]]) -> dict[str, Any]:
    return {"text": text, "sources": sources, "flags": [], "numbers": []}


def cv(bullets: int) -> dict[str, Any]:
    return {
        "docType": "cv",
        "summary": block("I build mobile apps. I like payments.", []),
        "entries": [
            {
                "heading": f"Engineer at Co{n} (20{10 + n} - 20{11 + n})",
                "kind": "experience",
                "source": {"id": "x", "kind": "experience", "label": "E1"},
                "bullets": [
                    block(f"Built service {n}.{m} for the payments team. " * 3, [])
                    for m in range(bullets)
                ],
            }
            for n in range(6)
        ],
        "skills": [],
    }


def test_every_statement_has_a_place_on_the_page_and_the_pdf_is_the_same() -> None:
    content = cv(6)
    doc = kit_export.build_doc(content, "Sam", "s@x.com", "CV", "Engineer")
    boxes: list[kit_export.Box] = []
    with_boxes = kit_export.render_pdf(doc, boxes)
    assert len(with_boxes) == len(kit_export.render_pdf(doc))
    paths = [b.path for b in boxes]
    assert "summary" in paths and len(paths) == 1 + 36
    assert max(b.page for b in boxes) > 1
    assert all(0 <= b.x < 1 and 0 <= b.y < 1 and 0 < b.h < 1 for b in boxes)
    # The newest job prints first, and still names its own place in the content.
    first = next(b for b in boxes if b.path.startswith("entries"))
    assert first.path == "entries.6.bullets.1" and first.page == 1


async def save_cv(
    url: str, job: str, track: str, profile: uuid.UUID, experience: uuid.UUID
) -> str:
    content = {
        "docType": "cv",
        "summary": block("Mobile engineer with 99 awards.", []),
        "entries": [
            {
                "heading": "Engineer at Acme",
                "kind": "experience",
                "source": {"id": str(experience), "kind": "experience", "label": "E1"},
                "bullets": [],
            }
        ],
        "skills": [],
    }
    row = uuid.uuid4()
    await run(
        url,
        "insert into engine.kit_version (id, user_id, job_id, track_id, profile_id,"
        " profile_version, doc_type, version, cache_key, content, fact_check)"
        " select $1, $2, $3, $4, $5, version, 'cv', 1, 'k', $6::jsonb, $7::jsonb"
        " from engine.profile where id = $5",
        row,
        USER_A,
        uuid.UUID(job),
        uuid.UUID(track),
        profile,
        json.dumps(content),
        json.dumps(
            {
                "blocks": 1,
                "flagged": 1,
                "flags": [],
                "omitted": 0,
                "takenOut": [
                    {"text": TAKEN, "entryId": str(experience)},
                    {"text": "Other.", "entryId": None},
                ],
            }
        ),
    )
    return str(row)


async def test_a_flagged_kit_can_be_seen_and_a_line_added_to_it(
    app: FastAPI,  # noqa: F811
    db_url: str,
) -> None:
    seeded = await seed_profile(db_url, USER_A)
    experience = seeded.experience_ids[0]
    await run(
        db_url,
        "update engine.experience set status = 'confirmed' where id = $1",
        experience,
    )
    async with http(app) as client:
        job = await add(client)
        track = await add_track(db_url, USER_A)
        kit = await save_cv(db_url, job["id"], track, seeded.profile_id, experience)
        base = f"/internal/jobs/{job['id']}/kits/{kit}"

        seen = await client.post(f"{base}/preview", headers=auth(USER_A), json=WHO)
        assert seen.status_code == 200, seen.text
        assert base64.b64decode(seen.json()["data"]).startswith(b"%PDF")
        assert [x["path"] for x in seen.json()["lines"]] == ["summary"]
        other = await client.post(f"{base}/preview", headers=auth(USER_B), json=WHO)
        assert other.status_code == 404
        assert (await client.post(f"{base}/preview", json=WHO)).status_code == 401

        for bad in ("entries.2", "summary", "entries.1.bullets.1"):
            r = await client.patch(
                base,
                headers=auth(USER_A),
                json={"path": bad, "action": "add", "text": "Used Kafka."},
            )
            assert r.status_code == 422, bad

        r = await client.patch(
            base,
            headers=auth(USER_A),
            json={
                "path": "entries.1",
                "action": "add",
                "text": TAKEN,
            },
        )
        assert r.status_code == 200, r.text
        body = r.json()
        line = body["content"]["entries"][0]["bullets"][0]
        # Their own line is its own fact, so its number is supported.
        assert line["flags"] == [] and line["edited"] is True
        assert line["sources"][0]["kind"] == "achievement"
        assert body["stale"] is False and body["version"] == 2
        # Put back, it is no longer listed as taken out; the other still is.
        assert [t["text"] for t in body["factCheck"]["takenOut"]] == ["Other."]

        profile = await client.get("/internal/profile", headers=auth(USER_A))
        assert "Used Kafka to send 300 events a second." in profile.text
        listed = await client.get(
            f"/internal/jobs/{job['id']}/kits", headers=auth(USER_A)
        )
        assert listed.json()[0]["stale"] is False
