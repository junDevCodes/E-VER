import { useState } from "react";
import { TryOnView } from "./components/TryOnView";
import { TryOnViewLegacy } from "./components/TryOnViewLegacy";
import { useGarmentConverter } from "./hooks/useGarmentConverter";
import { useARStore } from "./stores/arStore";

export function App() {
  const [serverMode, setServerMode] = useState(false);
  const { garment, renderMode, setRenderMode, togglePoseLandmarks, showPoseLandmarks, showSkeleton, toggleSkeleton, mockVideo, toggleMockVideo } =
    useARStore();
  const { convertGarment, isConverting } = useGarmentConverter();

  const handleGarmentUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    convertGarment(file);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh" }}>
      <header
        style={{
          padding: "12px 20px",
          display: "flex",
          alignItems: "center",
          gap: 16,
          borderBottom: "1px solid #222",
          flexWrap: "wrap",
        }}
      >
        <h1 style={{ fontSize: 18, fontWeight: 600 }}>AR VTON MVP</h1>

        <label
          style={{
            cursor: isConverting ? "wait" : "pointer",
            padding: "6px 14px",
            background: isConverting ? "#555" : "#2563eb",
            borderRadius: 6,
            fontSize: 13,
            opacity: isConverting ? 0.7 : 1,
          }}
        >
          {isConverting ? "Converting..." : "Upload Garment"}
          <input
            type="file"
            accept="image/*,.glb,.gltf"
            onChange={handleGarmentUpload}
            disabled={isConverting}
            style={{ display: "none" }}
          />
        </label>

        {garment.imageUrl && (
          <img
            src={garment.imageUrl}
            alt="garment"
            style={{ height: 36, borderRadius: 4, border: "1px solid #444" }}
          />
        )}

        {garment.conversionStatus === "error" && (
          <span style={{ color: "#f44", fontSize: 12 }}>
            {garment.error ?? "Conversion failed"}
          </span>
        )}

        {garment.is3D && (
          <span
            style={{
              background: "#22c55e",
              color: "#000",
              padding: "2px 8px",
              borderRadius: 4,
              fontSize: 11,
              fontWeight: 600,
            }}
          >
            3D
          </span>
        )}

        <div style={{ marginLeft: "auto", display: "flex", gap: 12, alignItems: "center" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={mockVideo}
              onChange={toggleMockVideo}
            />
            Mock Video
          </label>

          <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={showSkeleton}
              onChange={toggleSkeleton}
            />
            Skeleton
          </label>

          <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={showPoseLandmarks}
              onChange={togglePoseLandmarks}
            />
            Pose
          </label>

          <select
            value={renderMode}
            onChange={(e) => setRenderMode(e.target.value as "legacy" | "ar3d")}
            style={{
              background: "#222",
              color: "#e0e0e0",
              border: "1px solid #444",
              borderRadius: 4,
              padding: "4px 8px",
              fontSize: 12,
            }}
          >
            <option value="ar3d">3D AR</option>
            <option value="legacy">Legacy 2D</option>
          </select>

          {renderMode === "legacy" && (
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: 13,
              }}
            >
              <input
                type="checkbox"
                checked={serverMode}
                onChange={(e) => setServerMode(e.target.checked)}
              />
              Server Mode
            </label>
          )}
        </div>
      </header>

      {renderMode === "ar3d" ? (
        <TryOnView garmentUrl={garment.imageUrl} serverMode={false} />
      ) : (
        <TryOnViewLegacy garmentUrl={garment.imageUrl} serverMode={serverMode} />
      )}
    </div>
  );
}
