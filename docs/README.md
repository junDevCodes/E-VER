# docs 제출 인덱스

`docs` 폴더에서 제출 산출물을 바로 확인할 수 있도록 정리한 안내 문서입니다.
기존 문서는 이동하지 않고, 제출 기준 문서와 참고 문서를 구분해 표시합니다.

## 1. 필수 제출 문서

| 제출 항목 | 확인 문서 | 확인 포인트 |
| --- | --- | --- |
| 기획서 | [BUSINESS_PLANNING_DOCUMENT.md](./BUSINESS_PLANNING_DOCUMENT.md) | 서비스 배경, 문제 정의, 목표, 사용자 시나리오, 기대 효과 |
| 세부 기획 / 통합 기획서 | [FINAL_PLANNING_DOCUMENT.md](./FINAL_PLANNING_DOCUMENT.md) | Launch 범위, 상세 요구사항, 전체 워크플로우, 로딩 시퀀스 |
| 요구사항 명세서 | [REQUIREMENTS_SPECIFICATION.md](./REQUIREMENTS_SPECIFICATION.md) | 기능 요구사항, 비기능 요구사항, 수용 기준 |
| 기능 명세서 | [REQUIREMENTS_SPECIFICATION.md](./REQUIREMENTS_SPECIFICATION.md) | FR 단위 기능 정의와 우선순위 |
| API 명세서 | [API_SPECIFICATION.md](./API_SPECIFICATION.md) | REST API 계약, 요청/응답 스키마, 피팅 플로우 |
| ERD | [ERD.md](./ERD.md) | 테이블 구조, 관계, 제약 조건 |
| ERD 원본 | [dbdiagram.dbml](./dbdiagram.dbml) | DBML 원본 |

## 2. 참고 문서

| 문서 | 역할 |
| --- | --- |
| [TECH_STACK_AND_ARCHITECTURE.md](./TECH_STACK_AND_ARCHITECTURE.md) | 기술 스택 선정 근거, 시스템 구조, 데이터 플로우 |
| [WEBAR_ARCHITECTURE.md](./WEBAR_ARCHITECTURE.md) | WebAR 중심 아키텍처 설계, 데이터 플로우 |
| [AR_BODY_TRACKING.md](./AR_BODY_TRACKING.md) | 바디 트래킹 설계 상세 |
| [AVATAR_TRACKING_TECH_DECISION.md](./AVATAR_TRACKING_TECH_DECISION.md) | 현재 구현 진단, 기술 선택, 실행 우선순위 정리 |
| [ASSET_PIPELINE.md](./ASSET_PIPELINE.md) | 3D 의류 에셋 제작 및 최적화 파이프라인 |
| [CLOTH_SIMULATION.md](./CLOTH_SIMULATION.md) | 의류 시뮬레이션 설계 |
| [INFRA_PLANNING.md](./INFRA_PLANNING.md) | 배포 및 인프라 설계 |
| [MVP_PLANNING_FINAL.md](./MVP_PLANNING_FINAL.md) | MVP 범위 결정 정리 |
| [AI_VTON_PROTOTYPE.md](./AI_VTON_PROTOTYPE.md) | Colab GPU 파이프라인 설계 (T-Pose, TRELLIS.2, SAM3DBody, FLUX.2 VTON) |

## 3. 빠른 확인 경로

- 서비스 개요와 기획 배경부터 확인: [BUSINESS_PLANNING_DOCUMENT.md](./BUSINESS_PLANNING_DOCUMENT.md)
- 실제 제출 기준 범위와 상세 설계를 확인: [FINAL_PLANNING_DOCUMENT.md](./FINAL_PLANNING_DOCUMENT.md)
- 기능 요구사항과 우선순위를 확인: [REQUIREMENTS_SPECIFICATION.md](./REQUIREMENTS_SPECIFICATION.md)
- API 계약을 확인: [API_SPECIFICATION.md](./API_SPECIFICATION.md)
- DB 설계를 확인: [ERD.md](./ERD.md), [dbdiagram.dbml](./dbdiagram.dbml)

## 4. 보관 문서

- 이전 버전 및 초안 문서는 [archive](./archive/) 아래에 보관합니다.
- 하드웨어 관련 별도 검토 문서는 [HW](./HW/) 아래에 보관합니다.
