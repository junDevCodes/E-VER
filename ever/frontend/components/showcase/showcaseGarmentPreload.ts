import { preload } from "react-dom";

export const SHOWCASE_GARMENT_PRELOAD_URLS = [
  "/models/garments/extreme-sweatshirt-brown.glb",
  "/models/garments/oversized-logo-hoodie.glb",
] as const;

export function preloadShowcaseGarments() {
  SHOWCASE_GARMENT_PRELOAD_URLS.forEach((url) => {
    preload(url, {
      as: "fetch",
      fetchPriority: "auto",
    });
  });
}
