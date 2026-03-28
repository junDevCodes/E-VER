"""카탈로그 고정모델 파이프라인 응답 스키마."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict


class CatalogArtifactResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    garment_size_id: uuid.UUID
    artifact_type: str
    model_gender: str
    media_type: str
    file_name: str
    size_bytes: int
    download_url: str
    created_at: datetime


class CatalogPipelineStatusResponse(BaseModel):
    garment_id: uuid.UUID
    job_id: uuid.UUID | None = None
    public_status: str
    current_stage: str | None = None
    current_stage_status: str | None = None
    error_detail: str | None = None
    recommended_size: str | None = None
    total_sizes: int | None = None
    succeeded: int | None = None
    artifacts: list[CatalogArtifactResponse] = []


class CatalogAssetsResponse(BaseModel):
    garment_id: uuid.UUID
    items: list[CatalogArtifactResponse]
    total: int
