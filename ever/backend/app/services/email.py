"""실제 이메일 발송과 로깅 폴백을 제공한다."""

from __future__ import annotations

import asyncio
import logging
import smtplib
from email.message import EmailMessage
from email.utils import formataddr

from app.core.config import settings
from app.core.exceptions import InternalError

logger = logging.getLogger(__name__)


def _build_from_header() -> str:
    """보내는 사람 헤더를 구성한다."""
    from_email = settings.smtp_from_email or settings.smtp_username
    return formataddr((settings.smtp_from_name, from_email))


def _send_via_smtp(message: EmailMessage) -> None:
    """동기 SMTP 발송을 수행한다."""
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=30) as server:
        if settings.smtp_starttls:
            server.starttls()
        server.login(settings.smtp_username, settings.smtp_password)
        server.send_message(message)


async def send_email(
    *,
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str | None = None,
) -> None:
    """이메일을 발송한다.

    SMTP 미설정 환경에서는 링크를 로그로만 남긴다.
    """
    if not settings.smtp_enabled:
        logger.info(
            "SMTP 미설정으로 이메일을 로그로 대체했습니다. to=%s subject=%s body=%s",
            to_email,
            subject,
            text_body,
        )
        return

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = _build_from_header()
    message["To"] = to_email
    message.set_content(text_body)
    if html_body is not None:
        message.add_alternative(html_body, subtype="html")

    try:
        await asyncio.to_thread(_send_via_smtp, message)
    except (smtplib.SMTPException, OSError) as error:  # pragma: no cover
        logger.exception("이메일 발송에 실패했습니다. to=%s subject=%s", to_email, subject)
        raise InternalError("인증 이메일 발송에 실패했습니다.") from error
