# 오프라인 센서 스테이션 기능 기획서

> **문서 버전**: 0.1 (초안)
> **최종 갱신**: 2026-03-11
> **프로젝트**: AutoFit v2 WebAR — Track S (오프라인 모드)
> **관련 문서**: `FINAL_PLANNING_DOCUMENT.md`, `TECH_STACK_AND_ARCHITECTURE.md`, `REQUIREMENTS_SPECIFICATION.md`

---

## 1. 개요

### 1.1 목적

RPi4 + 센서(HC-SR04, MPU6050)를 활용한 오프라인 센서 스테이션을 구축하여,
매장 환경에서 **Premium 등급(±1cm)** 신체 측정을 가능하게 한다.

온라인 모드(Track W: 브라우저 웹캠 단독)는 Standard 등급(±2cm)이 한계이며,
초음파 거리 센서를 통한 정밀 거리 측정으로 핵심 항목 MAE ≤ 1.0cm 달성을 목표로 한다.

### 1.2 배경

AutoFit v2는 이중 트랙으로 운영된다:

| 트랙 | 환경 | 측정 방식 | 정확도 등급 |
|------|------|----------|-----------|
| **Track W (온라인)** | 브라우저 웹캠 | `silhouette_bmi` + `keypoint`/`user_input` 폴백 (Depth는 P2 선택) | Standard (±2cm) |
| **Track S (오프라인)** | RPi4 센서 스테이션 | HC-SR04 거리 + MPU6050 틸트 보정 | Premium (±1cm) |

> Track W의 현재 mainline MVP는 웹캠 단독 `standard/estimate` 경로이며, Depth Anything 기반 premium 경로는 P2 이후 선택 기능으로 분리한다.

### 1.3 핵심 목표

- RPi4 기반 센서 스테이션 프로토타입 완성
- HC-SR04 거리 측정 정밀도 ±20mm 이내 확인
- MPU6050 틸트 감지 + cos(theta) 거리 보정 실측 검증
- 브라우저 클라이언트 → RPi4 센서 서버 네트워크 통합
- Premium 등급 (핵심 항목 MAE ≤ 1.0cm) GT 벤치마크 달성

---

## 2. 하드웨어 구성

### 2.1 BOM (Bill of Materials)

| # | 부품 | 모델/사양 | 수량 | 역할 | 상태 |
|---|------|----------|------|------|------|
| 1 | SBC | Raspberry Pi 4 Model B | 1 | 센서 서버 + API 서버 호스트 | 보유 |
| 2 | 초음파 센서 | HC-SR04 | 1 | 사용자-카메라 거리 측정 (2cm~4m) | 도착 |
| 3 | 6축 IMU | MPU6050 (GY-521 모듈) | 1 | 설치 틸트 감지, cos(theta) 보정 | 도착 |
| 4 | 웹캠 | USB 웹캠 (720p+) | 1 | 사용자 전신 캡처 | 보유 |
| 5 | 브레드보드 | 400홀 솔더리스 | 1 | 프로토타입 배선 | 도착 |
| 6 | 점퍼선 | M-F, M-M 혼합 | 다수 | GPIO/I2C 연결 | 도착 |
| 7 | 저항 | 1k ohm, 2k ohm (1/4W) | 각 1 | ECHO 전압분배기 (5V→3.3V) | 도착 |
| 8 | 전원 | 5V 3A USB-C 충전기 | 1 | RPi4 전원 공급 | 보유 |
| 9 | 케이블 | micro-HDMI to HDMI | 1 | 모니터 연결 (초기 설정용) | 보유 |

### 2.2 하드웨어 사양

#### HC-SR04 초음파 거리 센서

| 항목 | 사양 |
|------|------|
| 동작 전압 | 5V DC |
| 측정 범위 | 2cm ~ 400cm |
| 정밀도 | ±3mm (이상적 조건) |
| 측정 각도 | 약 15° |
| 트리거 펄스 | 10us TTL |
| 에코 출력 | 5V TTL (RPi4 GPIO는 3.3V → 전압분배기 필수) |

#### MPU6050 6축 IMU

| 항목 | 사양 |
|------|------|
| 동작 전압 | 3.3V ~ 5V (모듈 내 레귤레이터) |
| 인터페이스 | I2C (기본 주소 0x68) |
| 가속도계 범위 | ±2g / ±4g / ±8g / ±16g |
| 자이로 범위 | ±250 / ±500 / ±1000 / ±2000 deg/s |
| 용도 (본 프로젝트) | 정적 틸트(pitch) 감지 → 설치 각도 보정 |

#### Raspberry Pi 4 Model B

| 항목 | 사양 |
|------|------|
| SoC | BCM2711 (Cortex-A72, 1.8GHz 쿼드코어) |
| RAM | 2GB / 4GB / 8GB (모델에 따라) |
| GPIO | 40핀 헤더 (BCM 번호 사용) |
| I2C | Bus 1 (SDA=GPIO2, SCL=GPIO3) |
| 네트워크 | Gigabit Ethernet + WiFi 5 (2.4/5GHz) |
| 전원 | USB-C, 5V 3A 권장 |

---

## 3. 시스템 아키텍처

### 3.1 전체 구성

```
┌─────────────────────── RPi4 센서 스테이션 ────────────────────────┐
│                                                                    │
│  ┌──────────────┐     GPIO 23/24        ┌───────────────────────┐ │
│  │  HC-SR04     │ ──────────────────→   │                       │ │
│  │  (초음파)     │  (전압분배기 경유)     │   sensor_server.py    │ │
│  └──────────────┘                       │   (:8001)             │ │
│                                         │                       │ │
│  ┌──────────────┐     I2C (0x68)        │   GET /sensor/distance│ │
│  │  MPU6050     │ ──────────────────→   │   GET /sensor/tilt    │ │
│  │  (IMU)       │                       │   GET /health         │ │
│  └──────────────┘                       └───────────┬───────────┘ │
│                                                     │             │
│  ┌──────────────┐                       ┌───────────┴───────────┐ │
│  │  USB 웹캠    │                       │   contract_api        │ │
│  │  (720p+)     │                       │   (:8000)             │ │
│  └──────────────┘                       │                       │ │
│                                         │   POST .../measure    │ │
│                                         │   POST .../webcam-    │ │
│                                         │         measure       │ │
│                                         └───────────┬───────────┘ │
└─────────────────────────────────────────────────────┼─────────────┘
                                                      │ HTTP (LAN/WiFi)
                                                      ▼
┌─────────────────────── 클라이언트 (브라우저) ─────────────────────┐
│                                                                    │
│  webcam-baseline/app.js                                            │
│    1. MediaPipe BlazePose (33 키포인트, 30fps+)                    │
│    2. 품질 게이트 (kp>=0.6, motion<0.015, luma, blur)             │
│    3. 정렬 게이트 (head<=40%, foot>=85%, body_span>=50%)          │
│    4. RPi4 센서 API 호출 → 거리/틸트 데이터 취득                  │
│    5. contract_api 호출 → 신체 측정 결과 수신                     │
│    6. 결과 UI 표시 (측정값 + 사이즈 추천)                         │
│    7. (향후) AR 오버레이                                          │
│                                                                    │
└────────────────────────────────────────────────────────────────────┘
```

### 3.2 데이터 플로우

```
[측정 1회 사이클]

사용자가 카메라 앞 마킹 위치(~1.5m)에 선다
           │
           ▼
HC-SR04: 10Hz 폴링 → 중앙값 필터 (5-window) → distance_mm
           │
MPU6050: 1Hz 폴링 → 캘리브레이션 오프셋 적용 → tilt_deg
           │
           ▼
distance_corrected = distance_mm × cos(tilt_deg)
           │
           ▼
sensor_server.py → GET /sensor/distance 응답
  {ts_ms, distance_mm, quality, status}
           │
           ▼
브라우저 app.js: MediaPipe 키포인트 + 센서 거리 결합
           │
           ▼
contract_api: POST /api/v1/.../body-scale/measure
  입력: sensor_state + alignment_front + (선택) alignment_side
           │
           ▼
측정 결과: 키, 어깨 너비/둘레, 허리 너비/둘레, 상의 기장, 인심
  + accuracy_grade: "premium" / "standard" / "estimate"
  + accuracy_grade_met: true/false
  + confidence: 0.0 ~ 1.0
```

### 3.3 소프트웨어 스택

| 계층 | 기술 | 설명 |
|------|------|------|
| 센서 드라이버 | gpiozero + pigpio | HC-SR04 GPIO 제어 (DMA 정밀도) |
| IMU 드라이버 | smbus2 | MPU6050 I2C 통신 |
| 센서 서버 | FastAPI + uvicorn | HTTP REST API (:8001) |
| 측정 API | FastAPI + Pydantic | 계약 검증 + 측정 로직 (:8000) |
| 프론트엔드 | Vanilla JS + MediaPipe | 브라우저 포즈 추출 + UI |
| 깊이 추정 | Depth Anything V2 ONNX | (온라인 모드 보조) |

---

## 4. 배선도

### 4.1 GPIO 핀맵 (BCM 번호)

```
┌─────────────────────────────────────────────────────┐
│                  RPi4 GPIO 40핀 헤더                  │
│                                                       │
│  Pin 1  [3V3]  ●  ●  [5V]   Pin 2   ← HC-SR04 VCC  │
│  Pin 3  [SDA1] ●  ●  [5V]   Pin 4                   │
│  Pin 5  [SCL1] ●  ●  [GND]  Pin 6                   │
│  Pin 7         ●  ●         Pin 8                    │
│  Pin 9  [GND]  ●  ●         Pin 10                   │
│  Pin 11        ●  ●         Pin 12                   │
│  Pin 13        ●  ●         Pin 14                   │
│  Pin 15        ●  ●  [GPIO23] Pin 16  ← HC-SR04 TRIG│
│  Pin 17 [3V3]  ●  ●  [GPIO24] Pin 18  ← HC-SR04 ECHO│
│  Pin 19        ●  ●         Pin 20  [GND] ← HC-SR04 │
│  ...                                                  │
│  Pin 39 [GND]  ●  ●  [GPIO21] Pin 40                │
└─────────────────────────────────────────────────────┘

HC-SR04 배선:
  VCC  → Pin 2  (5V)
  TRIG → Pin 16 (GPIO23)
  ECHO → Pin 18 (GPIO24) ← 반드시 전압분배기 경유!
  GND  → Pin 20 (GND)

MPU6050 배선:
  VCC  → Pin 1  (3.3V)
  GND  → Pin 9  (GND)
  SDA  → Pin 3  (GPIO2 / SDA1)
  SCL  → Pin 5  (GPIO3 / SCL1)
```

### 4.2 HC-SR04 ECHO 전압분배기

```
HC-SR04 ECHO (5V 출력)
      │
      ├──── [R1 = 1k ohm] ────┬──── GPIO24 (Pin 18)
      │                        │
      │                   [R2 = 2k ohm]
      │                        │
      └────────────────────── GND

  Vout = 5V × R2/(R1+R2) = 5V × 2k/(1k+2k) = 3.33V  (GPIO 안전)
```

> **경고**: 전압분배기 없이 HC-SR04 ECHO를 RPi4 GPIO에 직결하면
> 5V가 3.3V GPIO에 인가되어 **RPi4가 손상**됩니다.

### 4.3 브레드보드 배선 레이아웃

```
[브레드보드]

열:  a  b  c  d  e  |  f  g  h  i  j
     ─────────────────────────────────
 1:  ─── HC-SR04 VCC ──→ 5V 레일 (+)
 2:  ─── HC-SR04 TRIG ──→ GPIO23 점퍼 (Pin 16)
 3:  ─── HC-SR04 ECHO ──┬─ R1(1k) ──→ 4행
 4:                      ├─ GPIO24 점퍼 (Pin 18)
 5:                      └─ R2(2k) ──→ GND 레일 (-)
 6:  ─── HC-SR04 GND ──→ GND 레일 (-)
 7:
 8:  ─── MPU6050 VCC ──→ 3.3V 점퍼 (Pin 1)
 9:  ─── MPU6050 GND ──→ GND 점퍼 (Pin 9)
10:  ─── MPU6050 SDA ──→ SDA1 점퍼 (Pin 3)
11:  ─── MPU6050 SCL ──→ SCL1 점퍼 (Pin 5)
```

---

## 5. 센서 서버 설계

### 5.1 sensor_server.py 아키텍처

```
sensor_server.py
├── _MockSensor          # 테스트용 Mock 거리 센서 (1500mm ± 8mm)
├── _make_real_sensor()  # gpiozero DistanceSensor 팩토리
├── _MockTiltSensor      # 테스트용 Mock 틸트 센서 (고정 각도)
├── _RealTiltSensor      # MPU6050 I2C 가속도계 기반 틸트(pitch)
├── TiltPoller           # 1Hz 비동기 틸트 폴링 + 캘리브레이션
├── SensorPoller         # 10Hz 비동기 거리 폴링 + 중앙값 필터 + 틸트 보정
├── build_app()          # FastAPI 앱 빌더
└── main()               # CLI 엔트리포인트
```

### 5.2 API 엔드포인트

| 메서드 | 경로 | 응답 | 설명 |
|--------|------|------|------|
| GET | `/sensor/distance` | `{ts_ms, distance_mm, quality, status}` | 틸트 보정된 거리 |
| GET | `/sensor/tilt` | `{tilt_deg, status}` | 현재 틸트 각도 |
| GET | `/health` | `{status, sensor_status, tilt_status}` | 헬스 체크 |

### 5.3 status 코드

| status | 조건 | 설명 |
|--------|------|------|
| `OK` | 정상 측정 + 틸트 < 15deg | 정상 동작 |
| `INITIALIZING` | 부팅 후 첫 샘플 전 | 센서 워밍업 중 |
| `SENSOR_UNAVAILABLE` | GPIO 읽기 실패 또는 범위 외 | 센서 연결 확인 필요 |
| `TILT_WARNING` | 틸트 절대값 > 15deg | 설치 각도 조정 필요 |

### 5.4 신호 처리 파이프라인

```
HC-SR04 raw sample (10Hz)
    │
    ▼
유효 범위 필터: 20mm <= d <= 4000mm
    │
    ▼
슬라이딩 윈도우 (5개): 중앙값 추출 → median_mm
    │
    ▼
틸트 보정: corrected = median_mm × cos(tilt_deg)
    │
    ▼
품질 판정: stdev <= 20mm → quality=1.0, else 0.5
    │
    ▼
응답: {ts_ms, distance_mm: round(corrected), quality, status}
```

### 5.5 MPU6050 틸트 캘리브레이션

```
시작 시 (2초간):
  1. 10Hz로 20개 틸트 샘플 수집
  2. 정렬 → 중앙값 = offset_deg
  3. 이후 모든 읽기: corrected = raw_deg - offset_deg

운영 중 (1Hz):
  4. corrected_tilt = raw - offset
  5. |corrected_tilt| > 15deg → TILT_WARNING
  6. 보정 계수: cos(corrected_tilt in radians)
```

---

## 6. 측정 API 설계

### 6.1 오프라인 측정 엔드포인트

**POST** `/api/v1/contracts/body-scale/measure`

#### 요청 페이로드

```json
{
  "contract_version": "v1",
  "sensor_state": {
    "ts_ms": 1710000000000,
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
  },
  "alignment_side": {
    "shoulder_depth_px": 120,
    "waist_depth_px": 95,
    "stable_pass_count": 10
  }
}
```

#### 응답 (정상)

```json
{
  "code": "OK",
  "normalized": {
    "body_scale_measurement": {
      "status": "PASS",
      "reject_code": "NONE",
      "estimated_height_cm": 175.0,
      "shoulder_width_cm": 42.5,
      "shoulder_circumference_cm": 110.2,
      "waist_width_cm": 33.0,
      "waist_circumference_cm": 85.7,
      "torso_length_cm": 45.2,
      "inseam_length_cm": 78.3,
      "confidence": 0.95,
      "accuracy_grade": "premium",
      "accuracy_grade_met": true
    }
  }
}
```

### 6.2 정확도 등급 체계

| 등급 | 핵심 항목 MAE | 둘레 MAE | 조건 |
|------|-------------|---------|------|
| **Premium** | ≤ 1.0cm | ≤ 2.0cm | 센서 거리 + 웹캠 + ref_height |
| **Standard** | ≤ 2.0cm | ≤ 3.5cm | 웹캠 단독 + ref_height |
| **Estimate** | ≤ 5.0cm | ≤ 8.0cm | 웹캠 + 키 미입력 (폴백) |

### 6.3 Premium 등급 달성 조건

```
sensor_state.status == "OK"
AND sensor_state.quality >= 0.7
AND 1200 <= distance_mm <= 3000
AND alignment_front.stable_pass_count >= 15
AND ref_height_cm 제공
```

---

## 7. 매장 설치 가이드

### 7.1 설치 환경 조건

```
[매장 설치 레이아웃 — 상면도]

                    ┌─────┐
                    │ 사용자│  ← 바닥 마킹 위치
                    │(정면) │
                    └──┬──┘
                       │ ~1.5m (조정 가능)
                       │
              ┌────────┴────────┐
              │   카메라 + 센서  │  ← 높이 ~1.2m (삼각대/선반)
              │  RPi4 + HC-SR04 │
              │  + MPU6050      │
              └─────────────────┘
```

### 7.2 설치 조건

| 항목 | 조건 | 비고 |
|------|------|------|
| 카메라 높이 | ~1.2m | 전신 비율 확보 (head<=40%, foot>=85%) |
| 사용자 거리 | ~1.5m (1.2~3.0m) | HC-SR04 유효 범위 |
| 조명 | 밝은 실내 (형광등/자연광) | luma 60~200 |
| 배경 | 단색 벽면 권장 | 포즈 인식 안정성 |
| 센서 방향 | 카메라와 동축 (사용자 정면) | 틸트 < 15deg |

---

## 8. 구현 로드맵

### 8.1 Phase 구성

| Phase | 작업 | 소요 (예상) | 의존성 |
|-------|------|-----------|--------|
| **P1** | RPi4 초기 셋업 (OS, SSH, Python, WiFi) | 1시간 | 모니터 + 키보드 |
| **P2** | 센서 배선 + 단위 테스트 | 1~2시간 | P1, 브레드보드, 저항 |
| **P3** | sensor_server 실제 GPIO 모드 검증 | 1시간 | P2 |
| **P4** | contract_api RPi4 구동 + pytest | 1시간 | P1 |
| **P5** | 네트워크 통합 (브라우저 → RPi4) | 1시간 | P3, P4 |
| **P6** | 성능 프로파일링 | 30분 | P5 |
| **P7** | GT 벤치마크 + Premium 등급 검증 | 반나절 | P5, 측정 대상자 |

### 8.2 Phase별 완료 기준

#### P1: RPi4 초기 셋업

- [ ] Raspberry Pi OS 64-bit 부팅
- [ ] SSH 접속 성공
- [ ] Python 3.11+ 확인
- [ ] 필수 패키지 설치 (fastapi, uvicorn, gpiozero, pigpio, smbus2)
- [ ] pigpiod 데몬 활성화

#### P2: 센서 배선 + 단위 테스트

- [ ] HC-SR04 배선 완료 (전압분배기 포함)
- [ ] MPU6050 I2C 배선 완료
- [ ] `i2cdetect -y 1` → 0x68 확인 (MPU6050)
- [ ] HC-SR04 단위 테스트: 거리 값 반환 확인
- [ ] MPU6050 단위 테스트: 틸트 값 반환 확인

#### P3: sensor_server 실제 GPIO 모드 검증

- [ ] `python3 sensor_server.py --port 8001` (실제 모드) 기동
- [ ] `GET /sensor/distance` → distance_mm 양수, status=OK
- [ ] `GET /sensor/tilt` → tilt_deg 실측값, status=OK
- [ ] 틸트 캘리브레이션 정상 (시작 2초 샘플링)
- [ ] 틸트 5deg 기울임 → cos 보정 확인
- [ ] hcsr04_benchmark.py 실행 → standard 등급 (±20mm) 통과

#### P4: contract_api RPi4 구동

- [ ] `python3 -m uvicorn contract_api.main:app --host 0.0.0.0 --port 8000`
- [ ] `GET /healthz` → status: ok
- [ ] `POST .../body-scale/measure` → 200 OK
- [ ] pytest 50+ passed

#### P5: 네트워크 통합

- [ ] 노트북 브라우저 → RPi4 센서 API 정상 응답
- [ ] 노트북 브라우저 → RPi4 측정 API 정상 응답
- [ ] 전체 파이프라인 E2E (포즈 → 센서 → API → 결과 UI)

#### P6: 성능 프로파일링

- [ ] CPU 사용률 < 80% (두 서버 동시 구동)
- [ ] 온도 < 70 deg C
- [ ] 100회 연속 API 호출 정상

#### P7: GT 벤치마크

- [ ] 최소 2명 x 3회 = 6세트
- [ ] 줄자 실측(GT) + 시스템 측정값 수집
- [ ] MAE 산출 (gt_benchmark.py)
- [ ] Premium 등급 판정

---

## 9. 리스크 및 대응

| 리스크 | 영향 | 대응 방안 |
|--------|------|----------|
| RPi4 WiFi 연결 불안정 | 네트워크 통합 불가 | 모니터 직결 설정 + 이더넷 폴백 |
| HC-SR04 정밀도 미달 | Premium 등급 실패 | 샘플링 윈도우 확대, 노이즈 필터 강화 |
| 전압분배기 오배선 | RPi4 GPIO 손상 | 배선 전 멀티미터 전압 확인, 배선도 이중 검수 |
| MPU6050 캘리브레이션 드리프트 | 보정 정확도 저하 | 주기적 재캘리브레이션 (API 엔드포인트 추가 가능) |
| SSAFY 네트워크 격리 | 브라우저→RPi4 접속 불가 | 전용 AP 모드 또는 USB 테더링 |
| 5V 전원 부족 (센서 추가 시) | 센서 오동작 | 외부 전원 USB 허브 또는 별도 5V 레일 |

---

## 10. 향후 확장 계획

### 10.1 단기 (센서 스테이션 고도화)

- 센서 스테이션 구성 B: 삼각대 고정 + 케이블 정리
- 센서 스테이션 구성 C: 외장 케이스 + 전원 통합
- 자동 캘리브레이션 엔드포인트 (`POST /sensor/calibrate`)
- 센서 상태 대시보드 (웹 UI)

### 10.2 중기 (Track W + Track S 통합)

- 온라인 모드에서 센서 스테이션 자동 감지
- 센서 가용 시 자동 Premium 등급 전환
- Depth Anything + HC-SR04 퓨전 (depth 보정 계수 산출)

### 10.3 장기 (AR 통합)

- AR 오버레이에 센서 거리 데이터 활용 (정확한 스케일 매핑)
- 멀티 센서 배치 (좌/우 거리 → 사용자 위치 삼각측량)
- RPi4 Compute Module 4 전환 (소형화)

---

## 부록 A: 의존 패키지 설치 명령

```bash
# RPi4에서 실행

# 시스템 패키지
sudo apt-get update
sudo apt-get install -y python3-gpiozero python3-pigpio python3-smbus i2c-tools

# pigpio 데몬 활성화 (HC-SR04 DMA 정밀도 필요)
sudo systemctl enable pigpiod
sudo systemctl start pigpiod

# Python 패키지
pip3 install fastapi==0.115.6 uvicorn==0.34.0 pydantic==2.10.6 requests httpx==0.28.1

# I2C 활성화 확인
sudo raspi-config nonint do_i2c 0
```

## 부록 B: 센서 검증 명령

```bash
# I2C 디바이스 스캔 (MPU6050 = 0x68)
i2cdetect -y 1

# HC-SR04 단위 테스트
python3 -c "
from gpiozero import DistanceSensor
s = DistanceSensor(echo=24, trigger=23, max_distance=4)
for i in range(5):
    print(f'Distance: {s.distance * 100:.1f} cm')
    import time; time.sleep(0.5)
"

# MPU6050 단위 테스트
python3 -c "
import smbus2, struct, math
bus = smbus2.SMBus(1)
bus.write_byte_data(0x68, 0x6B, 0)  # wake up
raw = bus.read_i2c_block_data(0x68, 0x3B, 6)
ax = struct.unpack('>h', bytes(raw[0:2]))[0]
ay = struct.unpack('>h', bytes(raw[2:4]))[0]
az = struct.unpack('>h', bytes(raw[4:6]))[0]
pitch = math.degrees(math.atan2(ax, math.sqrt(ay**2 + az**2)))
print(f'Tilt(pitch): {pitch:.2f} deg')
"

# sensor_server Mock 테스트
python3 scripts/sensor_server.py --mock --port 8001
# 다른 터미널: curl http://localhost:8001/health

# sensor_server 실제 모드
python3 scripts/sensor_server.py --port 8001
# 다른 터미널: curl http://localhost:8001/sensor/distance
```

## 부록 C: 트러블슈팅

| 증상 | 원인 | 해결 |
|------|------|------|
| `i2cdetect`에 0x68 안 보임 | I2C 비활성 또는 배선 오류 | `raspi-config`에서 I2C 활성화, SDA/SCL 배선 확인 |
| HC-SR04 distance=None | TRIG/ECHO 배선 역전 또는 전압분배기 오류 | 핀 번호 재확인, 멀티미터로 ECHO 전압 측정 (3.3V 확인) |
| pigpio 에러 | pigpiod 미실행 | `sudo systemctl start pigpiod` |
| `TILT_WARNING` 지속 | 센서 설치 각도 > 15deg | 센서 수평 조정 후 재시작 (캘리브레이션 재수행) |
| distance_mm 범위 이탈 | 사용자 거리 과다/과소 | 1.2~3.0m 범위 안내, 바닥 마킹 위치 조정 |
| 저전압 경고 (번개 아이콘) | 전원 부족 (<5V 3A) | 충전기 교체, USB 허브에 센서 전원 분리 |
