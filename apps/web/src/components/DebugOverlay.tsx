import type { FrameStats } from "../types";

interface Props {
  stats: FrameStats;
  serverMode: boolean;
  connected: boolean;
}

export function DebugOverlay({ stats, serverMode, connected }: Props) {
  return (
    <div
      style={{
        position: "absolute",
        top: 8,
        left: 8,
        background: "rgba(0,0,0,0.7)",
        color: "#0f0",
        fontFamily: "monospace",
        fontSize: 12,
        padding: "6px 10px",
        borderRadius: 4,
        lineHeight: 1.6,
        pointerEvents: "none",
        zIndex: 10,
      }}
    >
      {stats.renderFps > 0 && <div>Render : {stats.renderFps} fps</div>}
      {stats.captureFps > 0 && <div>Capture : {stats.captureFps} fps</div>}
      {stats.poseMs !== undefined && stats.poseMs > 0 && (
        <div>Pose : {stats.poseMs} ms</div>
      )}
      {stats.boneMs !== undefined && stats.boneMs > 0 && (
        <div>Bone : {stats.boneMs} ms</div>
      )}
      {stats.gpuTier !== undefined && (
        <div>GPU Tier: {stats.gpuTier}</div>
      )}
      {serverMode && (
        <>
          <div>Send : {stats.sendFps} fps</div>
          <div>RTT : {stats.roundTripMs} ms</div>
          <div>
            WS :{" "}
            <span style={{ color: connected ? "#0f0" : "#f44" }}>
              {connected ? "connected" : "disconnected"}
            </span>
          </div>
        </>
      )}
    </div>
  );
}
