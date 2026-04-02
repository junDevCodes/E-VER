declare module '@mediapipe/tasks-vision' {
  export interface NormalizedLandmark {
    x: number;
    y: number;
    z: number;
    visibility: number;
  }

  export interface SegmentationMask {
    width: number;
    height: number;
    getAsFloat32Array(): Float32Array;
    getAsUint8Array(): Uint8Array;
    close(): void;
  }

  export interface PoseLandmarkerResult {
    landmarks: NormalizedLandmark[][];
    worldLandmarks: NormalizedLandmark[][];
    segmentationMasks?: SegmentationMask[];
  }

  export interface ImageSegmenterResult {
    categoryMask?: SegmentationMask;
    close(): void;
  }

  export type ImageSegmenterCallback = (result: ImageSegmenterResult) => void;

  export interface ImageSegmenter {
    close(): void;
    getLabels(): string[];
    segmentForVideo(
      videoFrame: HTMLVideoElement,
      timestamp: number,
      callback: ImageSegmenterCallback,
    ): void;
    segmentForVideo(videoFrame: HTMLVideoElement, timestamp: number): ImageSegmenterResult;
  }

  export interface DrawingStyle {
    color?: string;
    fillColor?: string;
    lineWidth?: number;
    radius?: number;
  }

  export interface Connection {
    start: number;
    end: number;
  }

  export const FilesetResolver: {
    forVisionTasks(basePath: string): Promise<unknown>;
  };

  export const ImageSegmenter: {
    createFromOptions(wasmFileset: unknown, options: unknown): Promise<ImageSegmenter>;
  };

  export const PoseLandmarker: {
    POSE_CONNECTIONS: Connection[];
    createFromOptions(wasmFileset: unknown, options: unknown): Promise<PoseLandmarker>;
  };

  export type PoseLandmarkerCallback = (result: PoseLandmarkerResult) => void;

  export interface PoseLandmarker {
    close(): void;
    detectForVideo(
      videoFrame: HTMLVideoElement,
      timestamp: number,
      callback: PoseLandmarkerCallback,
    ): void;
    detectForVideo(videoFrame: HTMLVideoElement, timestamp: number): PoseLandmarkerResult;
  }

  export class DrawingUtils {
    constructor(context: CanvasRenderingContext2D);
    drawLandmarks(landmarks?: NormalizedLandmark[], style?: DrawingStyle): void;
    drawConnectors(
      landmarks?: NormalizedLandmark[],
      connections?: Connection[],
      style?: DrawingStyle,
    ): void;
  }
}
