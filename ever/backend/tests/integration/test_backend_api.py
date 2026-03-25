"""백엔드 공통 API 통합 테스트이다."""

from __future__ import annotations

import struct
import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import GLB_DIR, RIGGED_DIR
from app.models.garment import Garment
from app.models.enums import UserRole
from app.schemas.garment import PipelineStage
from app.services.auth import create_managed_user


def _make_glb_bytes(size: int = 128) -> bytes:
    """유효한 GLB 헤더를 가진 테스트용 바이너리를 생성한다."""
    header = b"glTF" + struct.pack("<I", 2) + struct.pack("<I", size)
    return header + (b"\x00" * max(0, size - len(header)))


@pytest.mark.asyncio
async def test_헬스_체크_엔드포인트가_서비스_메타데이터를_반환한다(
    async_client: AsyncClient,
) -> None:
    """헬스 체크 엔드포인트가 서비스 메타데이터를 반환해야 한다."""
    response = await async_client.get('/health')

    body = response.json()

    assert response.status_code == 200
    assert body['status'] == 'ok'
    assert body['version'] == '0.1.0'
    assert 'timestamp' in body


@pytest.mark.asyncio
async def test_회원가입_요청_시_새_사용자를_생성한다(
    async_client: AsyncClient,
) -> None:
    """회원가입 요청 시 새 사용자를 생성해야 한다."""
    response = await async_client.post(
        '/api/v1/auth/register',
        json={
            'email': 'user1@example.com',
            'password': 'Password123!',
            'name': '테스터',
        },
    )

    body = response.json()

    assert response.status_code == 201
    assert body['email'] == 'user1@example.com'
    assert body['nickname'] == '테스터'
    assert body['role'] == 'user'
    assert body['email_verified'] is False
    assert body['email_verification_required'] is True


@pytest.mark.asyncio
async def test_미인증_이메일_재가입_시_기존_사용자_정보를_갱신한다(
    async_client: AsyncClient,
) -> None:
    """미인증 사용자는 동일 이메일로 재가입하면 기존 계정이 갱신되어야 한다."""
    first_payload = {
        'email': 'duplicate@example.com',
        'password': 'Password123!',
        'name': '첫가입이름',
    }
    second_payload = {
        'email': 'duplicate@example.com',
        'password': 'NewPassword456!',
        'name': '재가입이름',
    }

    first_response = await async_client.post('/api/v1/auth/register', json=first_payload)
    second_response = await async_client.post('/api/v1/auth/register', json=second_payload)

    first_body = first_response.json()
    second_body = second_response.json()
    assert first_response.status_code == 201
    assert second_response.status_code == 201
    assert second_body['id'] == first_body['id']
    assert second_body['email'] == first_payload['email']
    assert second_body['nickname'] == second_payload['name']
    assert second_body['email_verified'] is False
    assert second_body['email_verification_required'] is True


@pytest.mark.asyncio
async def test_인증완료된_이메일_회원가입_시_409를_반환한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
) -> None:
    """이미 인증 완료된 이메일 계정은 중복 회원가입을 허용하지 않아야 한다."""
    await create_managed_user(
        async_session,
        email='verified@example.com',
        password='Password123!',
        name='기존사용자',
        role=UserRole.USER,
        brand_id=None,
        is_active=True,
        email_verified=True,
    )

    response = await async_client.post(
        '/api/v1/auth/register',
        json={
            'email': 'verified@example.com',
            'password': 'NewPassword456!',
            'name': '재가입시도',
        },
    )

    assert response.status_code == 409
    assert response.json()['detail'] == '이미 사용 중인 이메일입니다.'


@pytest.mark.asyncio
async def test_관리자_계정_로그인_시_액세스_토큰을_반환한다(
    async_client: AsyncClient,
    admin_user,
) -> None:
    """관리자 계정 로그인 시 액세스 토큰을 반환해야 한다."""
    response = await async_client.post(
        '/api/v1/auth/login',
        json={'email': 'admin@ever.com', 'password': 'admin1234!'},
    )

    body = response.json()

    assert response.status_code == 200
    assert body['access_token']
    assert body['token_type'] == 'bearer'
    assert body['user']['email'] == 'admin@ever.com'


@pytest.mark.asyncio
async def test_유효한_토큰으로_현재_사용자_정보를_조회한다(
    async_client: AsyncClient,
    admin_token: str,
) -> None:
    """유효한 토큰으로 현재 사용자 정보를 조회해야 한다."""
    response = await async_client.get(
        '/api/v1/auth/me',
        headers={'Authorization': f'Bearer {admin_token}'},
    )

    body = response.json()

    assert response.status_code == 200
    assert body['email'] == 'admin@ever.com'
    assert body['nickname'] == '관리자'
    assert body['role'] == 'admin'


@pytest.mark.asyncio
async def test_신체_측정_API가_사이즈_추천을_반환한다(
    async_client: AsyncClient,
) -> None:
    """신체 측정 API가 사이즈 추천을 반환해야 한다."""
    response = await async_client.post(
        '/api/v1/measurement/process',
        json={'height_cm': 175, 'weight_kg': 70},
    )

    body = response.json()

    assert response.status_code == 200
    assert body['shoulder_width_cm'] is not None
    assert body['recommended_size'] is not None


@pytest.mark.asyncio
async def test_존재하지_않는_의류_ID로_피팅_설정_시_404를_반환한다(
    async_client: AsyncClient,
) -> None:
    """존재하지 않는 의류 ID로 피팅 설정 시 404를 반환해야 한다."""
    response = await async_client.post(
        '/api/v1/tryon/configure',
        json={
            'garment_id': str(uuid.uuid4()),
            'physics_enabled': True,
            'debug_mode': False,
        },
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_READY_상태_의류로_피팅_설정_시_리깅된_에셋을_반환한다(
    async_client: AsyncClient,
    async_session: AsyncSession,
) -> None:
    """READY 상태 의류로 피팅 설정 시 리깅된 에셋을 반환해야 한다."""
    rigged_filename = f'{uuid.uuid4()}.glb'
    rigged_path = RIGGED_DIR / rigged_filename
    rigged_path.write_bytes(_make_glb_bytes())

    garment = Garment(
        name='피팅 준비 완료 의류',
        description='테스트용 READY 의류',
        brand_id=uuid.uuid4(),
        category='top',
        asset_status=PipelineStage.READY,
        model_url=f'/static/rigged/{rigged_filename}',
    )
    async_session.add(garment)
    await async_session.flush()

    response = await async_client.post(
        '/api/v1/tryon/configure',
        json={
            'garment_id': str(garment.id),
            'physics_enabled': True,
            'debug_mode': False,
            'measurement': {
                'shoulder_width_cm': 45.0,
                'chest_circumference_cm': 100.0,
                'arm_length_cm': 60.0,
            },
        },
    )

    body = response.json()

    assert response.status_code == 200
    assert body['rigged_glb_url'] is not None
    assert body['garment_scale']['x'] > 1.0


@pytest.mark.asyncio
async def test_정적_GLB_파일이_서빙되어야_한다(async_client: AsyncClient) -> None:
    """정적 GLB 파일이 서빙되어야 한다."""
    sample_path = GLB_DIR / 'sample_garment.glb'
    sample_path.write_bytes(_make_glb_bytes())

    response = await async_client.get('/static/glb/sample_garment.glb')

    assert response.status_code == 200
