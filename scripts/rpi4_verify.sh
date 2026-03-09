#!/bin/bash
# =============================================================================
# RPi4 Track S 통합 검증 스크립트
# =============================================================================
# Phase S-3 ~ S-6 자동 검증
# 사전 조건: rpi4_setup.sh 실행 완료, 포트 8000/8001 비사용 상태
# 실행: bash scripts/rpi4_verify.sh
# =============================================================================

set -e

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_DIR"

PASS_COUNT=0
FAIL_COUNT=0
TOTAL=0

pass() { PASS_COUNT=$((PASS_COUNT + 1)); TOTAL=$((TOTAL + 1)); echo "  [PASS] $1"; }
fail() { FAIL_COUNT=$((FAIL_COUNT + 1)); TOTAL=$((TOTAL + 1)); echo "  [FAIL] $1"; }

echo "=========================================="
echo " Track S 통합 검증 시작"
echo "=========================================="

# ==========================================================================
# Phase S-3: sensor_server.py Mock 모드
# ==========================================================================
echo ""
echo "--- Phase S-3: Mock 센서 서버 테스트 ---"

# S-3a: Mock 기본 모드 (틸트 0°)
echo ""
echo "[S-3a] Mock 기본 모드 (tilt=0°)"
python3 scripts/sensor_server.py --mock --port 8001 &
SENSOR_PID=$!
sleep 2

# Health check
HEALTH=$(curl -s http://localhost:8001/health 2>/dev/null || echo "CURL_FAIL")
if echo "$HEALTH" | python3 -c "import sys,json; d=json.load(sys.stdin); assert d['status']=='ok'" 2>/dev/null; then
    pass "S3-2 Health check OK"
else
    fail "S3-2 Health check — $HEALTH"
fi

# Distance check
DIST=$(curl -s http://localhost:8001/sensor/distance 2>/dev/null || echo "CURL_FAIL")
DIST_MM=$(echo "$DIST" | python3 -c "import sys,json; print(json.load(sys.stdin).get('distance_mm',0))" 2>/dev/null || echo "0")
DIST_STATUS=$(echo "$DIST" | python3 -c "import sys,json; print(json.load(sys.stdin).get('status',''))" 2>/dev/null || echo "")
if [ "$DIST_STATUS" = "OK" ] && [ "$DIST_MM" -gt 1400 ] 2>/dev/null && [ "$DIST_MM" -lt 1600 ] 2>/dev/null; then
    pass "S3-3 Distance: ${DIST_MM}mm, status=OK"
else
    fail "S3-3 Distance — $DIST"
fi

# Tilt check (0°)
TILT=$(curl -s http://localhost:8001/sensor/tilt 2>/dev/null || echo "CURL_FAIL")
TILT_DEG=$(echo "$TILT" | python3 -c "import sys,json; print(json.load(sys.stdin).get('tilt_deg',999))" 2>/dev/null || echo "999")
TILT_STATUS=$(echo "$TILT" | python3 -c "import sys,json; print(json.load(sys.stdin).get('status',''))" 2>/dev/null || echo "")
if [ "$TILT_STATUS" = "OK" ]; then
    pass "S3-4 Tilt: ${TILT_DEG}°, status=OK"
else
    fail "S3-4 Tilt — $TILT"
fi

kill $SENSOR_PID 2>/dev/null; wait $SENSOR_PID 2>/dev/null || true
sleep 1

# S-3b: Mock 틸트 5°
echo ""
echo "[S-3b] Mock 틸트 5°"
python3 scripts/sensor_server.py --mock --mock-tilt-deg 5.0 --port 8001 &
SENSOR_PID=$!
sleep 2

DIST5=$(curl -s http://localhost:8001/sensor/distance 2>/dev/null || echo "CURL_FAIL")
DIST5_MM=$(echo "$DIST5" | python3 -c "import sys,json; print(json.load(sys.stdin).get('distance_mm',0))" 2>/dev/null || echo "0")
# cos(5°) ≈ 0.9962, 1500 × 0.9962 ≈ 1494 (±noise)
if [ "$DIST5_MM" -gt 1380 ] 2>/dev/null && [ "$DIST5_MM" -lt 1550 ] 2>/dev/null; then
    pass "S3-5 Tilt 5° distance: ${DIST5_MM}mm (cos보정 적용)"
else
    fail "S3-5 Tilt 5° distance — $DIST5"
fi

TILT5=$(curl -s http://localhost:8001/sensor/tilt 2>/dev/null || echo "CURL_FAIL")
TILT5_DEG=$(echo "$TILT5" | python3 -c "import sys,json; print(json.load(sys.stdin).get('tilt_deg',999))" 2>/dev/null || echo "999")
if echo "$TILT5_DEG" | python3 -c "import sys; v=float(sys.stdin.read()); assert 4.5<=v<=5.5" 2>/dev/null; then
    pass "S3-5 Tilt 5° angle: ${TILT5_DEG}°"
else
    fail "S3-5 Tilt 5° angle — $TILT5"
fi

kill $SENSOR_PID 2>/dev/null; wait $SENSOR_PID 2>/dev/null || true
sleep 1

# S-3c: Mock 틸트 20° (TILT_WARNING)
echo ""
echo "[S-3c] Mock 틸트 20° (TILT_WARNING 확인)"
python3 scripts/sensor_server.py --mock --mock-tilt-deg 20.0 --port 8001 &
SENSOR_PID=$!
sleep 2

DIST20=$(curl -s http://localhost:8001/sensor/distance 2>/dev/null || echo "CURL_FAIL")
DIST20_STATUS=$(echo "$DIST20" | python3 -c "import sys,json; print(json.load(sys.stdin).get('status',''))" 2>/dev/null || echo "")
DIST20_MM=$(echo "$DIST20" | python3 -c "import sys,json; print(json.load(sys.stdin).get('distance_mm',0))" 2>/dev/null || echo "0")
if [ "$DIST20_STATUS" = "TILT_WARNING" ]; then
    pass "S3-6 Tilt 20° status: TILT_WARNING, distance: ${DIST20_MM}mm"
else
    fail "S3-6 Tilt 20° status — expected TILT_WARNING, got $DIST20_STATUS"
fi

# S-3d: 연속 10회 폴링
echo ""
echo "[S-3d] 연속 10회 폴링 안정성"
POLL_OK=0
for i in $(seq 1 10); do
    R=$(curl -s http://localhost:8001/sensor/distance 2>/dev/null || echo "CURL_FAIL")
    S=$(echo "$R" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('status',''))" 2>/dev/null || echo "")
    D=$(echo "$R" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('distance_mm',0))" 2>/dev/null || echo "0")
    if [ "$S" = "TILT_WARNING" ] || [ "$S" = "OK" ]; then
        POLL_OK=$((POLL_OK + 1))
    fi
    sleep 0.12
done
if [ "$POLL_OK" -eq 10 ]; then
    pass "S3-7 연속 10회 폴링: ${POLL_OK}/10 정상"
else
    fail "S3-7 연속 10회 폴링: ${POLL_OK}/10"
fi

kill $SENSOR_PID 2>/dev/null; wait $SENSOR_PID 2>/dev/null || true
sleep 1

# ==========================================================================
# Phase S-4: contract_api 서버
# ==========================================================================
echo ""
echo "--- Phase S-4: contract_api 서버 테스트 ---"

python3 -m uvicorn contract_api.main:app --host 0.0.0.0 --port 8000 &
API_PID=$!
sleep 3

# Health check
API_HEALTH=$(curl -s http://localhost:8000/healthz 2>/dev/null || echo "CURL_FAIL")
if echo "$API_HEALTH" | python3 -c "import sys,json; d=json.load(sys.stdin); assert d['status']=='ok'" 2>/dev/null; then
    pass "S4-1 API 서버 health OK"
else
    fail "S4-1 API 서버 health — $API_HEALTH"
fi

# Measure API 호출
API_RESP=$(curl -s -X POST http://localhost:8000/api/v1/contracts/body-scale/measure \
  -H "Content-Type: application/json" \
  -d '{
    "contract_version": "v1",
    "sensor_state": {
      "ts_ms": 1234567890,
      "distance_mm": 1500,
      "quality": 1.0,
      "status": "OK"
    },
    "alignment_front": {
      "head_y_ratio": 0.25,
      "foot_y_ratio": 0.95,
      "body_span_ratio": 0.55,
      "pixel_height_px": 530,
      "shoulder_width_px": 180,
      "waist_width_px": 140,
      "stable_pass_count": 15,
      "ref_height_cm": 175
    }
  }' 2>/dev/null || echo "CURL_FAIL")
API_CODE=$(echo "$API_RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('code',''))" 2>/dev/null || echo "")
if [ "$API_CODE" = "OK" ]; then
    pass "S4-2 Measure API 200 OK"
else
    fail "S4-2 Measure API — $API_CODE"
fi

kill $API_PID 2>/dev/null; wait $API_PID 2>/dev/null || true
sleep 1

# pytest
echo ""
echo "[S4-3] pytest 실행"
PYTEST_RESULT=$(python3 -m pytest contract_api/tests -q 2>&1)
PYTEST_PASSED=$(echo "$PYTEST_RESULT" | grep -oP '\d+ passed' | head -1 || echo "0 passed")
if echo "$PYTEST_PASSED" | grep -q "50 passed"; then
    pass "S4-3 pytest: $PYTEST_PASSED"
else
    fail "S4-3 pytest: $PYTEST_RESULT"
fi

# ==========================================================================
# 결과 요약
# ==========================================================================
echo ""
echo "=========================================="
echo " Track S 검증 결과"
echo "=========================================="
echo " PASS: $PASS_COUNT / $TOTAL"
echo " FAIL: $FAIL_COUNT / $TOTAL"
echo "=========================================="

if [ "$FAIL_COUNT" -eq 0 ]; then
    echo " 전체 PASS — RPi4 배포 준비 완료"
    exit 0
else
    echo " FAIL 항목 있음 — 위 로그 확인"
    exit 1
fi
