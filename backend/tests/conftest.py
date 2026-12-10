"""Shared pytest fixtures using an isolated async SQLite test database."""

from collections.abc import AsyncIterator
import os

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

os.environ.setdefault("JWT_SECRET", "test-secret-key-at-least-32-characters-long")
os.environ.setdefault("ENVIRONMENT", "test")

from app.core.security import hash_password, normalize_phone
from app.db.base import Base, UserRole
from app.db.session import get_db
from app.main import app
from app.models.user import User


@pytest.fixture
async def db_session(tmp_path) -> AsyncIterator[AsyncSession]:
    """Create a fresh SQLite database per test function (or use TEST_DATABASE_URL if set)."""
    custom_url = os.getenv("TEST_DATABASE_URL")
    if custom_url:
        test_engine = create_async_engine(custom_url, echo=False, poolclass=NullPool)
        async with test_engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
            await conn.run_sync(Base.metadata.create_all)
    else:
        db_file = tmp_path / "test_backhaulx.db"
        test_engine = create_async_engine(
            f"sqlite+aiosqlite:///{db_file}",
            echo=False,
            poolclass=NullPool,
        )
        async with test_engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(
        bind=test_engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )
    async with session_factory() as session:
        yield session

    await test_engine.dispose()


@pytest.fixture
async def client(db_session: AsyncSession) -> AsyncIterator[AsyncClient]:
    """Provide an HTTPX AsyncClient wired to the FastAPI app and test DB."""

    async def _override_get_db() -> AsyncIterator[AsyncSession]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac
    app.dependency_overrides.clear()


@pytest.fixture
async def admin_user(db_session: AsyncSession) -> User:
    """Create an ADMIN user directly in the test DB."""
    admin = User(
        name="Ops Admin",
        phone="+91 90000 00001",
        phone_normalized=normalize_phone("+91 90000 00001"),
        email="admin@backhaulx.in",
        password_hash=hash_password("AdminPass@2026"),
        role=UserRole.ADMIN,
    )
    db_session.add(admin)
    await db_session.commit()
    await db_session.refresh(admin)
    return admin
