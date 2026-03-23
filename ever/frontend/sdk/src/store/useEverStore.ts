/**
 * E-VER SDK 스토어 (stub — zustand 미설치 대응)
 *
 * SDK 모듈이 아직 프론트엔드에 통합되지 않아 빌드용 stub.
 * zustand 대신 useSyncExternalStore로 구현.
 * 실제 SDK 통합 시 이 파일을 교체한다.
 */

import { useSyncExternalStore } from 'react'

interface EverState {
  activeGarmentUrl: string | null
  setActiveGarmentUrl: (url: string | null) => void
}

let state: EverState = {
  activeGarmentUrl: null,
  setActiveGarmentUrl: () => {},
}

const listeners = new Set<() => void>()

function getSnapshot(): EverState {
  return state
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function setState(partial: Partial<EverState>) {
  state = { ...state, ...partial }
  listeners.forEach((l) => l())
}

state.setActiveGarmentUrl = (url: string | null) => setState({ activeGarmentUrl: url })

export function useEverStore<T>(selector: (s: EverState) => T): T {
  const snap = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  return selector(snap)
}
