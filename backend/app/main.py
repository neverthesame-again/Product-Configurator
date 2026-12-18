"""FastAPI app for the Illustrations & Agentic AI Life Insurance Underwriting platform (demo / mock data only)."""
from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .api.routes import router as illustrations_router
from .config import cors_origins
from .services.rules_engine import RulesError
from .underwriting.api.routes import router as underwriting_v1_router
from .underwriting.core.correlation import set_correlation_id
from .underwriting.models.database import init_db


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    init_db()
    yield


app = FastAPI(
    title="AI-Powered Insurance Product Configurator & Agentic Underwriting API (DEMO)",
    version="1.0.0",
    description="Illustrations & LangGraph Multi-Agent Life Insurance Underwriting API. Synthetic DEMO data only.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Correlation-ID"],
)


@app.middleware("http")
async def correlation_id_middleware(request: Request, call_next) -> Response:
    cid = set_correlation_id(request.headers.get("X-Correlation-ID"))
    response: Response = await call_next(request)
    response.headers["X-Correlation-ID"] = cid
    return response


@app.exception_handler(RulesError)
async def rules_error_handler(_: Request, exc: RulesError) -> JSONResponse:
    return JSONResponse(status_code=exc.status, content={"detail": exc.to_detail()})


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "environment": "DEMO"}


app.include_router(illustrations_router, prefix="/api")
app.include_router(underwriting_v1_router, prefix="/api/v1")
