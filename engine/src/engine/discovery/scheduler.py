"""The daily run: a loop that starts each person's search once their hour has come.

A person's search runs once a day, at or after their chosen hour in their own time zone.
If the engine was off at that hour it runs when the engine starts. A failure is logged
and the loop goes on.
"""

import asyncio
import logging
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from engine import alerts
from engine.catalogue import jobs as catalogue_jobs
from engine.db import Database
from engine.discovery import found, service, sources
from engine.discovery.models import DEFAULTS
from engine.models import DiscoveryRun, DiscoverySetting, Track
from engine.whatsapp.digest import AlertSender, send_digest

log = logging.getLogger("engine")

TICK_SECONDS = 600
FIRST_TICK_SECONDS = 30
# A finished manual search this recent stands in for the day's scheduled one.
MANUAL_COUNTS_FOR = timedelta(hours=6)


def is_due(
    now: datetime, zone: str, run_hour: int, last_started: datetime | None
) -> bool:
    """Whether the hour has come today and no scheduled run has started today."""
    local = now.astimezone(ZoneInfo(zone))
    if local.hour < run_hour:
        return False
    return (
        last_started is None
        or last_started.astimezone(ZoneInfo(zone)).date() < local.date()
    )


async def tick(
    database: Database,
    now: datetime | None = None,
    serpapi_key: str | None = None,
    reliefweb_appname: str | None = None,
    alert_sender: AlertSender | None = None,
) -> int:
    """Start the search of everyone who is due. Returns how many were started."""
    now = now or datetime.now(UTC)
    # Before the searches, so a board found today is read today. Its own try: a failure
    # here must not stop anyone's search.
    try:
        await found.find(database, serpapi_key, sources.http_get, now)
    except Exception as error:
        # The type only: a request error can carry the address, which holds the key.
        log.warning("finding company boards failed: %s", type(error).__name__)
    # Everyone who has said what they look for, with or without saved settings: a person
    # who never opened the settings still gets the defaults the screen promises.
    people = select(Track.user_id).distinct().subquery()
    async with AsyncSession(database.engine) as session:
        rows = (
            await session.execute(
                select(
                    people.c.user_id,
                    func.coalesce(DiscoverySetting.timezone, DEFAULTS.timezone),
                    func.coalesce(DiscoverySetting.run_hour, DEFAULTS.run_hour),
                    # Any scheduled run today counts, failed or not: a run that keeps
                    # failing must not start again every ten minutes and spend searches.
                    # A search the person started and that finished in the last few
                    # hours is today's search too: the one after setup, or Run now.
                    select(func.max(DiscoveryRun.started_at))
                    .where(
                        DiscoveryRun.user_id == people.c.user_id,
                        or_(
                            DiscoveryRun.trigger == "schedule",
                            and_(
                                DiscoveryRun.trigger == "manual",
                                DiscoveryRun.status == "done",
                                DiscoveryRun.started_at >= now - MANUAL_COUNTS_FOR,
                            ),
                        ),
                    )
                    .scalar_subquery(),
                )
                .select_from(
                    people.outerjoin(
                        DiscoverySetting, DiscoverySetting.user_id == people.c.user_id
                    )
                )
                .where(func.coalesce(DiscoverySetting.enabled, True).is_(True))
            )
        ).all()
    started = 0
    for user_id, zone, hour, last in rows:
        try:
            if not is_due(now, zone, hour, last):
                continue
            await service.run_discovery(
                user_id=user_id,
                trigger="schedule",
                database=database,
                serpapi_key=serpapi_key,
                reliefweb_appname=reliefweb_appname,
            )
            started += 1
            if alert_sender is not None:
                # Its own try: a failed alert must not look like a failed search.
                try:
                    await send_digest(database, alert_sender, user_id, now)
                except Exception:
                    log.warning("whatsapp alert step failed for one person")
        except Exception:
            log.warning("scheduled discovery failed for one person")
    return started


async def refresh_catalogue(database: Database, now: datetime | None = None) -> None:
    """Read the shared job catalogue once a day. A failure is logged, never raised."""
    try:
        if await catalogue_jobs.is_due(database, now or datetime.now(UTC)):
            summary = await catalogue_jobs.refresh(database)
            log.info("job catalogue refreshed: %s", summary)
    except Exception as error:
        log.warning("job catalogue refresh failed: %s", type(error).__name__)


async def loop(
    database: Database,
    serpapi_key: str | None = None,
    reliefweb_appname: str | None = None,
    alert_sender: AlertSender | None = None,
) -> None:
    await asyncio.sleep(FIRST_TICK_SECONDS)
    while True:
        try:
            await tick(
                database,
                serpapi_key=serpapi_key,
                reliefweb_appname=reliefweb_appname,
                alert_sender=alert_sender,
            )
        except Exception as error:
            log.warning("discovery tick failed")
            alerts.capture(error)
        # After the searches, so a slow board never delays anyone's.
        await refresh_catalogue(database)
        await asyncio.sleep(TICK_SECONDS)
