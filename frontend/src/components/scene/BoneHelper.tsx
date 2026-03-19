/**
 * 의류 본 구조를 시각적으로 확인하는 디버그 헬퍼 컴포넌트.
 * SkeletonHelper를 사용하여 본 위치와 연결을 표시한다.
 */
'use client';

import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';

interface BoneHelperProps {
  skeleton: THREE.Skeleton | null;
  visible: boolean;
}

export function BoneHelper({ skeleton, visible }: BoneHelperProps) {
  const helperRef = useRef<THREE.SkeletonHelper | null>(null);
  const { scene } = useThree();

  useEffect(() => {
    if (!skeleton || !visible) {
      // 기존 헬퍼 제거
      if (helperRef.current) {
        scene.remove(helperRef.current);
        helperRef.current.dispose();
        helperRef.current = null;
      }
      return;
    }

    // 루트 본의 최상위 부모를 찾아 SkeletonHelper 생성
    const rootBone = skeleton.bones[0];
    if (!rootBone) return;

    let root: THREE.Object3D = rootBone;
    while (root.parent) {
      root = root.parent;
    }

    const helper = new THREE.SkeletonHelper(root);
    helperRef.current = helper;
    scene.add(helper);

    return () => {
      scene.remove(helper);
      helper.dispose();
      helperRef.current = null;
    };
  }, [skeleton, visible, scene]);

  return null;
}
