"""App factory. Nothing runs on import: no database, no migrations."""

import asyncio
import contextlib
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from engine import alerts
from engine.catalogue import public as catalogue_public
from engine.config import Settings, load_settings
from engine.cv.parse_service import ParseJobs, sweep_interrupted
from engine.db import Database
from engine.discovery import scheduler as discovery_scheduler
from engine.discovery.service import sweep_interrupted as sweep_discovery
from engine.errors import install_error_handlers
from engine.jobs.preparing import PrepareJobs
from engine.jobs.preparing import sweep_interrupted as sweep_preparations
from engine.jsonlog import configure_logging
from engine.middleware import RequestContextMiddleware
from engine.routes import health, internal
from engine.tracks.research import ResearchJobs
from engine.tracks.research import sweep_interrupted as sweep_research
from engine.whatsapp.cloud import CloudSender


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build the app. Fails fast, naming the variable, if configuration is wrong."""
    settings = settings or load_settings()
    configure_logging(settings.log_level)
    alerts.init(settings.sentry_dsn, settings.environment)

    database = Database(settings.database_url)
    parse_jobs = ParseJobs(database)
    prepare_jobs = PrepareJobs(database)
    research_jobs = ResearchJobs(database)

    whatsapp: CloudSender | None = None
    if settings.whatsapp_access_token and settings.whatsapp_phone_number_id:
        whatsapp = CloudSender(
            access_token=settings.whatsapp_access_token,
            phone_number_id=settings.whatsapp_phone_number_id,
            code_template=settings.whatsapp_code_template,
            alert_template=settings.whatsapp_alert_template,
            language=settings.whatsapp_language,
            api_version=settings.whatsapp_api_version,
        )

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        try:
            # A restart loses in-process parses; make their rows retryable.
            await sweep_interrupted(database)
        except Exception:
            logging.getLogger("engine").warning("parse sweep failed at startup")
        try:
            await sweep_preparations(database)
        except Exception:
            logging.getLogger("engine").warning("prepare sweep failed at startup")
        try:
            await sweep_research(database)
        except Exception:
            logging.getLogger("engine").warning("research sweep failed at startup")
        daily: asyncio.Task[None] | None = None
        if settings.discovery_scheduler:
            try:
                await sweep_discovery(database)
            except Exception:
                logging.getLogger("engine").warning("search sweep failed at startup")
            daily = asyncio.create_task(
                discovery_scheduler.loop(
                    database,
                    settings.serpapi_api_key,
                    settings.reliefweb_appname,
                    whatsapp,
                )
            )
        yield
        if daily is not None:
            daily.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await daily
        await parse_jobs.shutdown()
        await prepare_jobs.shutdown()
        await research_jobs.shutdown()
        await database.dispose()

    app = FastAPI(
        lifespan=lifespan,
        title="Jobmigo engine",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    app.state.settings = settings
    app.state.database = database
    app.state.parse_jobs = parse_jobs
    app.state.prepare_jobs = prepare_jobs
    app.state.research_jobs = research_jobs
    if whatsapp is not None:
        app.state.whatsapp_sender = whatsapp
    app.add_middleware(RequestContextMiddleware)
    install_error_handlers(app)
    app.include_router(health.router)
    app.include_router(internal.router)
    app.include_router(catalogue_public.router)
    return app
