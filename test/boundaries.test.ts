import { existsSync, globSync, readdirSync, readFileSync } from "node:fs";
import { games as serverGames } from "../apps/server/src/games.js";
import { games as webGames } from "../apps/web/src/games.js";
import { expect, it } from "vitest";

// Keeps the rules in AGENTS.md true. Read "Where code goes" there if one of these fails.
const folders = readdirSync("games").filter((name) => existsSync(`games/${name}/package.json`));

const NOT_IN_GAMES: [RegExp, string][] = [
  [/from\s+["'](@bored\/(client|server|protocol)|socket\.io)/, "connection code belongs in the networking packages"],
  [/\bnew WebSocket\b|\bfetch\(/, "games must not make their own connections"],
  [/\blocalStorage\b|\bsessionStorage\b/, "saving belongs in the networking packages"],
  [/from\s+["'][./]+\/games\//, "games must not depend on each other"],
];
const NOT_IN_RULES: [RegExp, string][] = [
  [/\bMath\.random\b/, "use ctx.random"],
  [/\bDate\.now\b|\bnew Date\(\)/, "use ctx.now"],
  [/\bset(Timeout|Interval)\b/, "use ctx.setTimer"],
  [/from\s+["'](react|@bored\/ui)/, "rules must not contain UI"],
];

it.each(folders)("%s keeps to its rules and board", (name) => {
  for (const file of globSync(`games/${name}/src/**/*.{ts,tsx}`)) {
    const source = readFileSync(file, "utf8");
    const checks = /(rules|bots)\.ts$/.test(file) ? [...NOT_IN_GAMES, ...NOT_IN_RULES] : NOT_IN_GAMES;
    for (const [pattern, reason] of checks) expect(pattern.test(source), `${file}: ${reason}`).toBe(false);
  }
});

it("registers every game with both the server and the website", () => {
  expect(serverGames).toHaveLength(folders.length);
  expect(webGames.map((g) => g.id).sort()).toEqual(serverGames.map((g) => g.id).sort());
});

it("lists every part of the 3D table in its guide", () => {
  const guide = readFileSync("packages/table/README.md", "utf8");
  for (const file of globSync("packages/table/src/*.tsx")) {
    for (const [, name] of readFileSync(file, "utf8").matchAll(/export function (\w+)/g)) {
      expect(guide, `${name} is missing from packages/table/README.md`).toContain(`\`${name}\``);
    }
  }
});

it("lists every UI block in the UI guide", () => {
  const guide = readFileSync("packages/ui/README.md", "utf8");
  for (const file of globSync("packages/ui/src/blocks/*.tsx")) {
    for (const [, name] of readFileSync(file, "utf8").matchAll(/export (?:function|const) (\w+)/g)) {
      if (name === "ToastProvider" || name === "playerColor") continue; // used by the frame
      expect(guide, `${name} is missing from packages/ui/README.md`).toContain(`\`${name}\``);
    }
  }
});
