import { PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';

import { computeCoverRect } from '@/lib/ar/compositing/videoCover';

export interface ProjectedPoseLandmark {
  x: number;
  y: number;
  visible: boolean;
}

const MIN_LANDMARK_VISIBILITY = 0.35;
const CONNECTOR_COLOR = '#00C8FF';
const LANDMARK_COLOR = '#00FF88';
const CONNECTOR_WIDTH = 2;
const LANDMARK_RADIUS = 3;

/** 디버그 오버레이 캔버스를 현재 표시 크기에 맞춰 동기화한다. */
export function syncPoseDebugCanvas(
  canvas: HTMLCanvasElement,
): {
  context: CanvasRenderingContext2D;
  width: number;
  height: number;
  dpr: number;
} | null {
  const context = canvas.getContext('2d');

  if (!context) {
    return null;
  }

  const width = Math.max(1, Math.round(canvas.clientWidth));
  const height = Math.max(1, Math.round(canvas.clientHeight));
  const dpr = window.devicePixelRatio || 1;
  const nextWidth = Math.max(1, Math.round(width * dpr));
  const nextHeight = Math.max(1, Math.round(height * dpr));

  if (canvas.width !== nextWidth || canvas.height !== nextHeight) {
    canvas.width = nextWidth;
    canvas.height = nextHeight;
  }

  context.setTransform(dpr, 0, 0, dpr, 0, 0);

  return {
    context,
    width,
    height,
    dpr,
  };
}

/** cover로 표시된 비디오 기준으로 랜드마크를 실제 화면 좌표에 투영한다 (셀피 미러 포함). */
export function projectPoseLandmarksToCanvas(
  landmarks: NormalizedLandmark[],
  viewportWidth: number,
  viewportHeight: number,
  sourceWidth: number,
  sourceHeight: number,
  mirrorX: boolean = true,
): ProjectedPoseLandmark[] {
  const coverRect = computeCoverRect(
    viewportWidth,
    viewportHeight,
    sourceWidth,
    sourceHeight,
  );

  return landmarks.map((landmark) => {
    const normalizedX = mirrorX ? 1 - landmark.x : landmark.x;

    return {
      x: coverRect.x + normalizedX * coverRect.width,
      y: coverRect.y + landmark.y * coverRect.height,
      visible: (landmark.visibility ?? 0) >= MIN_LANDMARK_VISIBILITY,
    };
  });
}

/** 투영된 포즈 랜드마크와 연결선을 디버그 캔버스에 그린다. */
export function drawProjectedPoseDebug(
  context: CanvasRenderingContext2D,
  projectedLandmarks: ProjectedPoseLandmark[],
): void {
  context.strokeStyle = CONNECTOR_COLOR;
  context.fillStyle = LANDMARK_COLOR;
  context.lineWidth = CONNECTOR_WIDTH;
  context.lineCap = 'round';
  context.lineJoin = 'round';

  PoseLandmarker.POSE_CONNECTIONS.forEach(({ start, end }) => {
    const startPoint = projectedLandmarks[start];
    const endPoint = projectedLandmarks[end];

    if (!startPoint?.visible || !endPoint?.visible) {
      return;
    }

    context.beginPath();
    context.moveTo(startPoint.x, startPoint.y);
    context.lineTo(endPoint.x, endPoint.y);
    context.stroke();
  });

  projectedLandmarks.forEach((point) => {
    if (!point.visible) {
      return;
    }

    context.beginPath();
    context.arc(point.x, point.y, LANDMARK_RADIUS, 0, Math.PI * 2);
    context.fill();
  });
}
