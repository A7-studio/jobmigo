from engine.jobs.cv_style import LONG_BULLET, check_cv

SKILLS = ["TypeScript", "React", "Node.js", "PostgreSQL", "Flutter"]


def cv(summary: str, *entries: list[str]) -> dict[str, object]:
    return {
        "summary": {"text": summary},
        "entries": [
            {"heading": f"Job {i}", "bullets": [{"text": t} for t in bullets]}
            for i, bullets in enumerate(entries, start=1)
        ],
    }


def test_a_clean_cv_has_no_findings() -> None:
    out = check_cv(
        cv(
            "Full-stack engineer with TypeScript, React and Node.js. Built payments.",
            ["Built a React dashboard in TypeScript so support can refund faster."],
        ),
        SKILLS,
        "We need TypeScript and React experience.",
    )
    assert out["longBullets"] == []
    assert out["repeatedTerms"] == []
    assert out["corporateWords"] == []
    assert out["summaryNamesStack"] is True


def test_a_bullet_over_two_lines_is_found_by_its_path() -> None:
    long = "Built " + "x" * LONG_BULLET
    out = check_cv(cv("S.", ["Short."], ["ok", long]), SKILLS, "")
    assert out["longBullets"] == ["entries.2.bullets.2"]


def test_a_tool_named_twice_in_one_job_is_found_but_not_across_jobs() -> None:
    out = check_cv(
        cv(
            "S.",
            ["Built APIs in Node.js.", "Fixed a Node.js timeout."],
            ["Built a Node.js service."],
        ),
        SKILLS,
        "",
    )
    assert out["repeatedTerms"] == [{"entry": "Job 1", "term": "Node.js"}]


def test_corporate_verbs_are_found_whole_words_only() -> None:
    out = check_cv(
        cv("S.", ["Leveraged React to cut load time.", "Built a leveragedx tool."]),
        SKILLS,
        "",
    )
    assert out["corporateWords"] == [
        {"path": "entries.1.bullets.1", "word": "leveraged"}
    ]


def test_a_summary_must_name_the_postings_stack_in_its_first_sentence() -> None:
    posting = "You know TypeScript and PostgreSQL."
    story = check_cv(
        cv("A senior engineer who loves payments. Uses TypeScript daily."),
        SKILLS,
        posting,
    )
    assert story["coreStack"] == ["TypeScript", "PostgreSQL"]
    assert story["summaryNamesStack"] is False
    plain = check_cv(cv("Engineer with TypeScript and SQL."), SKILLS, posting)
    assert plain["summaryNamesStack"] is True


def test_no_stack_in_common_is_not_a_failure() -> None:
    out = check_cv(cv("Engineer."), SKILLS, "We hire accountants.")
    assert out["coreStack"] == []
    assert out["summaryNamesStack"] is None
