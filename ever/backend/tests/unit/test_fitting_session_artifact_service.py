"""fitting_session_artifact 서비스 유닛 테스트."""

from __future__ import annotations

import uuid

import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import PRIVATE_FITTING_SESSION_DIR
from app.models.fitting_session_artifact import FittingSessionArtifact
from app.services import fitting_session_artifact as artifact_service


@pytest.fixture
def session_id():
    return uuid.uuid4()


@pytest.mark.asyncio
async def test_store_bytes_creates_artifact(async_session: AsyncSession, session_id):
    """바이트 데이터를 저장하면 artifact 레코드가 생성된다."""
    artifact = await artifact_service.store_bytes(
        async_session,
        session_id=session_id,
        artifact_key="input_person_photo",
        artifact_type="input_photo",
        stage="input",
        data=b"\xff\xd8\xff\xe0" + b"\x00" * 100,
        media_type="image/jpeg",
        file_name="person.jpg",
    )
    assert artifact.id is not None
    assert artifact.artifact_key == "input_person_photo"
    assert artifact.artifact_type == "input_photo"
    assert artifact.size_bytes == 104


@pytest.mark.asyncio
async def test_store_bytes_replaces_existing(async_session: AsyncSession, session_id):
    """같은 artifact_key로 다시 저장하면 기존 레코드를 교체한다."""
    await artifact_service.store_bytes(
        async_session,
        session_id=session_id,
        artifact_key="input_person_photo",
        artifact_type="input_photo",
        stage="input",
        data=b"old_data",
        media_type="image/jpeg",
        file_name="old.jpg",
    )
    updated = await artifact_service.store_bytes(
        async_session,
        session_id=session_id,
        artifact_key="input_person_photo",
        artifact_type="input_photo",
        stage="input",
        data=b"new_data_longer",
        media_type="image/jpeg",
        file_name="new.jpg",
    )
    assert updated.file_name == "new.jpg"
    assert updated.size_bytes == len(b"new_data_longer")

    all_artifacts = await artifact_service.list_artifacts(async_session, session_id)
    assert len(all_artifacts) == 1


@pytest.mark.asyncio
async def test_list_artifacts(async_session: AsyncSession, session_id):
    """세션의 artifact 목록을 조회할 수 있다."""
    await artifact_service.store_bytes(
        async_session,
        session_id=session_id,
        artifact_key="input_photo",
        artifact_type="input_photo",
        stage="input",
        data=b"photo",
        media_type="image/jpeg",
        file_name="photo.jpg",
    )
    await artifact_service.store_bytes(
        async_session,
        session_id=session_id,
        artifact_key="vton_s1",
        artifact_type="vton_image",
        stage="vton",
        data=b"vton",
        media_type="image/jpeg",
        file_name="vton_s1.jpg",
    )
    artifacts = await artifact_service.list_artifacts(async_session, session_id)
    assert len(artifacts) == 2


@pytest.mark.asyncio
async def test_get_by_key(async_session: AsyncSession, session_id):
    """artifact_key로 단건 조회할 수 있다."""
    await artifact_service.store_bytes(
        async_session,
        session_id=session_id,
        artifact_key="primary_glb",
        artifact_type="glb",
        stage="final",
        data=b"glTF" + b"\x00" * 8,
        media_type="model/gltf-binary",
        file_name="personalized.glb",
        is_primary=True,
    )
    found = await artifact_service.get_by_key(async_session, session_id, "primary_glb")
    assert found is not None
    assert found.is_primary is True

    not_found = await artifact_service.get_by_key(async_session, session_id, "nonexistent")
    assert not_found is None


@pytest.mark.asyncio
async def test_delete_session_files(session_id):
    """세션 파일 삭제가 에러 없이 동작한다."""
    d = PRIVATE_FITTING_SESSION_DIR / str(session_id)
    d.mkdir(parents=True, exist_ok=True)
    (d / "test.txt").write_text("test")

    artifact_service.delete_session_files(session_id)
    assert not d.exists()
