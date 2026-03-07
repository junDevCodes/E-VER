# Skill: pre-compact

## When to Use
Context window가 거의 가득 찼을 때 (auto-compact 전에 수동 실행). `/pre-compact`로 호출.
사용자가 "context가 80~90% 찼다", "곧 compact될 것 같다" 등을 인지했을 때 즉시 실행.

## Purpose
Auto-compact는 Claude Code가 자동으로 수행하지만, 중요한 맥락이 누락될 수 있다.
이 스킬은 compact 전에 중요 맥락을 영속 파일에 저장하고,
사용자가 수동 `/compact`를 실행할 때 최적의 요약을 제안한다.

## Steps

### 1. Identify critical context
현재 conversation에서 다음을 식별:

**반드시 보존해야 하는 것:**
- 현재 진행 중인 작업의 정확한 상태
- 이번 세션에서 내린 결정과 이유
- 발생한 에러 패턴과 해결책 (재현하기 비싼 정보)
- 작업 중인 파일 경로와 변경 내용
- 코드 구조에 대한 이해 (파일을 다시 읽어야 하는지)

**conversation에만 존재하는 임시 상태:**
- 아직 파일에 반영 안 된 논의/결정
- 디버깅 중 발견한 패턴
- 사용자의 의도/방향성 (문서화 안 된 것)

### 2. Persist to files
```bash
RECIPE=$(cat .claude/last_recipe.txt)
```
- `recipes/$RECIPE/docs/context.md` — 미반영 결정/이슈 추가
- `recipes/$RECIPE/docs/tasks.md` — 현재 진행도 반영
- Memory files — 디버깅 인사이트, 안정적 패턴 저장

### 3. Present to user
다음 형식으로 출력:

```
## Pre-Compact Report

### Files에 저장 완료 (compact 후에도 안전)
- context.md: [무엇을 추가했는지]
- tasks.md: [무엇을 업데이트했는지]
- memory/MEMORY.md: [무엇을 저장했는지]

### Conversation에만 존재하는 중요 맥락
- [compact 시 유실될 수 있는 정보 나열]

### Recommended compact summary
아래 명령어를 실행하세요:
```

### 4. Generate compact command
`/compact` 에 넣을 요약을 생성. 포함해야 하는 것:
- 현재 작업과 접근 방식
- 작업 중인 핵심 파일 경로
- 최근 에러 패턴과 해결책
- conversation에만 존재하는 상태
- 다음 단계

형식:
```
/compact [현재 작업] 진행 중. [핵심 파일들]. [최근 발견/해결한 것]. [다음 단계]. [주의사항].
```

## Constraints
- 이 스킬 실행 자체가 context를 크게 소모하면 안 됨 — 간결하게
- 파일 업데이트는 최소한으로 (변경사항이 있을 때만)
- compact summary는 한 문단 이내로 (너무 길면 compact 효과 감소)
