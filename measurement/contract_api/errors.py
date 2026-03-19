from __future__ import annotations

from typing import Any, Sequence

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


SCHEMA_MISMATCH = "SCHEMA_MISMATCH"


class SchemaMismatchError(Exception):
    def __init__(self, details: list[dict[str, str]]):
        super().__init__(SCHEMA_MISMATCH)
        self.details = details


def build_schema_mismatch_payload(details: list[dict[str, str]]) -> dict[str, object]:
    return {
        "code": SCHEMA_MISMATCH,
        "message": "Contract schema mismatch",
        "details": details,
    }


def format_pydantic_errors(errors: Sequence[dict[str, Any]]) -> list[dict[str, str]]:
    formatted: list[dict[str, str]] = []
    for error in errors:
        raw_loc = error.get("loc", ())
        loc_parts: list[str] = []
        if isinstance(raw_loc, (list, tuple)):
            loc_parts = [str(part) for part in raw_loc if part != "body"]
        field = ".".join(loc_parts) if loc_parts else "body"
        formatted.append(
            {
                "field": field,
                "reason": str(error.get("msg", "validation error")),
                "type": str(error.get("type", "value_error")),
            }
        )
    return formatted


async def request_validation_exception_handler(
    _request: Request, exc: RequestValidationError
) -> JSONResponse:
    details = format_pydantic_errors(exc.errors())
    payload = build_schema_mismatch_payload(details)
    return JSONResponse(status_code=422, content=payload)


async def schema_mismatch_exception_handler(
    _request: Request, exc: SchemaMismatchError
) -> JSONResponse:
    payload = build_schema_mismatch_payload(exc.details)
    return JSONResponse(status_code=422, content=payload)
