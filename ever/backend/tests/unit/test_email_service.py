"""이메일 서비스 단위 테스트이다."""

from __future__ import annotations

import smtplib
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.core.exceptions import InternalError
from app.services.email import _build_from_header, send_email


class TestBuildFromHeader:
    """_build_from_header 헬퍼 테스트."""

    def test_smtp_from_email이_설정되면_해당_주소를_사용한다(self) -> None:
        with patch("app.services.email.settings") as mock_settings:
            mock_settings.smtp_from_email = "noreply@test.com"
            mock_settings.smtp_from_name = "EVER"
            mock_settings.smtp_username = "user@test.com"

            result = _build_from_header()
            assert "noreply@test.com" in result
            assert "EVER" in result

    def test_smtp_from_email이_없으면_username을_사용한다(self) -> None:
        with patch("app.services.email.settings") as mock_settings:
            mock_settings.smtp_from_email = None
            mock_settings.smtp_from_name = "EVER"
            mock_settings.smtp_username = "user@test.com"

            result = _build_from_header()
            assert "user@test.com" in result


class TestSendEmail:
    """send_email 비동기 함수 테스트."""

    @pytest.mark.asyncio
    async def test_smtp_비활성화_시_로그만_남기고_반환한다(self) -> None:
        with patch("app.services.email.settings") as mock_settings:
            mock_settings.smtp_enabled = False

            # 에러 없이 정상 반환되어야 한다
            await send_email(
                to_email="user@example.com",
                subject="테스트",
                text_body="본문",
            )

    @pytest.mark.asyncio
    async def test_smtp_활성화_시_이메일을_발송한다(self) -> None:
        with (
            patch("app.services.email.settings") as mock_settings,
            patch("app.services.email.asyncio.to_thread", new_callable=AsyncMock) as mock_to_thread,
            patch("app.services.email._build_from_header", return_value="EVER <no@t.com>"),
        ):
            mock_settings.smtp_enabled = True

            await send_email(
                to_email="user@example.com",
                subject="테스트 제목",
                text_body="텍스트 본문",
                html_body="<p>HTML 본문</p>",
            )

            mock_to_thread.assert_awaited_once()
            # _send_via_smtp 함수가 EmailMessage와 함께 호출되어야 한다
            call_args = mock_to_thread.call_args
            message = call_args[0][1]  # (func, message)
            assert message["Subject"] == "테스트 제목"
            assert message["To"] == "user@example.com"

    @pytest.mark.asyncio
    async def test_html_body가_None이면_대체_파트를_추가하지_않는다(self) -> None:
        with (
            patch("app.services.email.settings") as mock_settings,
            patch("app.services.email.asyncio.to_thread", new_callable=AsyncMock) as mock_to_thread,
            patch("app.services.email._build_from_header", return_value="EVER <no@t.com>"),
        ):
            mock_settings.smtp_enabled = True

            await send_email(
                to_email="user@example.com",
                subject="제목",
                text_body="본문",
                html_body=None,
            )

            mock_to_thread.assert_awaited_once()
            message = mock_to_thread.call_args[0][1]
            # HTML alternative가 없어야 한다
            assert not message.is_multipart()

    @pytest.mark.asyncio
    async def test_smtp_예외_발생_시_InternalError를_던진다(self) -> None:
        with (
            patch("app.services.email.settings") as mock_settings,
            patch(
                "app.services.email.asyncio.to_thread",
                new_callable=AsyncMock,
                side_effect=smtplib.SMTPException("연결 실패"),
            ),
            patch("app.services.email._build_from_header", return_value="EVER <no@t.com>"),
        ):
            mock_settings.smtp_enabled = True

            with pytest.raises(InternalError):
                await send_email(
                    to_email="user@example.com",
                    subject="제목",
                    text_body="본문",
                )

    @pytest.mark.asyncio
    async def test_OSError_발생_시_InternalError를_던진다(self) -> None:
        with (
            patch("app.services.email.settings") as mock_settings,
            patch(
                "app.services.email.asyncio.to_thread",
                new_callable=AsyncMock,
                side_effect=OSError("네트워크 오류"),
            ),
            patch("app.services.email._build_from_header", return_value="EVER <no@t.com>"),
        ):
            mock_settings.smtp_enabled = True

            with pytest.raises(InternalError):
                await send_email(
                    to_email="user@example.com",
                    subject="제목",
                    text_body="본문",
                )
