import { useState } from "react";
import { TryOnView } from "./components/TryOnView";

export function App() {
  const [garmentUrl, setGarmentUrl] = useState<string | null>(null);
  const [serverMode, setServerMode] = useState(false);

  const handleGarmentUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setGarmentUrl(url);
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
        }}
      >
        <h1 style={{ fontSize: 18, fontWeight: 600 }}>AR VTON MVP</h1>

        <label
          style={{
            cursor: "pointer",
            padding: "6px 14px",
            background: "#2563eb",
            borderRadius: 6,
            fontSize: 13,
          }}
        >
          Upload Garment
          <input
            type="file"
            accept="image/*"
            onChange={handleGarmentUpload}
            style={{ display: "none" }}
          />
        </label>

        {garmentUrl && (
          <img
            src={garmentUrl}
            alt="garment"
            style={{ height: 36, borderRadius: 4, border: "1px solid #444" }}
          />
        )}

        <label
          style={{
            marginLeft: "auto",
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
      </header>

      <TryOnView garmentUrl={garmentUrl} serverMode={serverMode} />
    </div>
  );
}
