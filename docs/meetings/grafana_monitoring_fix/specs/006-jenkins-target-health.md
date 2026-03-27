# Spec 006: Jenkins target health 검증 추가

| 필드 | 값 |
|------|-----|
| ID | 6 |
| 우선순위 | P1 |
| 대상 파일 | `ever/Jenkinsfile` |
| 브랜치 | `feat/monitoring-dashboard-integration` |
| 회의록 | `docs/meetings/meeting_20260327_233500_grafana_monitoring_fix.md` |
| 조건부 합의 | CR-2 (Jenkins 배포 로그에서 target health 확인) |

## 목적

Deploy Monitoring 단계 이후 Prometheus `/api/v1/targets`를 호출하여 scrape target 정상 여부를 자동 검증한다.

## 변경 내용

**파일**: `ever/Jenkinsfile`, Deploy Monitoring stage 내부 (Grafana restart 이후, 264줄 부근)

```groovy
// Prometheus target health 검증
echo '[INFO] Waiting for Prometheus to be ready...'
sleep 15
def targetsJson = sh(
    script: '''
        curl -sf http://localhost:9090/api/v1/targets \
            | python3 -c "
import sys, json
data = json.load(sys.stdin)
targets = data['data']['activeTargets']
down = [t['labels'].get('job','?') for t in targets if t['health'] != 'up']
if down:
    print(f'[WARN] DOWN targets: {down}'); sys.exit(1)
else:
    print(f'[OK] All {len(targets)} targets are UP')
"
    ''', returnStatus: true
)
if (targetsJson != 0) {
    echo '[WARN] Some Prometheus targets are DOWN'
}
```

## 영향 범위 및 검증

- 빌드 시간 약 15-20초 증가. target DOWN시 경고만 출력 (빌드 실패 아님). python3 필요
- 검증: monitoring/ 변경 후 빌드 로그에서 `[OK] All N targets are UP` 확인
