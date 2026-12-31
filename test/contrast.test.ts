import { readFileSync } from "node:fs";
import { games } from "../apps/web/src/games.js";
import { expect, it } from "vitest";

// WCAG 2.2 level AA: 4.5 to 1 for text, and 3 to 1 for the edges of things to press or type in.
const css = readFileSync("packages/ui/src/styles.css", "utf8");
const variables = (text: string) => Object.fromEntries([...text.matchAll(/(--bg-[\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
const light = variables(css.slice(0, css.indexOf("@media (prefers-color-scheme: dark)")));
const dark = { ...light, ...variables(css.slice(css.indexOf("@media (prefers-color-scheme: dark)"), css.indexOf("*, *::before"))) };

type Color = [number, number, number];
const parse = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Color;
const mix = (a: Color, b: Color, amount: number) => a.map((v, i) => v * (1 - amount) + b[i]! * amount) as Color;
const brightness = (color: Color) => {
  const [r, g, b] = color.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as Color;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Color, b: Color) => {
  const [x, y] = [brightness(a), brightness(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

const themes: [string, Record<string, string>][] = [["light", light], ["dark", dark]];
for (const { id, theme } of games) {
  if (theme) themes.push([id, { ...dark, ...(theme as Record<string, string>) }]);
}

it.each(themes)("has readable colours: %s", (_name, theme) => {
  const c = (name: string) => parse(theme[`--bg-${name}`]!);
  const weak: string[] = [];
  const check = (what: string, a: Color, b: Color, least: number) => {
    const ratio = contrast(a, b);
    if (ratio < least) weak.push(`${what}: ${ratio.toFixed(2)}, needs ${least}`);
  };
  const button = mix(c("surface"), c("ink"), 0.09);
  const bar = mix(c("surface"), c("accent"), 0.16);
  for (const [name, behind] of [["table", c("table")], ["surface", c("surface")], ["sunken", c("sunken")], ["button", button], ["bar", bar]] as const) {
    for (const text of ["ink", "muted"]) check(`${text} on ${name}`, c(text), behind, 4.5);
  }
  for (const name of ["surface", "sunken"]) {
    for (const text of ["accent", "danger", "good", ...Array.from({ length: 8 }, (_, i) => `player-${i + 1}`)]) {
      check(`${text} on ${name}`, c(text), c(name), 4.5);
    }
  }
  check("danger on button", c("danger"), button, 4.5);
  for (const fill of ["accent", "good", "danger", "muted"]) check(`chosen ${fill}`, c("on-accent"), c(fill), 4.5);
  check("low timer", c("surface"), c("danger"), 4.5);
  check("notice", c("warn-ink"), c("warn-surface"), 4.5);
  check("field edge", mix(c("sunken"), c("ink"), 0.45), c("surface"), 3);
  expect(weak).toEqual([]);
});
