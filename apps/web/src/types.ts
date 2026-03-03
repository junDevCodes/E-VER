/** Adapter interface for pluggable VTON processing */
export interface VtonProcessor {
  /**
   * Process a single video frame with garment overlay.
   * Returns the composited frame as ImageData or null if passthrough.
   */
  processFrame(
    videoFrame: HTMLCanvasElement,
    garmentImage: HTMLImageElement | null,
  ): Promise<ImageData | null>;

  dispose(): void;
}

/** Stats exposed to the debug overlay */
export interface FrameStats {
  captureFps: number;
  renderFps: number;
  sendFps: number;
  roundTripMs: number;
}
