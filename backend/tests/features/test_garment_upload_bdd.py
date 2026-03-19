"""의류 업로드 BDD 시나리오 테스트이다."""

from __future__ import annotations

import asyncio
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pytest_bdd import given, parsers, scenario, then, when

import app.services.pipeline as pipeline_service
from app.models.brand import Brand

_FEATURE_FILE = str(Path(__file__).resolve().parent / 'garment_upload.feature')


@scenario(_FEATURE_FILE, '관리자가 의류를 업로드하면 리깅 파이프라인이 시작된다')
def test_관리자가_의류를_업로드하면_리깅_파이프라인이_시작된다() -> None:
    """관리자 업로드 후 파이프라인 전이를 검증한다."""


@scenario(_FEATURE_FILE, '인증 없이 의류를 업로드하면 거부된다')
def test_인증_없이_의류를_업로드하면_거부된다() -> None:
    """무인증 업로드 거부를 검증한다."""


@scenario(_FEATURE_FILE, '관리자가 brand_id 없이 의류를 업로드하면 거부된다')
def test_관리자가_brand_id_없이_의류를_업로드하면_거부된다() -> None:
    """brand_id 누락 업로드 거부를 검증한다."""


@pytest.fixture
def 시나리오_문맥() -> dict[str, object]:
    """시나리오 간 상태를 저장한다."""
    return {}


@given('관리자 계정으로 로그인한 상태')
def 관리자_계정으로_로그인한_상태(
    시나리오_문맥: dict[str, object],
    admin_token: str,
) -> None:
    """관리자 인증 헤더를 준비한다."""
    시나리오_문맥['headers'] = {'Authorization': f'Bearer {admin_token}'}


@given('인증 정보가 없는 상태')
def 인증_정보가_없는_상태(시나리오_문맥: dict[str, object]) -> None:
    """빈 인증 헤더를 준비한다."""
    시나리오_문맥['headers'] = {}


@given('업로드 대상 브랜드가 준비되어 있다')
def 업로드_대상_브랜드가_준비되어_있다(
    시나리오_문맥: dict[str, object],
    test_brand: Brand,
) -> None:
    """업로드에 사용할 브랜드 ID를 준비한다."""
    시나리오_문맥['brand_id'] = str(test_brand.id)


@when('의류 이미지를 업로드한다')
def 의류_이미지를_업로드한다(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    시나리오_문맥: dict[str, object],
) -> None:
    """관리자 권한으로 의류를 업로드한다."""
    scheduled: dict[str, object] = {}

    def fake_start_asset_pipeline(garment_id: str, input_glb_path: Path) -> None:
        scheduled['garment_id'] = garment_id
        scheduled['input_glb_path'] = input_glb_path

    monkeypatch.setattr(
        pipeline_service,
        'start_asset_pipeline',
        fake_start_asset_pipeline,
    )

    response = client.post(
        '/api/v1/garment/upload',
        data={
            'name': 'BDD 업로드 의류',
            'description': '시나리오 테스트',
            'brand_id': 시나리오_문맥['brand_id'],
        },
        files={'image': ('bdd.png', b'fake-image-data', 'image/png')},
        headers=시나리오_문맥['headers'],
    )

    시나리오_문맥['response'] = response
    시나리오_문맥['scheduled'] = scheduled


@when('인증 없이 의류 이미지를 업로드한다')
def 인증_없이_의류_이미지를_업로드한다(
    client: TestClient,
    시나리오_문맥: dict[str, object],
) -> None:
    """인증 없이 의류를 업로드한다."""
    response = client.post(
        '/api/v1/garment/upload',
        data={'name': '무인증 업로드', 'description': '거부 확인'},
        files={'image': ('bdd.png', b'fake-image-data', 'image/png')},
        headers=시나리오_문맥['headers'],
    )

    시나리오_문맥['response'] = response


@when('brand_id 없이 의류 이미지를 업로드한다')
def brand_id_없이_의류_이미지를_업로드한다(
    client: TestClient,
    시나리오_문맥: dict[str, object],
) -> None:
    """brand_id를 생략한 업로드 요청을 보낸다."""
    response = client.post(
        '/api/v1/garment/upload',
        data={'name': '브랜드 없는 업로드', 'description': '거부 확인'},
        files={'image': ('bdd.png', b'fake-image-data', 'image/png')},
        headers=시나리오_문맥['headers'],
    )

    시나리오_문맥['response'] = response


@then(parsers.parse('업로드된 의류의 파이프라인 상태가 "{expected_stage}"이다'))
def 업로드된_의류의_파이프라인_상태가_대기여야_한다(
    시나리오_문맥: dict[str, object],
    expected_stage: str,
) -> None:
    """업로드 직후 상태가 대기여야 한다."""
    response = 시나리오_문맥['response']
    body = response.json()
    scheduled = 시나리오_문맥['scheduled']

    assert response.status_code == 202
    assert body['asset_status'] == expected_stage.lower()
    assert scheduled['garment_id'] == body['id']


@then(parsers.parse('일정 시간 후 상태가 "{expected_stage}"로 변경된다'))
def 일정_시간_후_상태가_READY로_변경된다(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    시나리오_문맥: dict[str, object],
    expected_stage: str,
) -> None:
    """파이프라인 완료 후 READY 상태를 확인한다."""
    response = 시나리오_문맥['response']
    body = response.json()
    scheduled = 시나리오_문맥['scheduled']

    async def fake_run_blender_pipeline(
        blender_path: str,
        input_glb_path: Path,
        output_glb_path: Path,
    ) -> tuple[int, str]:
        output_glb_path.write_bytes(input_glb_path.read_bytes())
        return 0, 'BDD Blender 성공'

    monkeypatch.setattr(pipeline_service, 'find_blender', lambda: 'blender')
    monkeypatch.setattr(
        pipeline_service,
        '_run_blender_pipeline',
        fake_run_blender_pipeline,
    )

    asyncio.run(
        pipeline_service.run_asset_pipeline(
            body['id'],
            scheduled['input_glb_path'],
        )
    )
    status_response = client.get(f"/api/v1/pipeline/{body['id']}")

    assert status_response.status_code == 200
    assert status_response.json()['asset_status'] == expected_stage.lower()


@then('업로드 요청은 401이어야 한다')
def 업로드_요청은_401이어야_한다(시나리오_문맥: dict[str, object]) -> None:
    """무인증 업로드가 401인지 확인한다."""
    response = 시나리오_문맥['response']
    assert response.status_code == 401


@then('업로드 요청은 400이어야 한다')
def 업로드_요청은_400이어야_한다(시나리오_문맥: dict[str, object]) -> None:
    """brand_id 누락 업로드가 400인지 확인한다."""
    response = 시나리오_문맥['response']
    assert response.status_code == 400
