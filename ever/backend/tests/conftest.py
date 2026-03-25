"""백엔드 테스트 공용 fixture를 제공한다."""

# ruff: noqa: E402

from __future__ import annotations

import asyncio
import os
import struct
import sys
import uuid
from collections.abc import AsyncIterator, Iterator
from contextlib import AbstractAsyncContextManager
from datetime import timedelta
from pathlib import Path
from typing import Any

BACKEND_ROOT = Path(__file__).resolve().parent.parent

if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import pytest
from fastapi.testclient import TestClient
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import event, inspect
from sqlalchemy.ext.asyncio import (
    AsyncConnection,
    AsyncEngine,
    AsyncSession,
    create_async_engine,
)
from sqlalchemy.pool import StaticPool

import app.services.pipeline as pipeline_service
from app.core.config import (
    AVATAR_ASSETS_DIR,
    AVATAR_SOURCE_DIR,
    BODY_PRESET_ASSETS_DIR,
    GARMENTS_ASSETS_DIR,
    GLB_DIR,
    RIGGED_DIR,
    THUMBNAIL_ASSETS_DIR,
    UPLOAD_DIR,
    settings,
)
from app.core.security import create_access_token
from app.database import Base, get_db
from app.main import app
from app.models import *  # noqa: F401, F403 - ORM 모델 등록
from app.models.garment import Garment
from app.schemas.garment import PipelineStage
from app.models.brand import Brand
from app.models.enums import UserRole
from app.models.user import User
from app.services.auth import create_managed_user, register_user, seed_admin_user
from app.services.garment import seed_sample_garment


class _공유_세션_컨텍스트(AbstractAsyncContextManager[AsyncSession]):
    """별도 세션 팩토리 호출을 현재 테스트 세션으로 연결한다."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def __aenter__(self) -> AsyncSession:
        return self._session

    async def __aexit__(self, exc_type: Any, exc: Any, tb: Any) -> bool:
        return False


async def _skip_pipeline_trigger(_: uuid.UUID) -> bool:
    """테스트 중 이미지 업로드 후 자동 파이프라인 트리거를 비활성화한다."""
    return False


def _create_test_engine() -> AsyncEngine:
    """환경 변수 기반 PostgreSQL 또는 SQLite 폴백 엔진을 생성한다."""
    test_database_url = os.getenv("TEST_DATABASE_URL")
    if test_database_url:
        return create_async_engine(test_database_url, echo=False, future=True)

    return create_async_engine(
        "sqlite+aiosqlite:///:memory:",
        echo=False,
        future=True,
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )


def _build_access_token(user: User) -> str:
    """테스트 사용자의 액세스 토큰을 생성한다."""
    return create_access_token(
        data={"sub": str(user.id), "role": user.role},
        expires_delta=timedelta(minutes=settings.access_token_expire_minutes),
    )


def _make_glb_bytes(size: int = 128) -> bytes:
    """유효한 GLB 헤더를 가진 테스트용 바이너리를 생성한다."""
    header = b"glTF" + struct.pack("<I", 2) + struct.pack("<I", size)
    return header + (b"\x00" * max(0, size - len(header)))


@pytest.fixture(scope="session")
def event_loop() -> Iterator[asyncio.AbstractEventLoop]:
    """세션 범위 asyncio 이벤트 루프를 제공한다."""
    loop = asyncio.new_event_loop()
    yield loop
    loop.close()


@pytest_asyncio.fixture(scope="session")
async def test_engine() -> AsyncIterator[AsyncEngine]:
    """테스트용 비동기 엔진을 준비한다."""
    engine = _create_test_engine()

    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)

    yield engine

    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)

    await engine.dispose()


@pytest_asyncio.fixture
async def db_connection(test_engine: AsyncEngine) -> AsyncIterator[AsyncConnection]:
    """각 테스트 전용 DB 연결과 외부 트랜잭션을 제공한다."""
    connection = await test_engine.connect()
    transaction = await connection.begin()

    try:
        yield connection
    finally:
        if transaction.is_active:
            await transaction.rollback()

        cleanup_transaction = await connection.begin()
        try:
            existing_tables = set(
                await connection.run_sync(
                    lambda sync_connection: inspect(sync_connection).get_table_names()
                )
            )
            for table in reversed(Base.metadata.sorted_tables):
                if table.name not in existing_tables:
                    continue
                await connection.execute(table.delete())
            await cleanup_transaction.commit()
        except Exception:
            if cleanup_transaction.is_active:
                await cleanup_transaction.rollback()
            raise

        await connection.close()


@pytest_asyncio.fixture
async def async_session(
    db_connection: AsyncConnection,
) -> AsyncIterator[AsyncSession]:
    """각 테스트 후 롤백되는 비동기 세션을 제공한다."""
    session = AsyncSession(bind=db_connection, expire_on_commit=False)
    await session.begin_nested()

    @event.listens_for(session.sync_session, "after_transaction_end")
    def _restart_savepoint(sync_session, transaction) -> None:  # type: ignore[no-untyped-def]
        parent = getattr(transaction, "_parent", None)
        if transaction.nested and parent is not None and not parent.nested:
            sync_session.begin_nested()

    try:
        yield session
    finally:
        event.remove(
            session.sync_session,
            "after_transaction_end",
            _restart_savepoint,
        )
        await session.close()


@pytest_asyncio.fixture(autouse=True)
async def _테스트_앱_오버라이드(
    async_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
    request: pytest.FixtureRequest,
) -> AsyncIterator[None]:
    """앱 의존성과 파이프라인 세션 팩토리를 테스트 세션으로 고정한다."""

    async def override_get_db() -> AsyncIterator[AsyncSession]:
        yield async_session

    def _shared_session_factory() -> _공유_세션_컨텍스트:
        return _공유_세션_컨텍스트(async_session)

    app.dependency_overrides[get_db] = override_get_db
    app.state.skip_startup_bootstrap = True
    monkeypatch.setattr(
        pipeline_service.database,
        "async_session_factory",
        _shared_session_factory,
    )
    if "/tests/integration/" in str(request.fspath):
        monkeypatch.setattr(
            pipeline_service,
            "maybe_trigger_pipeline",
            _skip_pipeline_trigger,
        )

    yield

    pipeline_service.stop_background_scanner()
    background_tasks = list(pipeline_service._background_tasks)
    for task in background_tasks:
        task.cancel()
    if background_tasks:
        await asyncio.gather(*background_tasks, return_exceptions=True)
    pipeline_service._background_tasks.clear()
    pipeline_service._garment_locks.clear()
    app.dependency_overrides.clear()


@pytest.fixture(autouse=True)
def cleanup_files() -> Iterator[None]:
    """테스트 중 생성된 파일을 정리한다."""
    import shutil

    tracked_directories = (
        UPLOAD_DIR,
        GLB_DIR,
        RIGGED_DIR,
        BODY_PRESET_ASSETS_DIR,
        THUMBNAIL_ASSETS_DIR,
        GARMENTS_ASSETS_DIR,
    )
    existing_files = {
        directory: {path.name for path in directory.iterdir() if path.is_file()}
        for directory in tracked_directories
    }
    # garments 디렉토리의 기존 하위 디렉토리 목록 기록
    garments_existing_dirs: set[str] = set()
    if GARMENTS_ASSETS_DIR.exists():
        garments_existing_dirs = {
            p.name for p in GARMENTS_ASSETS_DIR.iterdir() if p.is_dir()
        }

    # avatar 디렉토리의 기존 하위 디렉토리/파일 목록 기록
    avatar_dirs_with_existing: dict[Path, set[str]] = {}
    for avatar_dir in (AVATAR_ASSETS_DIR, AVATAR_SOURCE_DIR):
        if avatar_dir.exists():
            avatar_dirs_with_existing[avatar_dir] = {
                p.name for p in avatar_dir.iterdir()
            }
        else:
            avatar_dirs_with_existing[avatar_dir] = set()

    yield

    for directory, original_names in existing_files.items():
        for path in directory.iterdir():
            if path.is_file() and path.name not in original_names:
                path.unlink()

    # 테스트 중 생성된 garments 하위 디렉토리 정리
    if GARMENTS_ASSETS_DIR.exists():
        for path in GARMENTS_ASSETS_DIR.iterdir():
            if path.is_dir() and path.name not in garments_existing_dirs:
                shutil.rmtree(path, ignore_errors=True)

    # 테스트 중 생성된 avatar 디렉토리/파일 정리
    for avatar_dir, original_names in avatar_dirs_with_existing.items():
        if not avatar_dir.exists():
            continue
        for path in avatar_dir.iterdir():
            if path.name in original_names:
                continue
            if path.is_dir():
                shutil.rmtree(path, ignore_errors=True)
            else:
                path.unlink(missing_ok=True)


@pytest.fixture(autouse=True)
def ensure_sample_assets() -> Iterator[None]:
    """테스트가 기대하는 기본 샘플 GLB/rigged GLB를 보장한다."""
    sample_glb = GLB_DIR / "sample_garment.glb"
    sample_rigged = RIGGED_DIR / "sample_garment_rigged.glb"

    if not sample_glb.exists():
        sample_glb.write_bytes(_make_glb_bytes())
    if not sample_rigged.exists():
        sample_rigged.write_bytes(_make_glb_bytes())

    yield


@pytest_asyncio.fixture
async def async_client() -> AsyncIterator[AsyncClient]:
    """httpx AsyncClient 기반 테스트 클라이언트를 제공한다."""
    transport = ASGITransport(app=app)

    async with AsyncClient(
        transport=transport,
        base_url="http://testserver",
    ) as client:
        yield client


@pytest.fixture
def client(
    async_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
    request: pytest.FixtureRequest,
) -> Iterator[TestClient]:
    """동기 BDD용 TestClient를 제공한다."""

    async def override_get_db() -> AsyncIterator[AsyncSession]:
        yield async_session

    def _shared_session_factory() -> _공유_세션_컨텍스트:
        return _공유_세션_컨텍스트(async_session)

    app.dependency_overrides[get_db] = override_get_db
    app.state.skip_startup_bootstrap = True
    monkeypatch.setattr(
        pipeline_service.database,
        "async_session_factory",
        _shared_session_factory,
    )
    if "/tests/integration/" in str(request.fspath):
        monkeypatch.setattr(
            pipeline_service,
            "maybe_trigger_pipeline",
            _skip_pipeline_trigger,
        )

    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client

    app.dependency_overrides.clear()


@pytest_asyncio.fixture
async def admin_user(async_session: AsyncSession) -> User:
    """기본 관리자 사용자를 준비한다."""
    return await seed_admin_user(async_session)


@pytest_asyncio.fixture
async def general_user(async_session: AsyncSession) -> User:
    """일반 사용자 계정을 생성한다."""
    unique_id = uuid.uuid4().hex[:8]
    return await register_user(
        async_session,
        email=f"member_{unique_id}@example.com",
        password="password1234!",
        name="일반회원",
    )


@pytest_asyncio.fixture
async def admin_token(admin_user: User) -> str:
    """관리자 액세스 토큰을 제공한다."""
    return _build_access_token(admin_user)


@pytest_asyncio.fixture
async def user_token(general_user: User) -> str:
    """일반 사용자 액세스 토큰을 제공한다."""
    return _build_access_token(general_user)


@pytest_asyncio.fixture
async def test_brand(async_session: AsyncSession) -> Brand:
    """테스트용 브랜드를 생성한다."""
    unique_id = uuid.uuid4().hex[:8]
    brand = Brand(
        name=f"테스트 브랜드 {unique_id}", contact_email=f"brand_{unique_id}@test.com"
    )
    async_session.add(brand)
    await async_session.flush()
    return brand


@pytest_asyncio.fixture
async def other_brand(async_session: AsyncSession) -> Brand:
    """다른 테스트용 브랜드를 생성한다."""
    unique_id = uuid.uuid4().hex[:8]
    brand = Brand(
        name=f"다른 브랜드 {unique_id}", contact_email=f"other_{unique_id}@test.com"
    )
    async_session.add(brand)
    await async_session.flush()
    return brand


@pytest_asyncio.fixture
async def vendor_user(
    async_session: AsyncSession,
    test_brand: Brand,
) -> User:
    """vendor 역할의 테스트 사용자를 생성한다."""
    unique_id = uuid.uuid4().hex[:8]
    user = await create_managed_user(
        async_session,
        email=f"vendor_{unique_id}@test.com",
        password="vendor1234!",
        name="테스트 벤더",
        role=UserRole.VENDOR,
        brand_id=test_brand.id,
        is_active=True,
        email_verified=True,
    )
    return user


@pytest_asyncio.fixture
async def vendor_token(vendor_user: User) -> str:
    """vendor 액세스 토큰을 제공한다."""
    return _build_access_token(vendor_user)


@pytest_asyncio.fixture
async def manager_user(async_session: AsyncSession) -> User:
    """manager 역할의 테스트 사용자를 생성한다."""
    unique_id = uuid.uuid4().hex[:8]
    user = await create_managed_user(
        async_session,
        email=f"manager_{unique_id}@test.com",
        password="manager1234!",
        name="테스트 매니저",
        role=UserRole.MANAGER,
        brand_id=None,
        is_active=True,
        email_verified=True,
    )
    return user


@pytest_asyncio.fixture
async def manager_token(manager_user: User) -> str:
    """manager 액세스 토큰을 제공한다."""
    return _build_access_token(manager_user)


@pytest_asyncio.fixture
async def sample_garment(async_session: AsyncSession) -> Garment:
    """샘플 의류 데이터를 준비한다."""
    garment = await seed_sample_garment(async_session)
    if garment is None:
        garment = Garment(
            name="Sample T-Shirt",
            description="샘플 GLB로 준비된 기본 의류입니다.",
            brand_id=uuid.uuid4(),
            category="top",
            occlusion_hint="upper_body",
            asset_status=PipelineStage.READY,
            model_url="/static/rigged/sample_garment_rigged.glb",
        )
        async_session.add(garment)
        await async_session.flush()

    return garment
