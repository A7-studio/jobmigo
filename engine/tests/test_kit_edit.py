"""Editing or removing one statement, then checking the whole document again."""

import copy
import uuid
from typing import Any

import pytest

from engine.errors import ApiError
from engine.jobs.eval_evidence import Fact
from engine.jobs.kit_edit import apply_edit, recheck, take_out
from engine.jobs.kit_write import (
    AnswersOut,
    CvOut,
    LetterOut,
    verify_answers,
    verify_cv,
    verify_paragraphs,
)

E1 = Fact(
    "E1", "experience", uuid.uuid4(), "Lead at BeatBnk (2025-2026): cut bugs by 60%"
)
E2 = Fact(
    "E2", "experience", uuid.uuid4(), "Engineer at Alvin (2022-2024): 85% coverage"
)
A1 = Fact("A1", "achievement", uuid.uuid4(), "Won 3 awards", E1.id)
S1 = Fact("S1", "skill", uuid.uuid4(), "Flutter")
D1 = Fact("D1", "education", uuid.uuid4(), "BSc at Meru")
FACTS = [E1, E2, A1, S1, D1]


def cv_content() -> tuple[dict[str, Any], dict[str, Any]]:
    out = CvOut.model_validate(
        {
            "summary": {"text": "Flutter lead.", "sources": ["E1", "S1"]},
            "entries": [
                {
                    "fact": "E1",
                    "bullets": [
                        {"text": "Cut bugs by 60%.", "sources": ["E1"]},
                        {"text": "Won 3 awards.", "sources": ["A1"]},
                        {"text": "Led 12 people.", "sources": ["E1"]},
                    ],
                },
                {
                    "fact": "E2",
                    "bullets": [{"text": "85% coverage.", "sources": ["E2"]}],
                },
            ],
            "skills": ["S1"],
        }
    )
    return verify_cv(out, FACTS)


def letter_content() -> dict[str, Any]:
    out = LetterOut.model_validate(
        {
            "paragraphs": [
                {"text": "I lead Flutter.", "sources": ["E1"]},
                {"text": "I cut bugs by 60%.", "sources": ["E1"]},
            ]
        }
    )
    return verify_paragraphs(out, FACTS, "letter")[0]


def answers_content() -> dict[str, Any]:
    out = AnswersOut.model_validate(
        {"answers": [{"index": 1, "text": "Yes, Flutter.", "sources": ["S1"]}]}
    )
    return verify_answers(out, ["Flutter?"], FACTS)[0]


def test_editing_a_bullet_saves_the_text_marks_it_and_checks_it_again() -> None:
    content, check = cv_content()
    assert check["flags"][0]["path"] == "entries.1.bullets.3"  # "12" is unsupported
    changed = apply_edit(content, "entries.1.bullets.3", "edit", "Led the team.")
    fixed, summary = recheck(changed, FACTS, check["omitted"])
    bullet = fixed["entries"][0]["bullets"][2]
    assert (bullet["text"], bullet["flags"], bullet["edited"]) == (
        "Led the team.",
        [],
        True,
    )
    assert summary["flagged"] == 0
    assert summary["edited"] == ["entries.1.bullets.3"]


def test_an_edit_that_adds_an_untraceable_number_is_flagged_like_any_other() -> None:
    content, _ = cv_content()
    changed = apply_edit(content, "entries.1.bullets.1", "edit", "Cut bugs by 90%.")
    again, summary = recheck(changed, FACTS)
    bullet = again["entries"][0]["bullets"][0]
    assert bullet["flags"] == ["unsupported_number"]
    assert bullet["numbers"] == ["90%"]
    assert summary["flags"][0]["path"] == "entries.1.bullets.1"


def test_removing_a_bullet_renumbers_the_paths() -> None:
    content, check = cv_content()
    changed = apply_edit(content, "entries.1.bullets.1", "remove", None)
    again, summary = recheck(changed, FACTS, check["omitted"])
    assert [b["text"] for b in again["entries"][0]["bullets"]] == [
        "Won 3 awards.",
        "Led 12 people.",
    ]
    assert summary["flags"][0]["path"] == "entries.1.bullets.2"  # was bullets.3
    assert summary["blocks"] == 4


def test_removing_an_entry_and_a_paragraph() -> None:
    content, _ = cv_content()
    gone = apply_edit(content, "entries.2", "remove", None)
    assert [e["source"]["label"] for e in gone["entries"]] == ["E1", "D1"]
    letter = apply_edit(letter_content(), "paragraphs.1", "remove", None)
    assert [p["text"] for p in letter["paragraphs"]] == ["I cut bugs by 60%."]


def test_the_input_is_never_changed() -> None:
    content, _ = cv_content()
    before = copy.deepcopy(content)
    apply_edit(content, "entries.1.bullets.1", "edit", "Changed.")
    apply_edit(content, "entries.1", "remove", None)
    assert content == before


@pytest.mark.parametrize(
    ("builder", "path", "action", "text"),
    [
        (cv_content, "summary", "remove", None),
        (cv_content, "entries.1", "edit", "Renamed"),
        (cv_content, "entries.9", "remove", None),
        (cv_content, "entries.1.bullets.9", "remove", None),
        (cv_content, "entries.0", "remove", None),
        (cv_content, "entries.1.bullets", "remove", None),
        (cv_content, "entries.1.bullets.1", "edit", ""),
        (cv_content, "entries.1.bullets.1", "edit", "   "),
        (cv_content, "entries.1.bullets.1", "edit", None),
        (cv_content, "entries.1.bullets.1", "edit", "x" * 301),
        (cv_content, "paragraphs.1", "remove", None),  # wrong kind of document
        (cv_content, "summary.1", "edit", "x"),
        (cv_content, "", "edit", "x"),
        (cv_content, "../x", "edit", "x"),
        (cv_content, "entries.1.bullets.1 ", "edit", "x"),
        (cv_content, "x" * 80, "edit", "x"),
    ],
)
def test_a_bad_change_is_refused(
    builder: Any, path: str, action: str, text: str | None
) -> None:
    content = builder()
    content = content[0] if isinstance(content, tuple) else content
    with pytest.raises(ApiError) as caught:
        apply_edit(content, path, action, text)  # type: ignore[arg-type]
    assert (caught.value.status, caught.value.code) == (422, "invalid_edit")


def test_the_last_paragraph_and_any_answer_cannot_be_removed() -> None:
    one = apply_edit(letter_content(), "paragraphs.1", "remove", None)
    with pytest.raises(ApiError):
        apply_edit(one, "paragraphs.1", "remove", None)
    with pytest.raises(ApiError):
        apply_edit(answers_content(), "answers.1", "remove", None)
    changed = apply_edit(answers_content(), "answers.1", "edit", "Yes, daily.")
    assert changed["answers"][0]["text"] == "Yes, daily."
    assert changed["answers"][0]["question"] == "Flutter?"


def test_a_source_whose_fact_is_gone_flags_its_block() -> None:
    content, _ = cv_content()
    without_e2 = [f for f in FACTS if f is not E2]
    again, summary = recheck(content, without_e2)
    bullet = again["entries"][1]["bullets"][0]
    assert bullet["flags"] == ["no_source"]
    assert bullet["sources"] == []
    assert summary["flags"][-1]["path"] == "entries.2.bullets.1"


def test_sources_are_found_again_by_id_even_if_the_labels_moved() -> None:
    content, _ = cv_content()
    moved = [
        Fact("E1", E2.kind, E2.id, E2.text),
        Fact("E2", E1.kind, E1.id, E1.text),
        A1,
        S1,
        D1,
    ]
    again, _ = recheck(content, moved)
    # the entry follows its fact: the fact with E1's id is now labelled E2
    assert again["entries"][0]["source"]["label"] == "E2"
    # the first bullet cited the fact with E1's id, now labelled E2, and still passes
    assert again["entries"][0]["bullets"][0]["flags"] == []
    assert again["entries"][0]["bullets"][0]["sources"][0]["id"] == str(E1.id)


def test_a_block_edited_before_stays_marked_and_the_omitted_count_is_kept() -> None:
    content, _ = cv_content()
    once = apply_edit(content, "entries.1.bullets.1", "edit", "Cut bugs a lot.")
    first, summary = recheck(once, FACTS, 4)
    assert summary["omitted"] == 4
    twice = apply_edit(first, "entries.1.bullets.2", "edit", "Won awards.")
    second, summary2 = recheck(twice, FACTS, summary["omitted"])
    assert summary2["edited"] == ["entries.1.bullets.1", "entries.1.bullets.2"]
    assert second["entries"][0]["bullets"][0]["edited"] is True


def test_answers_keep_their_question_and_index() -> None:
    changed = apply_edit(answers_content(), "answers.1", "edit", "Yes, daily.")
    again, summary = recheck(changed, FACTS)
    assert (again["answers"][0]["index"], again["answers"][0]["question"]) == (
        1,
        "Flutter?",
    )
    assert summary["edited"] == ["answers.1"]


@pytest.mark.parametrize(
    "content", [{"docType": "cv"}, {"docType": "letter"}, {"docType": "answers"}, {}]
)
def test_stored_content_with_missing_parts_is_refused_or_checked_not_a_crash(
    content: dict[str, Any],
) -> None:
    for path in (
        "summary",
        "entries.1",
        "entries.1.bullets.1",
        "paragraphs.1",
        "answers.1",
    ):
        with pytest.raises(ApiError) as caught:
            apply_edit(content, path, "edit", "x")
        assert caught.value.code == "invalid_edit"
    checked, summary = recheck(content, FACTS)
    assert checked == content
    assert summary["blocks"] == 0


@pytest.mark.parametrize(
    "path",
    [
        "entries.1.bullets.1\n",
        "summary\n",
        "entries." + chr(0x661) + ".bullets.1",  # an Arabic-Indic digit
        "paragraphs." + chr(0xFF11),  # a full-width digit
        " summary",
    ],
)
def test_a_path_must_be_exactly_a_path_in_ascii(path: str) -> None:
    content, _ = cv_content()
    with pytest.raises(ApiError) as caught:
        apply_edit(content, path, "edit", "x")
    assert caught.value.code == "invalid_edit"


def test_a_skill_whose_fact_is_gone_is_dropped_and_counted_by_the_recheck() -> None:
    content, _ = cv_content()
    assert [s["label"] for s in content["skills"]] == ["S1"]
    without_skill = [f for f in FACTS if f is not S1]
    again, summary = recheck(content, without_skill, 1)
    assert again["skills"] == []
    assert summary["omitted"] == 2  # the earlier one and this skill


def test_a_skill_can_be_removed_but_not_edited() -> None:
    content, _ = cv_content()
    gone = apply_edit(content, "skills.1", "remove", None)
    assert gone["skills"] == []
    with pytest.raises(ApiError):
        apply_edit(content, "skills.1", "edit", "Dart")
    with pytest.raises(ApiError):
        apply_edit(content, "skills.2", "remove", None)
    with pytest.raises(ApiError):
        apply_edit(gone, "skills.1", "remove", None)
    again, _ = recheck(gone, FACTS)
    assert again["skills"] == []


def test_a_fact_corrected_since_is_reflected_in_the_heading_and_the_skill_name() -> (
    None
):
    content, _ = cv_content()
    corrected = [
        Fact(
            "E1",
            "experience",
            E1.id,
            "Lead at BeatBnk Africa (2025-2026): cut bugs by 60%",
            None,
        ),
        E2,
        A1,
        Fact("S1", "skill", S1.id, "Dart", None),
        D1,
    ]
    again, summary = recheck(content, corrected)
    assert again["entries"][0]["heading"] == "Lead at BeatBnk Africa (2025 \u2013 2026)"
    assert again["entries"][1]["heading"] == "Engineer at Alvin (2022 \u2013 2024)"
    assert [s["name"] for s in again["skills"]] == ["Dart"]
    assert summary["flagged"] == 1  # still only the "12 people" statement


def test_a_gone_fact_keeps_the_heading_and_flags_the_bullets() -> None:
    content, _ = cv_content()
    again, summary = recheck(content, [f for f in FACTS if f is not E2])
    assert again["entries"][1]["heading"] == "Engineer at Alvin (2022 \u2013 2024)"
    assert again["entries"][1]["bullets"][0]["flags"] == ["no_source"]
    assert summary["flagged"] >= 2


def test_unbacked_claims_are_taken_out_and_named_and_nothing_is_added() -> None:
    content, check = cv_content()
    content["summary"] = {**content["summary"], "text": "Flutter lead. Led 40 teams."}
    content, check = recheck(content, FACTS)
    assert check["flagged"] == 2
    cleaned, summary = take_out(content, check, FACTS)
    assert summary["flagged"] == 0
    assert cleaned["summary"]["text"] == "Flutter lead."
    assert [b["text"] for b in cleaned["entries"][0]["bullets"]] == [
        "Cut bugs by 60%.",
        "Won 3 awards.",
    ]
    assert summary["takenOut"] == [
        {"text": "Led 40 teams.", "entryId": None},
        {"text": "Led 12 people.", "entryId": str(E1.id)},
    ]


def test_an_empty_job_stays_flagged_and_an_empty_summary_is_made_from_facts() -> None:
    content, _ = cv_content()
    content["summary"]["text"] = "Led 40 teams."
    content["entries"][1]["bullets"][0]["text"] = "Led 77 people."
    content["entries"][0]["bullets"].pop()
    content, check = recheck(content, FACTS)
    cleaned, summary = take_out(content, check, FACTS)
    assert cleaned["summary"]["text"] == "Previously Lead at BeatBnk. Skills: Flutter."
    assert len(cleaned["entries"][1]["bullets"]) == 1
    assert summary["flagged"] == 1
    assert summary["takenOut"] == [{"text": "Led 40 teams.", "entryId": None}]


def test_a_letter_loses_only_the_sentence_and_answers_are_left_alone() -> None:
    letter = letter_content()
    letter["paragraphs"][1]["text"] = "I cut bugs by 60%. I led 12 people."
    letter, check = recheck(letter, FACTS)
    cleaned, summary = take_out(letter, check, FACTS)
    assert cleaned["paragraphs"][1]["text"] == "I cut bugs by 60%."
    assert summary["flagged"] == 0 and len(summary["takenOut"]) == 1
    answers = answers_content()
    assert take_out(answers, {"flagged": 1}, FACTS)[0] == answers


ROLE = Fact(
    "E1",
    "experience",
    uuid.uuid4(),
    "Senior Accountant at Savanna Foods Ltd (2021-01-present): Run monthly payroll "
    "for 40 staff in QuickBooks; File VAT and PAYE returns on iTax every month; "
    "Closed the 2023 audit with no findings",
)
CPA = Fact("A1", "achievement", uuid.uuid4(), "CPA (K), 2019")
DEGREE = Fact(
    "D1", "education", uuid.uuid4(), "Bachelor of Commerce at Example University"
)
BOOKS = Fact("S1", "skill", uuid.uuid4(), "QuickBooks")
EXCEL = Fact("S2", "skill", uuid.uuid4(), "Excel")
ACCOUNTANT = [ROLE, CPA, BOOKS, EXCEL, DEGREE]
MADE_UP = (
    "Revenue Accountant with month\u2011end reporting, audit support and process "
    "compliance experience using QuickBooks and Excel."
)
TRUE = (
    "Holds CPA (K) qualification and a Bachelor of Commerce, and closed the 2023 "
    "audit with no findings."
)


def summarised(text: str) -> tuple[dict[str, Any], dict[str, Any]]:
    out = CvOut.model_validate(
        {
            "summary": {"text": text, "sources": ["E1", "A1", "D1"]},
            "entries": [{"fact": "E1", "bullets": []}],
            "skills": ["S1", "S2"],
        }
    )
    content, check = verify_cv(out, ACCOUNTANT)
    return take_out(content, check, ACCOUNTANT)


def test_a_summary_sentence_the_facts_do_not_put_into_words_is_taken_out() -> None:
    content, check = summarised(f"{MADE_UP} {TRUE}")
    assert content["summary"]["text"] == TRUE
    assert check["takenOut"] == [{"text": MADE_UP, "entryId": None}]
    assert check["flagged"] == 0


def test_a_summary_with_nothing_left_is_written_from_the_facts() -> None:
    content, check = summarised(MADE_UP)
    assert content["summary"]["text"] == (
        "Senior Accountant at Savanna Foods Ltd. Skills: QuickBooks, Excel."
    )
    assert content["summary"]["flags"] == [] and check["flagged"] == 0


@pytest.mark.parametrize(
    "text",
    [
        "Senior Accountant who runs monthly payroll and files VAT returns in Excel.",
        "Senior Accountant experienced in QuickBooks.",
        TRUE,
    ],
)
def test_an_honest_summary_in_other_word_forms_is_left_alone(text: str) -> None:
    content, check = summarised(text)
    assert content["summary"]["text"] == text and "takenOut" not in check


def test_a_summary_the_person_wrote_is_not_held_to_the_word_check() -> None:
    content, _ = summarised(TRUE)
    changed = apply_edit(content, "summary", "edit", "A calm and careful accountant.")
    again, check = recheck(changed, ACCOUNTANT)
    assert again["summary"]["text"] == "A calm and careful accountant."
    assert check["flagged"] == 0
