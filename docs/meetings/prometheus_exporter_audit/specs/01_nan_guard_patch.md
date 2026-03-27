# Spec: NaN 방어 패치 (5패널)

```yaml
action_id: 1
summary: "rate() 분모에 > 0 가드를 추가하여 0/0=NaN 방어 (5패널)"
priority: "P0"
target_files:
  - path: "ever/monitoring/grafana/dashboards/ever-overview.json"
    action: "modify"

input_signature: |
  ever-overview.json 내 rate() 나눗셈이 포함된 5개 패널의 PromQL expr 필드.
  대상 패널: Error Rate, Top 10 Slowest, PG Cache Hit, Redis Hit Rate x2.
  각 expr은 rate(A) / rate(B) 형태의 나눗셈 표현식을 포함한다.

output_signature: |
  동일 패널의 expr 필드가 아래 패턴으로 변환된다:
  - 변경 전: rate(A) / rate(B)
  - 변경 후: rate(A) / (rate(B) > 0) 또는 rate(A) / clamp_min(rate(B), 0) 에서
    > 0 분모 가드 방식 채택.
  분모가 0일 때 NaN 대신 no data를 반환한다.

reference_files:
  - path: "ever/monitoring/grafana/dashboards/ever-overview.json"
    reason: "수정 대상 JSON — 5개 패널의 expr 위치 및 현재 PromQL 확인"

must_not:
  - "or vector(0) 방식 사용 금지 — 0과 데이터 없음을 구분하기 위해 > 0 분모 가드만 허용"
  - "서비스명/container_name 변경 금지 — 현상 유지 합의"
  - "dashboard uid 변경 금지 — ever-backend-overview 유지 필수"

test_criteria:
  - "ever-overview.json이 유효한 JSON으로 파싱된다"
  - "5개 대상 패널의 expr에서 나눗셈 분모마다 > 0 가드가 존재한다"
  - "수정 전후 패널 수가 동일하다 (패널 추가/삭제 없음)"
  - "dashboard uid가 ever-backend-overview로 유지된다"

implementation_hints: |
  rate(A) / rate(B) 패턴을 rate(A) / (rate(B) > bool 0) 또는
  rate(A) / (rate(B) > 0) 형태로 변환.
  JSON 내 expr 필드를 문자열 검색하여 대상 5패널을 특정한 뒤 분모 부분만 수정.
  atomic write(mv) + git 백업 후 수행.
```
