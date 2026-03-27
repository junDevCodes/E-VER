# VTON FLUX Context

## 개요

FLUX.2-klein-base-9B 기반 가상 시착 이미지 생성 서비스.
사용자 전신 사진 + 의류 데이터를 받아 착장 전신 이미지를 생성한다.

## 파이프라인 위치

```
[이 서비스] VTON FLUX → Trellis.2 → UniRig → Masking → WebAR
```

이 서비스의 출력(착장 전신 JPEG)이 Trellis.2의 입력이 된다.

## 주요 모델

- **Qwen2.5-VL-3B-Instruct**: 의류 카테고리/속성 분류 (VLM)
- **FLUX.2-klein-base-9B**: 이미지 생성 (18GB, gated model)
- **InsightFace + inswapper_128**: 얼굴 합성 (원본 인물 유지)
- **MediaPipe Pose Landmarker Heavy**: 전신 검증 + 체형 추정

## 핵심 처리 흐름

1. Gate1: MediaPipe로 전신 사진 검증
2. Phase1: VLM으로 의류 카테고리/속성 인식 + 기존 착장 감지
3. 체형 추정: ANSUR II 회귀 모델 (키+체중 기반)
4. Fit 분석: Ease 기반 사이즈별 착용 가능성 + 추천
5. 프롬프트 생성: Fit label → 시각 서술어 변환
6. FLUX 이미지 생성: 28 steps, guidance 4.0
7. Face swap: InsightFace로 원본 얼굴 합성

## 서빙

- FastAPI + pyngrok (reserved domain)
- X-API-Key 인증
- 비동기 task 모델 (/generate → 202 → poll → download)

## VRAM 요구사항

- Qwen VLM: 6-7GB
- FLUX: ~18GB
- InsightFace: ~1.5GB
- **총 25-30GB (A100 권장)**

## 알려진 이슈

- FLUX는 gated model — HF_TOKEN 필수
- Face swap은 yaw 차이 30° 초과 시 skip
- ngrok free tier는 reserved domain 1개만 제공 — 유료 플랜 검토 필요
