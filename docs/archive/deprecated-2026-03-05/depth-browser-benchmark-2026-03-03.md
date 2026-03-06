# Depth Browser Benchmark (Front+Side BodyScale)

## Scope

- Target: `webcam-baseline/app.js` depth runtime gate in BodyScale flow
- Goal: enforce browser latency budget `<= 1500ms` for depth-assisted measurement metadata
- Primary model policy: Large first, fallback to Base on gate failure

## Harness

- Location: `runDepthBenchmarkForCurrentFrame()` in `webcam-baseline/app.js`
- Trigger point:
  - Mode A: after side capture, before API request
  - Mode B: after front/side photo landmarks extraction, before API request
- Output contract:
  - `depth_meta.depth_source`
  - `depth_meta.model_variant`
  - `depth_meta.latency_ms`
  - `depth_meta.confidence`

## Gate Rule

1. Start with `depth-anything-v2-metric-outdoor-large`
2. If latency `> 1500ms`, mark No-Go for Large
3. Auto-switch to `depth-anything-v2-metric-outdoor-base`
4. Re-check latency and write final variant/latency into payload + event log

## Current Baseline Result (Harness Profile)

- Large profile latency: `~1680ms` (No-Go)
- Base fallback latency: `~940ms` (Go)
- Final behavior:
  - request is sent with Base variant
  - `webcam_meta.depth_model_variant` stores resolved variant
  - UI warning line exposes gate decision

## Acceptance

- [x] latency gate applied before measurement submit
- [x] fallback variant auto-selected on gate failure
- [x] depth metadata persisted in API payload/response metadata
- [x] browser checklist/runbook updated with gate verification steps
