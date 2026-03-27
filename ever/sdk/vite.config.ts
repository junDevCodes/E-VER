import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import dts from "vite-plugin-dts";
import { resolve } from "path";

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    dts({
      insertTypesEntry: true,
      entryRoot: "src",
      include: ["src/**/*.ts", "src/**/*.tsx"],
    }),
  ],
  build: {
    lib: {
      entry: resolve(__dirname, "src/index.ts"),
      name: "e-ver",
      fileName: (format) => `index.${format}.js`,
    },
    rollupOptions: {
      // Keep heavy deps external — consumers provide them via peerDependencies.
      external: [
        "react",
        "react-dom",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "zustand",
        /^zustand\/.*$/,
        "three",
        /^three\/.*$/,
        "@react-three/fiber",
        "@react-three/drei",
        /^@react-three\/.*$/,
        "@mediapipe/tasks-vision",
        /^@mediapipe\/.*$/,
        "@pixiv/three-vrm",
        /^@pixiv\/.*$/,
      ],
      output: {
        globals: {
          react: "React",
          "react-dom": "ReactDOM",
          three: "THREE",
          "@react-three/fiber": "ReactThreeFiber",
          "@react-three/drei": "ReactThreeDrei",
          "@mediapipe/tasks-vision": "MediaPipeVision",
          zustand: "Zustand",
          "@pixiv/three-vrm": "PixivThreeVRM",
        },
      },
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
  },
});
