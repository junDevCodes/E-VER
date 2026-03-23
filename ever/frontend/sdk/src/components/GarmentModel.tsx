/**
 * E-VER SDK GarmentModel 컴포넌트 (stub)
 *
 * SDK 모듈이 아직 프론트엔드에 통합되지 않아 빌드용 stub.
 * GLB URL을 받아 R3F 씬에 렌더링한다.
 * 실제 SDK 통합 시 이 파일을 교체한다.
 */

'use client'

import { useGLTF } from '@react-three/drei'

interface GarmentModelProps {
  url: string
}

export function GarmentModel({ url }: GarmentModelProps) {
  const { scene } = useGLTF(url)
  return <primitive object={scene} />
}
