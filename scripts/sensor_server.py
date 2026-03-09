"""
sensor_server.py — RPi4 HC-SR04 거리 센서 HTTP 서버 + MPU6050 틸트 보정
======================================================================
HC-SR04 1개로 사용자-카메라 거리를 측정하여 /sensor/distance 엔드포인트로 제공.
카메라와 동일 높이(~120cm)에 설치, 사용자가 바닥 마킹(150cm) 위치에 서 있는지 확인.

MPU6050 6축 IMU로 센서 설치 틸트를 감지하여 cos(θ) 보정 계수를 거리에 적용.
MPU6050 미연결 시 보정 없이(cos(0)=1) 기존과 동일하게 동작.

실행:
    python3 scripts/sensor_server.py [--host 0.0.0.0] [--port 8001] [--mock]
    python3 scripts/sensor_server.py --mock --mock-tilt-deg 5.0

의존 패키지 (RPi4):
    sudo apt-get install -y python3-gpiozero python3-pigpio
    sudo systemctl enable pigpiod && sudo systemctl start pigpiod
    pip3 install fastapi uvicorn[standard] gpiozero pigpio smbus2
"""

from __future__ import annotations

import argparse
import asyncio
import logging
import math
import random
import struct
import sys
import time
from collections import deque
from typing import Optional

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
log = logging.getLogger("sensor_server")

# ---------------------------------------------------------------------------
# GPIO 핀 설정 (BCM 번호)
# ---------------------------------------------------------------------------
DIST_TRIG = 23  # GPIO23 → Pin 16
DIST_ECHO = 24  # GPIO24 → Pin 18 (전압분배기 경유)

SENSOR_MAX_DISTANCE_M = 4.0   # HC-SR04 최대 측정 거리 4m
SAMPLE_RATE_HZ = 10
MEDIAN_WINDOW = 5             # 이동 중앙값 윈도우 크기
STDEV_GOOD_THRESHOLD_MM = 20  # 표준편차 ≤ 20mm → quality=1.0

# ---------------------------------------------------------------------------
# MPU6050 틸트 센서 설정
# ---------------------------------------------------------------------------
MPU6050_ADDR = 0x68
MPU6050_PWR_MGMT_1 = 0x6B
MPU6050_ACCEL_XOUT_H = 0x3B
TILT_RATE_HZ = 1              # 정적 틸트이므로 1Hz 충분
TILT_WARNING_DEG = 15.0        # 설치 오류 경고 임계값
TILT_CAL_SECONDS = 2           # 시작 시 보정 시간
TILT_CAL_RATE_HZ = 10          # 보정 샘플링 속도 (2초 × 10 = 20샘플)

# ---------------------------------------------------------------------------
# 센서 추상화 (실제 / Mock)
# ---------------------------------------------------------------------------

class _MockSensor:
    """테스트·오프라인용 Mock 센서 (1500mm ± 약간의 노이즈)."""
    def __init__(self, base_mm: float = 1500.0, noise_mm: float = 8.0) -> None:
        self._base = base_mm
        self._noise = noise_mm

    @property
    def distance(self) -> Optional[float]:
        return (self._base + random.gauss(0, self._noise)) / 1000.0  # metres


def _make_real_sensor():
    """gpiozero DistanceSensor 생성. import 실패 시 예외 전파."""
    from gpiozero import DistanceSensor  # type: ignore
    return DistanceSensor(echo=DIST_ECHO, trigger=DIST_TRIG, max_distance=SENSOR_MAX_DISTANCE_M)


# ---------------------------------------------------------------------------
# 틸트 센서 추상화 (실제 MPU6050 / Mock)
# ---------------------------------------------------------------------------

class _MockTiltSensor:
    """Mock 틸트 센서 — 고정 각도 반환."""

    def __init__(self, tilt_deg: float = 0.0) -> None:
        self._tilt_deg = tilt_deg

    def read_tilt_deg(self) -> float:
        return self._tilt_deg


class _RealTiltSensor:
    """MPU6050 가속도계 기반 틸트(pitch) 센서."""

    def __init__(self, bus: int = 1, addr: int = MPU6050_ADDR) -> None:
        import smbus2  # type: ignore
        self._bus = smbus2.SMBus(bus)
        self._addr = addr
        # Wake up MPU6050 (PWR_MGMT_1 레지스터에 0 쓰기)
        self._bus.write_byte_data(self._addr, MPU6050_PWR_MGMT_1, 0)

    def read_tilt_deg(self) -> float:
        raw = self._bus.read_i2c_block_data(self._addr, MPU6050_ACCEL_XOUT_H, 6)
        ax = struct.unpack(">h", bytes(raw[0:2]))[0]
        ay = struct.unpack(">h", bytes(raw[2:4]))[0]
        az = struct.unpack(">h", bytes(raw[4:6]))[0]
        # pitch = atan2(ax, sqrt(ay² + az²))
        pitch_rad = math.atan2(ax, math.sqrt(ay * ay + az * az))
        return math.degrees(pitch_rad)


# ---------------------------------------------------------------------------
# 틸트 폴러
# ---------------------------------------------------------------------------

class TiltPoller:
    """MPU6050 틸트를 1Hz로 폴링, 시작 시 calibrate."""

    def __init__(self, sensor, skip_calibration: bool = False) -> None:
        self._sensor = sensor
        self._skip_calibration = skip_calibration
        self._offset_deg: float = 0.0
        self._tilt_deg: float = 0.0
        self._available: bool = True
        self._lock = asyncio.Lock()

    async def calibrate(self) -> None:
        """시작 시 TILT_CAL_SECONDS 동안 샘플 수집 → 중앙값을 오프셋으로 저장.
        Mock 모드에서는 skip_calibration=True로 오프셋 0 유지."""
        if self._skip_calibration:
            log.info("Tilt calibration skipped (mock mode)")
            return
        loop = asyncio.get_event_loop()
        samples: list[float] = []
        interval = 1.0 / TILT_CAL_RATE_HZ
        total = TILT_CAL_SECONDS * TILT_CAL_RATE_HZ
        log.info("Tilt calibration: collecting %d samples over %ds...", total, TILT_CAL_SECONDS)
        for _ in range(total):
            try:
                deg = await loop.run_in_executor(None, self._sensor.read_tilt_deg)
                samples.append(deg)
            except Exception as exc:
                log.warning("Tilt calibration sample error: %s", exc)
            await asyncio.sleep(interval)
        if samples:
            samples.sort()
            self._offset_deg = samples[len(samples) // 2]
            log.info("Tilt calibration done: offset=%.2f° (%d samples)", self._offset_deg, len(samples))
        else:
            log.warning("Tilt calibration failed: no samples collected")

    async def run(self) -> None:
        interval = 1.0 / TILT_RATE_HZ
        while True:
            try:
                loop = asyncio.get_event_loop()
                raw_deg = await loop.run_in_executor(None, self._sensor.read_tilt_deg)
                corrected = raw_deg - self._offset_deg
                async with self._lock:
                    self._tilt_deg = corrected
                    self._available = True
            except Exception as exc:
                log.warning("Tilt read error: %s", exc)
                async with self._lock:
                    self._available = False
            await asyncio.sleep(interval)

    async def get_tilt(self) -> tuple[float, bool]:
        """(tilt_deg, available) 반환."""
        async with self._lock:
            return (self._tilt_deg, self._available)


# ---------------------------------------------------------------------------
# 샘플링 루프
# ---------------------------------------------------------------------------

class SensorPoller:
    """백그라운드 태스크: HC-SR04 센서를 SAMPLE_RATE_HZ로 폴링."""

    def __init__(self, sensor, tilt_poller: Optional[TiltPoller] = None) -> None:
        self._sensor = sensor
        self._tilt_poller = tilt_poller
        self._buf: deque[float] = deque(maxlen=MEDIAN_WINDOW)
        self._last: dict = {
            "ts_ms": 0,
            "distance_mm": None,
            "quality": None,
            "status": "INITIALIZING",
        }
        self._lock = asyncio.Lock()

    async def run(self) -> None:
        interval = 1.0 / SAMPLE_RATE_HZ
        while True:
            try:
                await self._sample()
            except Exception as exc:
                log.warning("Sensor read error: %s", exc)
                async with self._lock:
                    self._last = {
                        "ts_ms": _now_ms(),
                        "distance_mm": None,
                        "quality": None,
                        "status": "SENSOR_UNAVAILABLE",
                    }
            await asyncio.sleep(interval)

    async def _sample(self) -> None:
        loop = asyncio.get_event_loop()
        # gpiozero .distance 는 동기 블로킹 — run_in_executor 로 오프로드
        d = await loop.run_in_executor(None, lambda: self._sensor.distance)

        if d is not None and math.isfinite(d) and 0.02 <= d <= SENSOR_MAX_DISTANCE_M:
            self._buf.append(d * 1000.0)  # metres → mm

        if len(self._buf) == 0:
            async with self._lock:
                self._last = {
                    "ts_ms": _now_ms(),
                    "distance_mm": None,
                    "quality": None,
                    "status": "SENSOR_UNAVAILABLE",
                }
            return

        # 중앙값 필터
        sorted_buf = sorted(self._buf)
        median_mm = sorted_buf[len(sorted_buf) // 2]

        # 틸트 보정: corrected = median × cos(tilt)
        status = "OK"
        if self._tilt_poller is not None:
            tilt_deg, tilt_available = await self._tilt_poller.get_tilt()
            if tilt_available:
                median_mm = median_mm * math.cos(math.radians(tilt_deg))
                if abs(tilt_deg) > TILT_WARNING_DEG:
                    status = "TILT_WARNING"

        # 표준편차 기반 quality
        stdev = _stdev(list(self._buf))
        quality = 1.0 if stdev <= STDEV_GOOD_THRESHOLD_MM else 0.5

        async with self._lock:
            self._last = {
                "ts_ms": _now_ms(),
                "distance_mm": round(median_mm),
                "quality": round(quality, 3),
                "status": status,
            }

    async def get_latest(self) -> dict:
        async with self._lock:
            return dict(self._last)


# ---------------------------------------------------------------------------
# 유틸
# ---------------------------------------------------------------------------

def _now_ms() -> int:
    return int(time.monotonic() * 1000)


def _stdev(values: list[float]) -> float:
    if len(values) < 2:
        return 0.0
    mean = sum(values) / len(values)
    variance = sum((v - mean) ** 2 for v in values) / len(values)
    return math.sqrt(variance)


# ---------------------------------------------------------------------------
# FastAPI 앱
# ---------------------------------------------------------------------------

def build_app(poller: SensorPoller, tilt_poller: Optional[TiltPoller] = None):
    try:
        from fastapi import FastAPI
        from fastapi.middleware.cors import CORSMiddleware
    except ImportError:
        log.error("fastapi not installed. Run: pip3 install fastapi uvicorn[standard]")
        sys.exit(1)

    app = FastAPI(title="HC-SR04 Sensor Server", version="3.0.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["GET"],
        allow_headers=["*"],
    )

    @app.on_event("startup")
    async def _start_pollers():
        if tilt_poller is not None:
            await tilt_poller.calibrate()
            asyncio.create_task(tilt_poller.run())
            log.info("Tilt poller started at %dHz", TILT_RATE_HZ)
        asyncio.create_task(poller.run())
        log.info("Sensor poller started at %dHz", SAMPLE_RATE_HZ)

    @app.get("/sensor/distance")
    async def get_distance():
        """
        HC-SR04 거리 측정 결과 반환 (틸트 보정 적용).

        성공:
            {"ts_ms": <int>, "distance_mm": <int>, "quality": <float>, "status": "OK"}
        센서 오류:
            {"ts_ms": <int>, "distance_mm": null, "quality": null, "status": "SENSOR_UNAVAILABLE"}
        틸트 경고 (>15°):
            {"ts_ms": <int>, "distance_mm": <int>, "quality": <float>, "status": "TILT_WARNING"}
        """
        return await poller.get_latest()

    @app.get("/sensor/tilt")
    async def get_tilt():
        """
        MPU6050 틸트 상태 반환.

        MPU6050 연결:
            {"tilt_deg": <float>, "status": "OK"|"TILT_WARNING"}
        MPU6050 미연결:
            {"tilt_deg": 0.0, "status": "MPU6050_UNAVAILABLE"}
        """
        if tilt_poller is None:
            return {"tilt_deg": 0.0, "status": "MPU6050_UNAVAILABLE"}
        tilt_deg, available = await tilt_poller.get_tilt()
        if not available:
            return {"tilt_deg": 0.0, "status": "MPU6050_UNAVAILABLE"}
        status = "TILT_WARNING" if abs(tilt_deg) > TILT_WARNING_DEG else "OK"
        return {"tilt_deg": round(tilt_deg, 2), "status": status}

    @app.get("/health")
    async def health():
        data = await poller.get_latest()
        tilt_status = "MPU6050_UNAVAILABLE"
        if tilt_poller is not None:
            _, available = await tilt_poller.get_tilt()
            tilt_status = "OK" if available else "MPU6050_UNAVAILABLE"
        return {
            "status": "ok",
            "sensor_status": data.get("status"),
            "tilt_status": tilt_status,
        }

    return app


# ---------------------------------------------------------------------------
# 엔트리포인트
# ---------------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(description="HC-SR04 RPi4 센서 HTTP 서버")
    parser.add_argument("--host", default="0.0.0.0", help="바인딩 호스트 (기본: 0.0.0.0)")
    parser.add_argument("--port", type=int, default=8001, help="포트 (기본: 8001)")
    parser.add_argument(
        "--mock",
        action="store_true",
        help="실제 GPIO 없이 Mock 센서로 실행 (개발/테스트용)",
    )
    parser.add_argument(
        "--mock-tilt-deg",
        type=float,
        default=None,
        help="Mock 틸트 각도 (기본: None=실제 MPU6050 시도)",
    )
    args = parser.parse_args()

    # --- 거리 센서 ---
    if args.mock:
        log.info("Mock 모드 — 실제 GPIO 미사용 (base=1500mm, noise=8mm)")
        sensor = _MockSensor(base_mm=1500.0, noise_mm=8.0)
    else:
        log.info("RPi4 GPIO 모드 — TRIG=%d, ECHO=%d", DIST_TRIG, DIST_ECHO)
        try:
            sensor = _make_real_sensor()
        except Exception as exc:
            log.error("GPIO 초기화 실패: %s", exc)
            log.error("pigpiod가 실행 중인지 확인: sudo systemctl start pigpiod")
            log.error("Mock 모드로 재실행: python3 sensor_server.py --mock")
            sys.exit(1)

    # --- 틸트 센서 ---
    tilt_poller: Optional[TiltPoller] = None
    if args.mock_tilt_deg is not None:
        # 명시적 mock 틸트 — 캘리브레이션 스킵 (mock 값이 곧 운용 틸트)
        log.info("Mock 틸트 모드 — 고정 %.1f°", args.mock_tilt_deg)
        tilt_poller = TiltPoller(_MockTiltSensor(tilt_deg=args.mock_tilt_deg), skip_calibration=True)
    elif args.mock:
        # --mock만 지정 시 틸트도 0°로 자동 mock
        log.info("Mock 틸트 모드 — 고정 0.0°")
        tilt_poller = TiltPoller(_MockTiltSensor(tilt_deg=0.0), skip_calibration=True)
    else:
        # 실제 MPU6050 시도
        try:
            real_tilt = _RealTiltSensor()
            tilt_poller = TiltPoller(real_tilt)
            log.info("MPU6050 틸트 센서 초기화 성공 (addr=0x%02X)", MPU6050_ADDR)
        except Exception as exc:
            log.warning("MPU6050 초기화 실패: %s — 틸트 보정 없이 동작", exc)
            tilt_poller = None

    poller = SensorPoller(sensor, tilt_poller=tilt_poller)
    app = build_app(poller, tilt_poller=tilt_poller)

    try:
        import uvicorn
    except ImportError:
        log.error("uvicorn not installed. Run: pip3 install uvicorn[standard]")
        sys.exit(1)

    log.info("Sensor server listening on http://%s:%d", args.host, args.port)
    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
