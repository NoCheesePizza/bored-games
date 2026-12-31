import { build } from "esbuild";
import { sourceVersion } from "../../version.js";

await build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  external: ["bufferutil", "utf-8-validate"],
  define: { "process.env.SOURCE_VERSION": JSON.stringify(sourceVersion()) },
  outfile: "dist/index.cjs",
});
