"""파이프라인 상태 폴링 helper."""

from __future__ import annotations

import time

from e2e.http_client import APIClient

# 파이프라인 터미널 상태
TERMINAL_STATES = {"ready", "rigging_failed", "rigging_fallback"}

# 허용된 상태 전이 순서 (monotonic 검증용)
STATE_ORDER = [
    "uploaded",
    "trellis_pending",
    "trellis_complete",
    "rigging_pending",
    "rigging_in_progress",
    "rigging_complete",
    "ready",
]
_ORDER_MAP = {s: i for i, s in enumerate(STATE_ORDER)}


def poll_pipeline_until_terminal(
    client: APIClient,
    garment_id: str,
    *,
    interval: float = 0.5,
    timeout: float = 120.0,
) -> dict:
    """파이프라인이 터미널 상태에 도달할 때까지 폴링한다.

    Returns:
        마지막 pipeline status 응답 body + "observed_states" 키 추가.

    Raises:
        TimeoutError: timeout 초과.
    """
    observed: list[str] = []
    last_body: dict = {}
    start = time.time()

    while time.time() - start < timeout:
        r = client.get_pipeline_status(garment_id)
        if r.status_code != 200:
            time.sleep(interval)
            continue

        body = r.json()
        status = body.get("asset_status", "")
        last_body = body

        if not observed or observed[-1] != status:
            observed.append(status)

        if status in TERMINAL_STATES:
            last_body["observed_states"] = observed
            return last_body

        time.sleep(interval)

    last_body["observed_states"] = observed
    raise TimeoutError(
        f"pipeline timeout ({timeout}s): garment={garment_id}, "
        f"last_status={observed[-1] if observed else 'unknown'}, "
        f"observed={observed}"
    )


def verify_monotonic_progress(observed_states: list[str]) -> tuple[bool, str]:
    """관찰된 상태 시퀀스가 허용 순서를 위반하지 않는지 검증한다.

    rigging_failed는 어디서든 나올 수 있으므로 순서 검증에서 제외.
    """
    prev_order = -1
    for s in observed_states:
        if s in ("rigging_failed", "rigging_fallback"):
            continue
        order = _ORDER_MAP.get(s, -1)
        if order < prev_order:
            return False, f"비단조 전이: {s} (order={order}) after order={prev_order}"
        prev_order = order
    return True, "monotonic OK"
