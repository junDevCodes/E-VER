# RPi4 센서 스테이션 배선도 및 테스트 가이드

> 작성일: 2026-03-08 | 대상: RPi4 단독 구성 (HC-SR04 1채널)

---

## 1. 부품 목록 (BOM)

| 부품 | 수량 | 비고 |
|------|------|------|
| Raspberry Pi 4 (4GB+) | 1 | Raspberry Pi OS 64-bit |
| HC-SR04 초음파 센서 | 1 | 5V 동작, 범위 2~400cm, 카메라 높이(~120cm)에 설치 |
| 1kΩ 저항 | 3 | ECHO 전압분배기: R1=1kΩ, R2=1kΩ+1kΩ 직렬(=2kΩ) |
| USB 웹캠 | 1 | 720p/1080p, UVC 호환 |
| 5V 3A USB-C 전원 | 1 | RPi4 공식 전원 |
| 브레드보드 + 점퍼선 | 1세트 | 프로토타입용 |
| (옵션) HDMI 모니터 | 1 | 매장 키오스크 |
| MPU6050 6축 IMU 모듈 | 1 | I2C, 틸트 감지 + cos(θ) 거리 보정용 |
| (옵션) QMC5883L 지자기센서 | 1 | I2C, 설치 방향 확인용 |

### 센서 1개로 충분한 이유

- HC-SR04 빔 원추 15° → 150cm 거리에서 빔 직경 ~39cm → 부위별 깊이 구분 불가
- 어깨/허리 둘레 추정은 Depth Anything V2 모델이 pixel 단위로 처리
- 센서 역할은 **사용자가 마킹 위치(150cm)에 서 있는지 거리 확인** 뿐

---

## 2. 배선도

### 2-1. 전체 시스템 구성

```
                    ┌──────────────────────────────────────┐
                    │          Raspberry Pi 4               │
                    │                                      │
  ┌─────────┐      │  [5V]──Pin 2 ──────┐                  │
  │ USB     │ USB  │  [GND]─Pin 6 ─────┐│                  │
  │ 웹캠    │──────│                    ││                  │
  └─────────┘      │  GPIO23─Pin 16 ─TRIG─┤─ HC-SR04       │
                    │  GPIO24─Pin 18 ─ECHO─┘  (높이 ~120cm) │
                    │                                      │
                    │  [HDMI]────── 모니터 (옵션)            │
                    └──────────────────────────────────────┘
```

### 2-2. HC-SR04 상세 배선 (전압분배기 포함)

```
HC-SR04                             RPi4 GPIO Header
┌──────────┐                       ┌─────────────────┐
│          │                       │                 │
│  VCC  ●──┼───────────────────────┤ Pin 2  (5V)     │
│          │                       │                 │
│  TRIG ●──┼───────────────────────┤ Pin 16 (GPIO23) │
│          │                       │                 │
│  ECHO ●──┼──┐                    │                 │
│          │  │                    │                 │
│  GND  ●──┼──┼────────────────────┤ Pin 6  (GND)    │
│          │  │                    │                 │
└──────────┘  │                    │                 │
              │                    │                 │
              ├──[R1 1kΩ]──┬───────┤ Pin 18 (GPIO24) │
              │             │       │                 │
              │     [R2a 1kΩ]      │                 │
              │             │       │                 │
              │     [R2b 1kΩ]      │                 │
              │             │       │                 │
              │            GND─────┤ Pin 6  (GND)    │
              │                    │                 │
              │                    └─────────────────┘

회로 설명:
  ECHO(5V) ──→ R1(1kΩ) ──┬──→ GPIO24 (3.3V 안전)
                          │
                    R2a(1kΩ)  ┐
                          │    ├ 직렬 = 2kΩ
                    R2b(1kΩ)  ┘
                          │
                         GND

  출력전압 = 5V × 2kΩ/(1kΩ+2kΩ) = 3.33V
  ※ 2.2kΩ 사용 불가 — 출력 3.44V로 GPIO 3.3V 초과, 손상 위험
```

**주의: ECHO 핀에 전압분배기를 반드시 연결해야 합니다. HC-SR04 ECHO 출력은 5V이고 RPi4 GPIO는 3.3V 내성입니다. 직결 시 GPIO 손상 위험.**

### 2-2b. MPU6050 틸트 센서 배선 (I2C)

```
MPU6050                             RPi4 GPIO Header
┌──────────┐                       ┌─────────────────┐
│          │                       │                 │
│  VCC  ●──┼───────────────────────┤ Pin 1  (3.3V)   │
│          │                       │                 │
│  GND  ●──┼───────────────────────┤ Pin 9  (GND)    │
│          │                       │                 │
│  SDA  ●──┼───────────────────────┤ Pin 3  (GPIO2)  │  ← I2C SDA
│          │                       │                 │
│  SCL  ●──┼───────────────────────┤ Pin 5  (GPIO3)  │  ← I2C SCL
│          │                       │                 │
└──────────┘                       └─────────────────┘

I2C 주소: 0x68 (기본)
용도: 센서 설치 틸트(pitch) 감지 → cos(θ) 거리 보정
  - 5° 틸트 → 150cm에서 -0.6cm 오차 보정
  - 10° 틸트 → -2.3cm 오차 보정
  - >15° 틸트 → TILT_WARNING 상태 반환

※ MPU6050 미연결 시 보정 없이(cos(0°)=1) 기존과 동일하게 동작
```

### 2-3. RPi4 40핀 GPIO 헤더 핀맵 (사용 핀 표시)

```
                RPi4 GPIO Header (위에서 본 모습)
                ┌─────────────────────────────────────┐
  3.3V ← MPU VCC │ (1)  ●  ●  (2)  │ 5V  ← HC-SR04 VCC
  GPIO2 ← MPU SDA │ (3)  ●  ●  (4)  │ 5V
  GPIO3 ← MPU SCL │ (5)  ●  ●  (6)  │ GND ← HC-SR04 GND + 분배기 GND
        GPIO4   │ (7)  ●  ●  (8)  │ GPIO14
  GND ← MPU GND │ (9)  ●  ●  (10) │ GPIO15
        GPIO17  │ (11) ●  ●  (12) │ GPIO18
        GPIO27  │ (13) ●  ●  (14) │ GND
        GPIO22  │ (15) ●  ●  (16) │ GPIO23 → HC-SR04 TRIG
          3.3V  │ (17) ●  ●  (18) │ GPIO24 ← HC-SR04 ECHO (분배기 경유)
        GPIO10  │ (19) ●  ●  (20) │ GND
        GPIO9   │ (21) ●  ●  (22) │ GPIO25
        GPIO11  │ (23) ●  ●  (24) │ GPIO8
          GND   │ (25) ●  ●  (26) │ GPIO7
        GPIO0   │ (27) ●  ●  (28) │ GPIO1
        GPIO5   │ (29) ●  ●  (30) │ GND
        GPIO6   │ (31) ●  ●  (32) │ GPIO12
        GPIO13  │ (33) ●  ●  (34) │ GND
        GPIO19  │ (35) ●  ●  (36) │ GPIO16
        GPIO26  │ (37) ●  ●  (38) │ GPIO20
          GND   │ (39) ●  ●  (40) │ GPIO21
                └─────────────────────────────────────┘

사용 핀 요약 (7핀 사용):
  Pin 1  : 3.3V   → MPU6050 VCC
  Pin 2  : 5V     → HC-SR04 VCC
  Pin 3  : GPIO2  → MPU6050 SDA (I2C)
  Pin 5  : GPIO3  → MPU6050 SCL (I2C)
  Pin 6  : GND    → HC-SR04 GND + 전압분배기 GND
  Pin 9  : GND    → MPU6050 GND
  Pin 16 : GPIO23 → HC-SR04 TRIG (출력)
  Pin 18 : GPIO24 ← HC-SR04 ECHO (입력, 전압분배기 경유)
```

### 2-4. 매장 스테이션 물리 설치 배치

```
        ┌──── 벽면 또는 스탠드 ────┐
        │                         │
        │  [HC-SR04] ← 높이 120cm │  ← 카메라와 같은 높이, 센서 정면이 사용자 향함
        │  [USB 웹캠] ← 높이 120cm│  ← HC-SR04 바로 옆 또는 위/아래 5cm 이내
        │                         │
        │  [RPi4 본체] ← 뒤쪽 고정│
        │                         │
        └─────────────────────────┘
                    │
                 150cm
                    │
              ┌───────────┐
              │  바닥 마킹  │ ← 사용자 서는 위치
              └───────────┘

설치 주의:
  - HC-SR04와 웹캠은 같은 높이(~120cm)에 나란히 설치
  - 센서 빔 원추(15°) 안에 벽/가구 등 장애물 없어야 함
  - 바닥 마킹은 테이프 등으로 명확히 표시
```

---

## 3. RPi4 초기 설정

### 3-1. OS 및 패키지 설치

```bash
# 1) Raspberry Pi OS 64-bit (Bookworm) 설치 후 SSH 접속
ssh pi@raspberrypi.local

# 2) 시스템 업데이트
sudo apt update && sudo apt upgrade -y

# 3) pigpio 데몬 설치 및 활성화 (DMA 기반 μs 정밀 타이밍)
sudo apt install -y pigpio python3-pigpio python3-gpiozero
sudo systemctl enable pigpiod
sudo systemctl start pigpiod

# 4) Python 패키지 설치
pip3 install fastapi uvicorn[standard] requests smbus2
```

### 3-2. 프로젝트 파일 전송

```bash
# 개발 PC에서 RPi4로 전송
scp -r scripts/ pi@raspberrypi.local:~/sensor-station/
scp -r contract_api/ pi@raspberrypi.local:~/sensor-station/
```

---

## 4. 테스트 가이드

### Phase 1: 배선 검증 (전원 OFF 상태)

> 전원 연결 전 반드시 수행

- [ ] **T1-1** RPi4 전원 OFF 상태에서 배선 육안 검사
- [ ] **T1-2** HC-SR04 VCC → Pin 2 (5V) 연결 확인
- [ ] **T1-3** HC-SR04 GND → Pin 6 (GND) 연결 확인
- [ ] **T1-4** HC-SR04 TRIG → Pin 16 (GPIO23) 직결 확인
- [ ] **T1-5** HC-SR04 ECHO → R1(1kΩ) → Pin 18(GPIO24) + R2a(1kΩ)+R2b(1kΩ)직렬 → GND 확인
- [ ] **T1-6** 전압분배기 저항값 멀티미터 확인: R1=1kΩ(±5%), R2=2kΩ(±5%, 1kΩ×2 직렬)
- [ ] **T1-7** ECHO↔TRIG 합선 없음 확인
- [ ] **T1-8** MPU6050 VCC → Pin 1 (3.3V) 연결 확인
- [ ] **T1-9** MPU6050 GND → Pin 9 (GND) 연결 확인
- [ ] **T1-10** MPU6050 SDA → Pin 3 (GPIO2) 연결 확인
- [ ] **T1-11** MPU6050 SCL → Pin 5 (GPIO3) 연결 확인
- [ ] **T1-12** USB 웹캠 물리 연결 확인

```
판정: 전체 PASS → Phase 2 진행
      1건이라도 FAIL → 배선 수정 후 재검사
```

### Phase 2: 전원 ON + GPIO 기본 동작

```bash
# RPi4 전원 ON 후 SSH 접속
ssh pi@raspberrypi.local
```

- [ ] **T2-1** pigpiod 데몬 실행 확인

```bash
sudo systemctl status pigpiod
# Active: active (running) 확인
```

- [ ] **T2-2** GPIO 핀 상태 확인

```bash
pigs mg 23   # GPIO23 → 1 (OUTPUT) 확인
pigs mg 24   # GPIO24 → 0 (INPUT)  확인
```

- [ ] **T2-3** 전압분배기 출력 전압 측정 (멀티미터, 옵션)

```
ECHO 미동작 시: 0V (정상)
물체 반사 시:   최대 3.3V (정상)
3.3V 초과:     저항값 오류 → 즉시 전원 차단 후 배선 수정
```

- [ ] **T2-4** MPU6050 I2C 감지 확인

```bash
i2cdetect -y 1
# 0x68 위치에 68 표시 확인 (MPU6050)
```

- [ ] **T2-5** USB 웹캠 인식 확인

```bash
ls /dev/video*
# /dev/video0 (정상)
```

```
판정: T2-1 ~ T2-5 전체 PASS → Phase 3 진행
```

### Phase 3: Mock 모드 소프트웨어 테스트

> 실제 센서 배선 없이도 수행 가능 (개발 PC에서도 OK)

- [ ] **T3-1** Mock 모드 서버 기동

```bash
cd ~/sensor-station
python3 scripts/sensor_server.py --mock --port 8001

# 기대 출력:
# ... [INFO] Mock 모드 — 실제 GPIO 미사용 (base=1500mm, noise=8mm)
# ... [INFO] Sensor server listening on http://0.0.0.0:8001
```

- [ ] **T3-2** Health 엔드포인트 확인

```bash
curl http://localhost:8001/health
# 기대: {"status":"ok","sensor_status":"OK"}
```

- [ ] **T3-3** Distance 엔드포인트 확인

```bash
curl http://localhost:8001/sensor/distance
# 기대: {"ts_ms":...,"distance_mm":~1500,"quality":1.0,"status":"OK"}
```

- [ ] **T3-4** 연속 10회 조회 안정성

```bash
for i in $(seq 1 10); do
  curl -s http://localhost:8001/sensor/distance | python3 -c \
    "import sys,json; d=json.load(sys.stdin); print(f'{i:>2}: {d[\"distance_mm\"]}mm  q={d[\"quality\"]}  s={d[\"status\"]}')"
  sleep 0.12
done
# 기대: 10회 모두 status=OK, distance_mm 1480~1520 범위
```

- [ ] **T3-5** Mock 틸트 0° — 보정 없음 확인

```bash
curl http://localhost:8001/sensor/tilt
# 기대: {"tilt_deg": 0.0, "status": "OK"}
```

- [ ] **T3-6** Mock 틸트 5° — cos(θ) 보정 확인

```bash
# 서버 재시작: python3 scripts/sensor_server.py --mock --mock-tilt-deg 5.0 --port 8001
curl http://localhost:8001/sensor/tilt
# 기대: {"tilt_deg": 5.0, "status": "OK"}
curl http://localhost:8001/sensor/distance
# 기대: distance_mm ≈ 1494 (1500 × cos(5°) = 1494.3)
```

- [ ] **T3-7** Mock 틸트 20° — TILT_WARNING 확인

```bash
# 서버 재시작: python3 scripts/sensor_server.py --mock --mock-tilt-deg 20.0 --port 8001
curl http://localhost:8001/sensor/tilt
# 기대: {"tilt_deg": 20.0, "status": "TILT_WARNING"}
curl http://localhost:8001/sensor/distance
# 기대: status: "TILT_WARNING"
```

- [ ] **T3-8** Mock 벤치마크 실행

```bash
python3 scripts/hcsr04_benchmark.py \
  --target-mm 1500 --samples 30 \
  --sensor-url http://localhost:8001

# 기대: standard (±20mm) PASS
```

```
판정: T3-1 ~ T3-8 전체 PASS → Phase 4 진행
```

### Phase 4: 실제 GPIO 센서 테스트

> RPi4에 HC-SR04 배선 완료 후 수행

- [ ] **T4-1** 실제 GPIO 모드 서버 기동

```bash
python3 scripts/sensor_server.py --port 8001

# 기대 출력:
# ... [INFO] RPi4 GPIO 모드 — TRIG=23, ECHO=24
# ... [INFO] Sensor server listening on http://0.0.0.0:8001
```

- [ ] **T4-2** 정지 물체 거리 측정

```bash
# 센서 앞 50cm에 평면 물체(책, 상자) 배치
curl http://localhost:8001/sensor/distance
# 기대: distance_mm ≈ 500 (±20mm)

# 센서 앞 150cm에 평면 물체 배치
curl http://localhost:8001/sensor/distance
# 기대: distance_mm ≈ 1500 (±20mm)
```

- [ ] **T4-3** 사람 서기 테스트

```bash
# 바닥 150cm 마킹 위치에 사람이 서서 측정
curl http://localhost:8001/sensor/distance
# 기대: distance_mm ≈ 1500 (±30mm, 체형 영향)
```

- [ ] **T4-4** 실제 벤치마크 (30회, 150cm)

```bash
python3 scripts/hcsr04_benchmark.py \
  --target-mm 1500 --samples 30 \
  --sensor-url http://localhost:8001

# 합격: standard (±20mm) PASS 필수
```

- [ ] **T4-5** 다중 거리 벤치마크

```bash
# 100cm
python3 scripts/hcsr04_benchmark.py --target-mm 1000 --samples 20
# 200cm
python3 scripts/hcsr04_benchmark.py --target-mm 2000 --samples 20
# 300cm (최대 운영 거리)
python3 scripts/hcsr04_benchmark.py --target-mm 3000 --samples 20
```

```
판정: standard(±20mm) PASS at 150cm → Phase 5 진행
      FAIL → 센서 각도 조정, 장애물 제거 후 재측정
```

### Phase 5: 통합 테스트 (센서 + 웹캠 + FastAPI)

- [ ] **T5-1** 센서 서버 + 백엔드 동시 기동

```bash
# 터미널 1: 센서 서버
python3 scripts/sensor_server.py --port 8001 &

# 터미널 2: FastAPI 백엔드
uvicorn contract_api.main:app --host 0.0.0.0 --port 8000 --reload
```

- [ ] **T5-2** 센서→백엔드 연동 확인

```bash
curl -X POST http://localhost:8000/api/v1/contracts/body-scale/measure \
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
  }'
# 기대: 200 OK + 측정 결과
```

- [ ] **T5-3** 웹캠 프레임 캡처 확인

```bash
python3 -c "
import cv2
cap = cv2.VideoCapture(0)
ret, frame = cap.read()
print(f'Capture: {ret}, Shape: {frame.shape if ret else \"N/A\"}')
cap.release()
"
# 기대: Capture: True, Shape: (720, 1280, 3)
```

- [ ] **T5-4** 프론트엔드 브라우저 접속

```bash
cd ~/sensor-station/webcam-baseline && npx serve . -l 3000
# 브라우저: http://raspberrypi.local:3000
```

```
판정: T5-1 ~ T5-4 PASS → 센서 스테이션 프로토타입 완료
```

### Phase 6: 안정성 테스트 (장시간)

- [ ] **T6-1** 1시간 연속 폴링

```bash
python3 scripts/hcsr04_benchmark.py \
  --target-mm 1500 --samples 36000 --interval-ms 100 \
  --sensor-url http://localhost:8001

# 확인: 실패(None) < 1%, quality 0.5 이하 < 5%
```

- [ ] **T6-2** 센서 분리/재연결 복구

```bash
# 서버 가동 중 HC-SR04 점퍼 분리
curl http://localhost:8001/sensor/distance
# 기대: "SENSOR_UNAVAILABLE"

# 재연결 후
curl http://localhost:8001/sensor/distance
# 기대: 수 초 내 "OK" 복구
```

- [ ] **T6-3** systemd 서비스 등록 + 재부팅 자동 복구

```bash
sudo tee /etc/systemd/system/sensor-server.service << 'EOF'
[Unit]
Description=HC-SR04 Sensor Server
After=pigpiod.service network.target

[Service]
Type=simple
User=pi
WorkingDirectory=/home/pi/sensor-station
ExecStart=/usr/bin/python3 scripts/sensor_server.py --port 8001
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable sensor-server
sudo systemctl start sensor-server

# 재부팅 후 확인
sudo reboot
# (재부팅 후)
curl http://localhost:8001/health
# 기대: {"status":"ok","sensor_status":"OK"}
```

---

## 5. 트러블슈팅

| 증상 | 원인 | 해결 |
|------|------|------|
| `GPIO 초기화 실패` | pigpiod 미실행 | `sudo systemctl start pigpiod` |
| `distance_mm: null` 지속 | 배선 불량 or 센서 고장 | Phase 1 배선 재검사, 센서 교체 |
| 측정값 0mm 고정 | ECHO 배선 단선 | 전압분배기 연결 확인 |
| 측정값 불안정 (±50mm+) | 전원 노이즈/진동 | 센서 고정, 별도 5V 전원 |
| `SENSOR_UNAVAILABLE` 간헐 | 접촉 불량 | 점퍼선 교체, 납땜 |
| 웹캠 `/dev/video0` 없음 | USB 전력 부족 | USB 3.0 포트, 외부 허브 |
| 서버 즉시 종료 | 포트 충돌 | `--port 8002` 사용 |

### HC-SR04 측정 오차 줄이기

1. 센서를 브래킷으로 단단히 고정 (진동 = 노이즈)
2. 센서 정면이 사용자를 향하도록 (±7.5° 이내)
3. 빔 원추(15°, 150cm에서 ~39cm) 안에 장애물 없어야 함
4. 옷보다 평면 보드가 반사 잘 됨 (보정 시 참고)

---

## 6. 핀 배정 요약

```
┌──────────────────────────────────────────────┐
│ 기능          │ BCM │ 물리핀 │ 방향 │ 비고  │
├───────────────┼─────┼────────┼──────┼───────┤
│ HC-SR04 TRIG  │ 23  │ 16     │ OUT  │ 직결  │
│ HC-SR04 ECHO  │ 24  │ 18     │ IN   │ 분배기│
│ MPU6050 SDA   │ 2   │ 3      │ I2C  │ 0x68  │
│ MPU6050 SCL   │ 3   │ 5      │ I2C  │ 0x68  │
│ 5V 전원       │ -   │ 2      │ PWR  │ HC-SR04│
│ 3.3V 전원     │ -   │ 1      │ PWR  │ MPU6050│
│ GND           │ -   │ 6      │ GND  │ HC-SR04│
│ GND           │ -   │ 9      │ GND  │ MPU6050│
└──────────────────────────────────────────────┘

총 사용 핀: 8개 (3.3V, 5V, GND×2, GPIO2, GPIO3, GPIO23, GPIO24)
```

---

## 7. 테스트 결과 기록 템플릿

```
날짜: ____-__-__
테스터: ________
RPi4: Model B ___GB / OS: ___________

Phase 1 배선:      [ ] PASS  [ ] FAIL (항목: ___)
Phase 2 GPIO:      [ ] PASS  [ ] FAIL (항목: ___)
Phase 3 Mock:      [ ] PASS  [ ] FAIL (항목: ___)
Phase 4 실제 센서: [ ] PASS  [ ] FAIL (항목: ___)
Phase 5 통합:      [ ] PASS  [ ] FAIL (항목: ___)
Phase 6 안정성:    [ ] PASS  [ ] FAIL (항목: ___)

벤치마크 (150cm, 30회):
  MAE=___mm  MaxErr=___mm  Bias=___mm
  premium(±10mm)=___  standard(±20mm)=___

비고:
```
