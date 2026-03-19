"""공통 에러 응답 형식 BDD 테스트이다.

Feature: 공통 에러 응답 형식
  모든 API 에러 응답이 통일된 형식(detail, code, trace_id, fields)을 따라야 한다.
"""

from __future__ import annotations

import uuid

import pytest
from httpx import AsyncClient

from app.core.trace import TRACE_ID_HEADER


@pytest.mark.asyncio
async def test_존재하지_않는_리소스_요청_시_표준_에러_응답을_반환한다(
    async_client: AsyncClient,
) -> None:
    """Given API 서버가 실행 중이다
    When 존재하지 않는 의류 ID로 상세 조회를 요청한다
    Then 응답 상태 코드는 404이다
    And 응답에 detail, code, trace_id 필드가 존재한다
    And code는 NOT_FOUND이다
    """
    response = await async_client.get(f"/api/v1/garment/{uuid.uuid4()}")

    body = response.json()
    assert response.status_code == 404
    assert body["detail"] == "의류를 찾을 수 없습니다."
    assert body["code"] == "NOT_FOUND"
    assert body["trace_id"]
    assert TRACE_ID_HEADER in response.headers


@pytest.mark.asyncio
async def test_인증_없이_보호된_엔드포인트_요청_시_표준_에러_응답을_반환한다(
    async_client: AsyncClient,
) -> None:
    """Given API 서버가 실행 중이다
    When 인증 토큰 없이 의류 업로드를 요청한다
    Then 응답 상태 코드는 401이다
    And code는 UNAUTHORIZED이다
    And trace_id가 존재한다
    """
    response = await async_client.post(
        "/api/v1/garment/upload",
        data={"name": "테스트"},
    )

    body = response.json()
    assert response.status_code == 401
    assert body["code"] == "UNAUTHORIZED"
    assert body["trace_id"]


@pytest.mark.asyncio
async def test_검증_실패_시_표준_에러_응답과_fields를_반환한다(
    async_client: AsyncClient,
) -> None:
    """Given API 서버가 실행 중이다
    When 잘못된 형식으로 회원가입을 요청한다
    Then 응답 상태 코드는 422이다
    And code는 UNPROCESSABLE_ENTITY이다
    And fields 필드가 존재한다
    """
    response = await async_client.post(
        "/api/v1/auth/register",
        json={"email": "", "password": "short", "nickname": ""},
    )

    body = response.json()
    assert response.status_code == 422
    assert body["code"] == "UNPROCESSABLE_ENTITY"
    assert body["trace_id"]
    assert body["fields"] is not None
    assert len(body["fields"]) > 0
    # 각 field 에러에 field와 reason이 존재해야 한다
    for field_error in body["fields"]:
        assert "field" in field_error
        assert "reason" in field_error


@pytest.mark.asyncio
async def test_중복_리소스_생성_시_표준_에러_응답을_반환한다(
    async_client: AsyncClient,
) -> None:
    """Given 이메일로 회원가입이 완료된 상태이다
    When 동일 이메일로 회원가입을 요청한다
    Then 응답 상태 코드는 409이다
    And code는 CONFLICT이다
    """
    payload = {
        "email": "dup-err@example.com",
        "password": "password1234",
        "nickname": "중복테스트",
    }
    first_response = await async_client.post("/api/v1/auth/register", json=payload)
    assert first_response.status_code == 201

    second_response = await async_client.post("/api/v1/auth/register", json=payload)

    body = second_response.json()
    assert second_response.status_code == 409
    assert body["code"] == "CONFLICT"
    assert body["detail"] == "이미 사용 중인 이메일입니다."
    assert body["trace_id"]


@pytest.mark.asyncio
async def test_권한_부족_시_표준_에러_응답을_반환한다(
    async_client: AsyncClient,
    user_token: str,
) -> None:
    """Given 일반 사용자로 로그인한 상태이다
    When 일반 사용자 토큰으로 의류 업로드를 요청한다
    Then 응답 상태 코드는 403이다
    And code는 FORBIDDEN이다
    """
    response = await async_client.post(
        "/api/v1/garment/upload",
        data={"name": "테스트"},
        headers={"Authorization": f"Bearer {user_token}"},
    )

    body = response.json()
    assert response.status_code == 403
    assert body["code"] == "FORBIDDEN"
    assert body["detail"] == "관리자 권한이 필요합니다."
    assert body["trace_id"]


@pytest.mark.asyncio
async def test_모든_응답에_trace_id_헤더가_포함된다(
    async_client: AsyncClient,
) -> None:
    """Given API 서버가 실행 중이다
    When 헬스 체크 엔드포인트를 요청한다
    Then 응답 헤더에 X-Trace-Id가 존재한다
    """
    response = await async_client.get("/health")

    assert response.status_code == 200
    assert TRACE_ID_HEADER in response.headers
    assert len(response.headers[TRACE_ID_HEADER]) > 0


@pytest.mark.asyncio
async def test_클라이언트_제공_trace_id가_응답에_전달된다(
    async_client: AsyncClient,
) -> None:
    """클라이언트가 X-Trace-Id 헤더를 보내면 응답에 동일한 값이 포함되어야 한다."""
    custom_trace_id = "custom-trace-12345"
    response = await async_client.get(
        "/health",
        headers={TRACE_ID_HEADER: custom_trace_id},
    )

    assert response.status_code == 200
    assert response.headers[TRACE_ID_HEADER] == custom_trace_id


@pytest.mark.asyncio
async def test_에러_응답에_trace_id가_본문과_헤더_모두_포함된다(
    async_client: AsyncClient,
) -> None:
    """에러 응답의 본문 trace_id와 헤더 X-Trace-Id가 동일해야 한다."""
    response = await async_client.get(f"/api/v1/garment/{uuid.uuid4()}")

    body = response.json()
    assert response.status_code == 404
    assert body["trace_id"] == response.headers[TRACE_ID_HEADER]
