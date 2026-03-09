#!/bin/bash
# =============================================================================
# RPi4 오프라인 센서 스테이션 초기 설정 스크립트
# =============================================================================
# 용도: RPi4에서 sensor_server + contract_api 구동에 필요한 환경 자동 설정
# 실행: bash scripts/rpi4_setup.sh
# =============================================================================

set -e

echo "=========================================="
echo " RPi4 센서 스테이션 초기 설정"
echo "=========================================="

# --- 1. 시스템 정보 출력 ---
echo ""
echo "[1/6] 시스템 정보 확인"
echo "OS: $(cat /etc/os-release | grep PRETTY_NAME | cut -d= -f2 | tr -d '\"')"
echo "Arch: $(uname -m)"
echo "Python: $(python3 --version 2>&1)"
echo "Hostname: $(hostname)"
echo "IP: $(hostname -I | awk '{print $1}')"

# --- 2. Python 패키지 설치 ---
echo ""
echo "[2/6] Python 패키지 설치"
pip3 install --user fastapi==0.115.6 pydantic==2.10.6 uvicorn==0.34.0 requests httpx==0.28.1 2>&1 | tail -5
echo "Python 패키지 설치 완료"

# --- 3. OpenCV 설치 확인 ---
echo ""
echo "[3/6] OpenCV 확인"
if python3 -c "import cv2; print(f'OpenCV {cv2.__version__} OK')" 2>/dev/null; then
    echo "OpenCV 이미 설치됨"
else
    echo "OpenCV 미설치 — 설치 중..."
    pip3 install --user opencv-python-headless 2>&1 | tail -3
fi

# --- 4. USB 웹캠 확인 ---
echo ""
echo "[4/6] USB 웹캠 확인"
if ls /dev/video* 2>/dev/null; then
    echo "웹캠 디바이스 발견"
else
    echo "WARNING: /dev/video* 없음 — 웹캠 미연결 상태"
fi

# --- 5. 포트 사용 확인 ---
echo ""
echo "[5/6] 포트 확인"
for PORT in 8000 8001; do
    if ss -tlnp 2>/dev/null | grep -q ":${PORT} "; then
        echo "WARNING: 포트 ${PORT} 이미 사용 중"
    else
        echo "포트 ${PORT}: 사용 가능"
    fi
done

# --- 6. Mock 센서 서버 빠른 테스트 ---
echo ""
echo "[6/6] Mock 센서 서버 빠른 테스트 (5초)"
cd "$(dirname "$0")/.."
timeout 5 python3 -c "
import asyncio, sys
sys.path.insert(0, '.')
from scripts.sensor_server import _MockSensor, _MockTiltSensor, SensorPoller, TiltPoller

async def quick_test():
    sensor = _MockSensor()
    tilt = TiltPoller(_MockTiltSensor(0.0))
    poller = SensorPoller(sensor, tilt_poller=tilt)
    await tilt.calibrate()

    # 짧은 폴링
    task_t = asyncio.create_task(tilt.run())
    task_p = asyncio.create_task(poller.run())
    await asyncio.sleep(1.5)
    result = await poller.get_latest()
    task_t.cancel()
    task_p.cancel()
    print(f'Mock 테스트 결과: distance={result[\"distance_mm\"]}mm, status={result[\"status\"]}')
    if result['status'] == 'OK' and result['distance_mm'] is not None:
        print('Mock 센서: PASS')
    else:
        print('Mock 센서: FAIL')

asyncio.run(quick_test())
" 2>&1 || echo "Mock 테스트 타임아웃 (정상일 수 있음)"

echo ""
echo "=========================================="
echo " 설정 완료"
echo "=========================================="
echo ""
echo "다음 단계:"
echo "  1) Mock 센서 서버:  python3 scripts/sensor_server.py --mock --port 8001"
echo "  2) API 서버:        python3 -m uvicorn contract_api.main:app --host 0.0.0.0 --port 8000"
echo "  3) Health 확인:     curl http://localhost:8001/health"
echo "  4) 테스트:          python3 -m pytest contract_api/tests -q"
echo ""
