import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { sourceVersion } from "../../version.js";

const version = sourceVersion();

export default defineConfig({
  // Relative paths, so the site works from any folder on GitHub Pages.
  base: "./",
  define: { "import.meta.env.VITE_SOURCE_VERSION": JSON.stringify(version) },
  plugins: [
    react(),
    {
      // Lets an open page find out whether a newer one is online.
      name: "version-file",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "version.txt", source: version });
      },
    },
  ],
});
