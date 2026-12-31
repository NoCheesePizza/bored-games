import { createHash } from "node:crypto";
import { globSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

/**
 * Identifies the code that the website and the server have to agree on: messages and rules. Both builds include it, so
 * they can tell when only one of them has been updated. Changes to anything else do not affect it.
 */
export function sourceVersion(): string {
  const files = globSync(["packages/{engine,protocol,server}/src/**/*.ts", "games/*/src/**/*.ts"], { cwd: root });
  const hash = createHash("sha256");
  for (const file of files.map((f) => f.replaceAll("\\", "/")).sort()) {
    hash.update(`${file}\n${readFileSync(join(root, file), "utf8").replaceAll("\r\n", "\n")}\n`);
  }
  return hash.digest("hex").slice(0, 12);
}
