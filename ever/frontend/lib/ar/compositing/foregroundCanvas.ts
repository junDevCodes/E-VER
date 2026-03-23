import type { HeadForegroundMask } from '@/lib/ar/compositing/headMask';
import type { HandForegroundMask, HandForegroundShape } from '@/lib/ar/compositing/handMask';
import type { CoverRect } from '@/lib/ar/compositing/videoCover';

function drawForearmCapsule(
  context: CanvasRenderingContext2D,
  hand: HandForegroundShape,
): void {
  if (!hand.elbow) {
    context.moveTo(hand.wrist.x + hand.forearmRadius, hand.wrist.y);
    context.arc(hand.wrist.x, hand.wrist.y, hand.forearmRadius, 0, Math.PI * 2);
    return;
  }

  const sampleCount = 7;

  for (let index = 0; index <= sampleCount; index += 1) {
    const progress = index / sampleCount;
    const radius = hand.forearmRadius * (1 - progress * 0.18);
    const centerX = hand.elbow.x + (hand.wrist.x - hand.elbow.x) * progress;
    const centerY = hand.elbow.y + (hand.wrist.y - hand.elbow.y) * progress;

    context.moveTo(centerX + radius, centerY);
    context.arc(centerX, centerY, radius, 0, Math.PI * 2);
  }
}

/** 비디오를 cover 배치 기준으로 좌우 반전해 그린다. */
export function drawMirroredSource(
  context: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  coverRect: CoverRect,
  viewportWidth: number,
): void {
  context.save();
  context.translate(viewportWidth, 0);
  context.scale(-1, 1);
  context.drawImage(
    video,
    coverRect.x,
    coverRect.y,
    coverRect.width,
    coverRect.height,
  );
  context.restore();
}

/** 얼굴/머리/목 영역의 clip path를 만든다. */
export function drawHeadForegroundClip(
  context: CanvasRenderingContext2D,
  mask: HeadForegroundMask | null,
): void {
  if (!mask) {
    return;
  }

  context.beginPath();
  context.ellipse(
    mask.head.center.x,
    mask.head.center.y,
    mask.head.radiusX,
    mask.head.radiusY,
    mask.head.rotation,
    0,
    Math.PI * 2,
  );
  context.moveTo(mask.neck[0].x, mask.neck[0].y);
  context.lineTo(mask.neck[1].x, mask.neck[1].y);
  context.lineTo(mask.neck[2].x, mask.neck[2].y);
  context.lineTo(mask.neck[3].x, mask.neck[3].y);
  context.closePath();
}

/** 손/손목 영역의 clip path를 만든다. */
export function drawHandForegroundClip(
  context: CanvasRenderingContext2D,
  mask: HandForegroundMask,
): void {
  context.beginPath();

  [mask.left, mask.right].forEach((hand) => {
    if (!hand) {
      return;
    }

    drawForearmCapsule(context, hand);
    context.moveTo(hand.handCenter.x + hand.handRadius, hand.handCenter.y);
    context.arc(hand.handCenter.x, hand.handCenter.y, hand.handRadius, 0, Math.PI * 2);
  });
}

export function hasVisibleHandForeground(mask: HandForegroundMask): boolean {
  return Boolean(mask.left || mask.right);
}

export function syncCanvasSize(canvas: HTMLCanvasElement): {
  width: number;
  height: number;
  dpr: number;
} {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const nextWidth = Math.round(width * dpr);
  const nextHeight = Math.round(height * dpr);

  if (canvas.width !== nextWidth || canvas.height !== nextHeight) {
    canvas.width = nextWidth;
    canvas.height = nextHeight;
  }

  return { width, height, dpr };
}
