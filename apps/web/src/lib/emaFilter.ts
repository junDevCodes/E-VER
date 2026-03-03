/**
 * Exponential Moving Average filter for smoothing noisy signals.
 * Higher alpha = more responsive (less smooth).
 * Lower alpha = smoother (more latency).
 */
export class EMAFilter {
  private value: number | null = null;

  constructor(private alpha = 0.7) {}

  update(raw: number): number {
    if (this.value === null) {
      this.value = raw;
    } else {
      this.value = this.alpha * raw + (1 - this.alpha) * this.value;
    }
    return this.value;
  }

  get(): number {
    return this.value ?? 0;
  }

  reset(): void {
    this.value = null;
  }
}

/**
 * EMA filter for 3D vectors (x, y, z).
 */
export class EMAFilter3D {
  private x: EMAFilter;
  private y: EMAFilter;
  private z: EMAFilter;

  constructor(alpha = 0.7) {
    this.x = new EMAFilter(alpha);
    this.y = new EMAFilter(alpha);
    this.z = new EMAFilter(alpha);
  }

  update(raw: { x: number; y: number; z: number }): {
    x: number;
    y: number;
    z: number;
  } {
    return {
      x: this.x.update(raw.x),
      y: this.y.update(raw.y),
      z: this.z.update(raw.z),
    };
  }

  reset(): void {
    this.x.reset();
    this.y.reset();
    this.z.reset();
  }
}
