"""Error alerts to Sentry, switched on by SENTRY_DSN.

Only the error type and where it happened leave the server: exception messages, request
bodies, headers, cookies and local variables can carry CV text or personal details, so
they are removed before anything is sent.
"""

from typing import Any

import sentry_sdk

_on = False


def scrub(event: Any, _hint: Any = None) -> Any:
    for exc in (event.get("exception") or {}).get("values") or []:
        exc["value"] = ""
        for frame in (exc.get("stacktrace") or {}).get("frames") or []:
            frame.pop("vars", None)
    request = event.get("request")
    if isinstance(request, dict):
        event["request"] = {k: v for k, v in request.items() if k in ("method", "url")}
        if "url" in event["request"]:
            event["request"]["url"] = str(event["request"]["url"]).split("?")[0]
    event.pop("user", None)
    if isinstance(event.get("logentry"), dict):
        event["logentry"].pop("params", None)
    event.pop("breadcrumbs", None)
    return event


def init(dsn: str | None, environment: str) -> None:
    global _on
    if not dsn:
        return
    sentry_sdk.init(
        dsn=dsn,
        environment=environment,
        send_default_pii=False,
        include_local_variables=False,
        max_request_body_size="never",
        traces_sample_rate=0,
        before_send=scrub,
    )
    _on = True


def capture(error: BaseException) -> None:
    if _on:
        sentry_sdk.capture_exception(error)
