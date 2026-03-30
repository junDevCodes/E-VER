# 11. Verified File Index

이 문서는 SSAFY 포팅 가이드 작성 시 실제로 읽고 검증한 주요 파일 목록이다. 인수인계 후 누가 문서를 업데이트하더라도, 아래 파일들을 다시 확인하는 것을 권장한다.

---

## 1. 최상위 / 인프라

- `ever/.env`
- `ever/.env.e2e`
- `ever/.dockerignore`
- `ever/docker-compose.yml`
- `ever/docker-compose.override.yml`
- `ever/docker-compose.prod.yml`
- `ever/docker-compose.monitoring.yml`
- `ever/docker-compose.cicd.yml`
- `ever/docker-compose.e2e.yml`
- `ever/docker-compose.internal.yml`
- `ever/Jenkinsfile`
- `ever/e2e-run.sh`

---

## 2. backend

- `ever/backend/Dockerfile`
- `ever/backend/requirements.txt`
- `ever/backend/.env.example`
- `ever/backend/alembic.ini`
- `ever/backend/alembic/env.py`
- `ever/backend/pytest.ini`
- `ever/backend/app/main.py`
- `ever/backend/app/core/config.py`
- `ever/backend/app/database.py`
- `ever/backend/app/api/auth.py`
- `ever/backend/app/api/user.py`
- `ever/backend/app/api/brand.py`
- `ever/backend/app/api/garment.py`
- `ever/backend/app/api/asset.py`
- `ever/backend/app/api/fitting_session.py`
- `ever/backend/app/api/favorite.py`
- `ever/backend/app/api/body_measurement.py`
- `ever/backend/app/api/body_preset.py`
- `ever/backend/app/api/measurement.py`
- `ever/backend/app/api/pipeline.py`
- `ever/backend/app/api/generate_3d.py`
- `ever/backend/app/api/sdk.py`
- `ever/backend/app/api/sdk_public.py`
- `ever/backend/app/api/internal_health.py`
- `ever/backend/app/api/garment_catalog_pipeline.py`
- `ever/backend/app/services/colab_api.py`
- `ever/backend/app/services/trellis.py`
- `ever/backend/app/services/unirig.py`
- `ever/backend/app/services/masking.py`
- `ever/backend/app/services/vton_flux.py`
- `ever/backend/app/services/pipeline.py`
- `ever/backend/app/services/generate_3d.py`
- `ever/backend/app/services/garment_catalog_pipeline.py`
- `ever/backend/app/internal_asset_lab/api.py`
- `ever/backend/app/internal_asset_lab/service.py`

### 2.1 Alembic revisions

- `ever/backend/alembic/versions/20260310_055004_3f0d9ca7357f_initial_schema.py`
- `ever/backend/alembic/versions/20260317_151500_add_occlusion_hint_to_garments.py`
- `ever/backend/alembic/versions/20260317_180000_create_user_body_profiles.py`
- `ever/backend/alembic/versions/20260317_200000_add_body_profile_to_fitting_sessions.py`
- `ever/backend/alembic/versions/20260318_120000_add_pipeline_retry_count.py`
- `ever/backend/alembic/versions/20260320_100000_merge_heads.py`
- `ever/backend/alembic/versions/20260322_100000_add_thigh_hem_to_garment_sizes.py`
- `ever/backend/alembic/versions/20260322_110000_create_sdk_configs.py`
- `ever/backend/alembic/versions/20260322_120000_normalize_auth_schema.py`
- `ever/backend/alembic/versions/20260324_120000_create_generated_avatars.py`
- `ever/backend/alembic/versions/20260326_120000_add_garment_pipeline_mode.py`
- `ever/backend/alembic/versions/20260327_100000_create_sdk_request_logs.py`
- `ever/backend/alembic/versions/20260327_120000_remove_legacy_pipeline.py`
- `ever/backend/alembic/versions/20260327_180000_create_pipeline_jobs.py`
- `ever/backend/alembic/versions/20260328_010000_add_fitting_session_artifacts.py`
- `ever/backend/alembic/versions/20260328_220000_catalog_pipeline_and_phase8_removal.py`
- `ever/backend/alembic/versions/20260329_010000_merge_sdk_logs_and_catalog.py`

---

## 3. frontend / SDK

- `ever/frontend/package.json`
- `ever/frontend/next.config.ts`
- `ever/frontend/Dockerfile`
- `ever/frontend/.env.example`
- `ever/frontend/.npmrc`
- `ever/frontend/vitest.config.ts`
- `ever/frontend/pnpm-workspace.yaml`
- `ever/frontend/README.md`
- `ever/frontend/tests/e2e/ar-workflow.spec.ts`
- `ever/frontend/scripts/use-sdk-tarball.mjs`
- `ever/frontend/scripts/use-sdk-version.mjs`
- `ever/sdk/package.json`
- `ever/sdk/vite.config.ts`
- `ever/sdk/README.md`
- `ever/sdk/.tarballs/ssafy-mhk-e-ver-1.0.8.tgz`

---

## 4. nginx / monitoring / Jenkins

- `ever/nginx/Dockerfile`
- `ever/nginx/conf.d/dev.conf`
- `ever/nginx/conf.d/prod.conf`
- `ever/monitoring/prometheus/prometheus.yml`
- `ever/monitoring/grafana/provisioning/datasources/datasource.yml`
- `ever/monitoring/grafana/provisioning/dashboards/dashboard.yml`
- `ever/monitoring/process_exporter/config.yml`
- `ever/jenkins/Dockerfile`
- `ever/jenkins/Dockerfile.agent`
- `ever/jenkins/plugins.txt`
- `ever/jenkins/casc/jenkins.yaml`

---

## 5. AI pipeline / Colab / scripts

- `docs/COLAB_HTTP_CONTRACT.md`
- `ever/colab/README.md`
- `ever/colab/trellis2/trellis2.ipynb`
- `ever/colab/trellis2/recipe/docs/context.md`
- `ever/colab/trellis2/recipe/requirements_opt1.txt`
- `ever/colab/trellis2/recipe/recipe.yaml`
- `ever/colab/unirig/unirig.ipynb`
- `ever/colab/unirig/recipe/docs/context.md`
- `ever/colab/unirig/recipe/requirements_opt1.txt`
- `ever/colab/unirig/recipe/recipe.yaml`
- `ever/colab/vton-flux/vton-flux.ipynb`
- `ever/colab/vton-flux/recipe/docs/context.md`
- `ever/colab/vton-flux/recipe/recipe.yaml`
- `ever/backend/scripts/masking_server.py`
- `ever/backend/scripts/clothing_mask_v4.py`

---

## 6. 테스트 트리거 경로

- `ever/tests/frontend/trigger.txt`
- `ever/tests/backend/trigger.txt`
- `ever/tests/nginx/trigger.txt`
- `ever/tests/monitoring/trigger.txt`
- `ever/tests/jenkins/trigger.txt`
- `ever/tests/compose/trigger.txt`

---

## 7. 문서 업데이트 권장 규칙

이 가이드를 이후에 수정할 때는 최소한 아래 순서를 지킨다.

1. 관련 구현 파일 다시 읽기
2. 실제 compose / notebook / Jenkinsfile 기준으로 사실 확인
3. 이 index에 새로 확인한 파일을 추가
4. 문서와 코드가 충돌하면 코드 기준으로 수정
