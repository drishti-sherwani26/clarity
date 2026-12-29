import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
export default defineConfig({
  plugins: [
    react(),
    tailwind(),
    {
      name: "clarity-offline-assets",
      apply: "build",
      writeBundle(options, bundle) {
        const paths = Object.keys(bundle)
          .filter((path) => path.startsWith("assets/"))
          .map((p) => "/" + p);
        const version = createHash("sha256")
          .update(paths.join())
          .digest("hex")
          .slice(0, 12);
        const sw = readFileSync("public/sw.js", "utf8")
          .replace("/*ASSETS*/", paths.map((p) => JSON.stringify(p)).join(","))
          .replace("clarity-static-dev", "clarity-static-" + version);
        writeFileSync(join(options.dir || "dist", "sw.js"), sw);
      },
    },
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          motion: ["motion/react"],
          markdown: ["react-markdown"],
        },
      },
    },
  },
});
