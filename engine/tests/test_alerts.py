"""What leaves the server when an error is reported."""

from engine import alerts


def test_scrub_keeps_the_type_and_place_and_drops_everything_personal() -> None:
    event = {
        "exception": {
            "values": [
                {
                    "type": "ValueError",
                    "value": "bad CV for ada@example.com",
                    "stacktrace": {
                        "frames": [{"filename": "x.py", "vars": {"cv": "..."}}]
                    },
                }
            ]
        },
        "request": {
            "method": "POST",
            "url": "http://engine/internal/cv?email=ada@example.com",
            "data": {"text": "secret"},
            "headers": {"authorization": "Bearer x"},
            "cookies": "c",
        },
        "user": {"id": "u"},
        "breadcrumbs": {"values": [{"message": "m"}]},
    }
    out = alerts.scrub(event)
    exc = out["exception"]["values"][0]
    assert exc["type"] == "ValueError" and exc["value"] == ""
    assert "vars" not in exc["stacktrace"]["frames"][0]
    assert out["request"] == {"method": "POST", "url": "http://engine/internal/cv"}
    assert "user" not in out and "breadcrumbs" not in out


def test_without_a_dsn_nothing_is_switched_on() -> None:
    alerts.init(None, "test")
    alerts.capture(RuntimeError("x"))  # a no-op, never raises
