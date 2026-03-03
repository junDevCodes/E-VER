import { useCallback, useRef, useState } from "react";

/**
 * Lightweight FPS counter. Call `tick()` once per frame.
 * Returns the current FPS averaged over the last second.
 */
export function useFpsCounter() {
  const [fps, setFps] = useState(0);
  const frames = useRef(0);
  const lastTime = useRef(performance.now());

  const tick = useCallback(() => {
    frames.current++;
    const now = performance.now();
    const delta = now - lastTime.current;
    if (delta >= 1000) {
      setFps(Math.round((frames.current * 1000) / delta));
      frames.current = 0;
      lastTime.current = now;
    }
  }, []);

  return { fps, tick };
}
