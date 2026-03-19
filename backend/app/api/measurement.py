"""신체 측정 API 엔드포인트를 제공한다."""

from fastapi import APIRouter

from app.schemas.measurement import MeasurementInput, MeasurementResult
from app.services.measurement import process_measurement as process_measurement_service

router = APIRouter(prefix="/api/v1/measurement", tags=["measurement"])


@router.post("/process", response_model=MeasurementResult)
async def process_measurement(input_data: MeasurementInput) -> MeasurementResult:
    """신체 측정 입력을 표준화된 결과로 변환한다."""
    return process_measurement_service(input_data)
