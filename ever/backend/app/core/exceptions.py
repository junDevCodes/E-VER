"""도메인 비즈니스 예외를 정의한다.

모든 비즈니스 예외는 AppError를 상속하며,
전역 예외 핸들러에서 일관된 에러 응답으로 변환된다.
"""

from __future__ import annotations

from enum import Enum


class ErrorCode(str, Enum):
    """API 명세에 정의된 공통 에러 코드이다."""

    VALIDATION_ERROR = "VALIDATION_ERROR"
    UNAUTHORIZED = "UNAUTHORIZED"
    FORBIDDEN = "FORBIDDEN"
    NOT_FOUND = "NOT_FOUND"
    CONFLICT = "CONFLICT"
    UNPROCESSABLE_ENTITY = "UNPROCESSABLE_ENTITY"
    PAYLOAD_TOO_LARGE = "PAYLOAD_TOO_LARGE"
    UNSUPPORTED_MEDIA_TYPE = "UNSUPPORTED_MEDIA_TYPE"
    RATE_LIMIT_EXCEEDED = "RATE_LIMIT_EXCEEDED"
    SERVICE_UNAVAILABLE = "SERVICE_UNAVAILABLE"
    INTERNAL_ERROR = "INTERNAL_ERROR"


class FieldError:
    """개별 필드 검증 에러를 표현한다."""

    __slots__ = ("field", "reason")

    def __init__(self, field: str, reason: str) -> None:
        self.field = field
        self.reason = reason

    def to_dict(self) -> dict[str, str]:
        """직렬화 가능한 딕셔너리로 변환한다."""
        return {"field": self.field, "reason": self.reason}


class AppError(Exception):
    """애플리케이션 비즈니스 예외의 기반 클래스이다.

    HTTP 상태 코드와 에러 코드를 포함하며,
    전역 예외 핸들러에서 표준 에러 응답으로 변환된다.
    """

    def __init__(
        self,
        *,
        status_code: int,
        code: ErrorCode,
        detail: str,
        fields: list[FieldError] | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.code = code
        self.detail = detail
        self.fields = fields
        self.headers = headers


class NotFoundError(AppError):
    """리소스를 찾을 수 없을 때 발생한다."""

    def __init__(self, detail: str = "리소스를 찾을 수 없습니다.") -> None:
        super().__init__(
            status_code=404,
            code=ErrorCode.NOT_FOUND,
            detail=detail,
        )


class ConflictError(AppError):
    """리소스 충돌이 발생했을 때 발생한다."""

    def __init__(self, detail: str = "리소스가 이미 존재합니다.") -> None:
        super().__init__(
            status_code=409,
            code=ErrorCode.CONFLICT,
            detail=detail,
        )


class UnauthorizedError(AppError):
    """인증이 필요하거나 인증 정보가 유효하지 않을 때 발생한다."""

    def __init__(self, detail: str = "인증 정보를 확인할 수 없습니다.") -> None:
        super().__init__(
            status_code=401,
            code=ErrorCode.UNAUTHORIZED,
            detail=detail,
            headers={"WWW-Authenticate": "Bearer"},
        )


class ForbiddenError(AppError):
    """권한이 부족할 때 발생한다."""

    def __init__(self, detail: str = "권한이 부족합니다.") -> None:
        super().__init__(
            status_code=403,
            code=ErrorCode.FORBIDDEN,
            detail=detail,
        )


class ValidationError(AppError):
    """요청 데이터 검증에 실패했을 때 발생한다."""

    def __init__(
        self,
        detail: str = "요청 데이터가 올바르지 않습니다.",
        fields: list[FieldError] | None = None,
    ) -> None:
        super().__init__(
            status_code=400,
            code=ErrorCode.VALIDATION_ERROR,
            detail=detail,
            fields=fields,
        )


class PayloadTooLargeError(AppError):
    """업로드 용량이 초과되었을 때 발생한다."""

    def __init__(self, detail: str = "업로드 가능한 최대 용량을 초과했습니다.") -> None:
        super().__init__(
            status_code=413,
            code=ErrorCode.PAYLOAD_TOO_LARGE,
            detail=detail,
        )


class UnsupportedMediaTypeError(AppError):
    """지원하지 않는 파일 형식일 때 발생한다."""

    def __init__(self, detail: str = "지원하지 않는 파일 형식입니다.") -> None:
        super().__init__(
            status_code=415,
            code=ErrorCode.UNSUPPORTED_MEDIA_TYPE,
            detail=detail,
        )


class ServiceUnavailableError(AppError):
    """외부 서비스가 일시적으로 사용 불가능할 때 발생한다."""

    def __init__(self, detail: str = "서비스를 일시적으로 사용할 수 없습니다.") -> None:
        super().__init__(
            status_code=503,
            code=ErrorCode.SERVICE_UNAVAILABLE,
            detail=detail,
        )


class UnprocessableEntityError(AppError):
    """의미상 처리할 수 없는 요청일 때 발생한다."""

    def __init__(self, detail: str = "요청을 처리할 수 없습니다.") -> None:
        super().__init__(
            status_code=422,
            code=ErrorCode.UNPROCESSABLE_ENTITY,
            detail=detail,
        )


class InternalError(AppError):
    """서버 내부 오류가 발생했을 때 발생한다."""

    def __init__(self, detail: str = "내부 서버 오류가 발생했습니다.") -> None:
        super().__init__(
            status_code=500,
            code=ErrorCode.INTERNAL_ERROR,
            detail=detail,
        )
