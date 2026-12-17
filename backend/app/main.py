"""FastAPI app for the Illustrations module (demo / mock data only)."""
from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .api.routes import router
from .config import cors_origins
from .services.rules_engine import RulesError

app = FastAPI(title="Illustrations API (demo)", version="0.1.0",
              description="Agentic underwriting illustration workflow. Illustrative quotation on mock data.")

app.add_middleware(
    CORSMiddleware, allow_origins=cors_origins(), allow_methods=["*"], allow_headers=["*"],
)


@app.exception_handler(RulesError)
async def rules_error_handler(_: Request, exc: RulesError) -> JSONResponse:
    return JSONResponse(status_code=exc.status, content={"detail": exc.to_detail()})


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


app.include_router(router, prefix="/api")
