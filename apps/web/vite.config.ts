import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Relative paths, so the site works from any folder on GitHub Pages.
export default defineConfig({ base: "./", plugins: [react()] });
