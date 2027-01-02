import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// GitHub's computers are several times slower than most, so the limits only catch tests that are stuck.
export default defineConfig({ plugins: [react()], test: { testTimeout: 30_000 } });
