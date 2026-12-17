"""SQLAlchemy engine and session management supporting PostgreSQL (production/Docker) and SQLite (local dev/tests)."""
from __future__ import annotations

from collections.abc import Generator
from contextlib import contextmanager

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from ..core.config import database_url


class Base(DeclarativeBase):
    pass


_engine_cache: dict[str, Engine] = {}
_sessionmaker_cache: dict[str, sessionmaker[Session]] = {}


def get_engine(url_override: str | None = None) -> Engine:
    url = url_override or database_url()
    eng = _engine_cache.get(url)
    if eng is not None:
        return eng

    connect_args: dict[str, object] = {}
    if url.startswith("sqlite"):
        connect_args["check_same_thread"] = False

    eng = create_engine(url, future=True, pool_pre_ping=True, connect_args=connect_args)

    if url.startswith("sqlite"):
        @event.listens_for(eng, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    _engine_cache[url] = eng
    _sessionmaker_cache[url] = sessionmaker(bind=eng, autoflush=False, autocommit=False, expire_on_commit=False)
    return eng


def get_session_factory(url_override: str | None = None) -> sessionmaker[Session]:
    url = url_override or database_url()
    if url not in _sessionmaker_cache:
        get_engine(url)
    return _sessionmaker_cache[url]


def init_db(url_override: str | None = None) -> None:
    """Ensure all 14 tables exist (used on local SQLite startup and tests; Alembic handles PostgreSQL migrations)."""
    from . import entities  # noqa: F401

    eng = get_engine(url_override)
    Base.metadata.create_all(bind=eng)


def reset_engine_cache() -> None:
    for eng in _engine_cache.values():
        eng.dispose()
    _engine_cache.clear()
    _sessionmaker_cache.clear()


def get_db() -> Generator[Session, None, None]:
    init_db()
    factory = get_session_factory()
    db = factory()
    try:
        yield db
    finally:
        db.close()


@contextmanager
def db_session(url_override: str | None = None) -> Generator[Session, None, None]:
    init_db(url_override)
    factory = get_session_factory(url_override)
    db = factory()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
