// Copies the questions from the published Google Docs into src/bank.ts.
// Run it with: npm run bank -w @bored/game-scattergories
import { writeFileSync } from "node:fs";

const DOCS = {
  categories: "2PACX-1vQBmAtv8p3bzHsJv8wHdsqwdAp_rAXw-8PMV2vWwaTvvkEe6AOCriE04BY4WoP681xo_advjQP_7oF2",
  words: "2PACX-1vSFl8EhS7OlDklM4sLGLSh6SiLPrKlkc55IscpAXAI_B1BzaI4SShD5IeOGVBdqaTfVnQqm0DHiJH-S",
};
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', eacute: "é", ndash: "-", mdash: "-", hellip: "..." };

const toText = (html) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(code))
    .replace(/&(\w+);/g, (all, name) => NAMED[name] ?? all)
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim();

/** A note at the top of both documents. */
const NOTE = "Drive API no tabs";

/** One line for each paragraph. */
async function lines(id) {
  const response = await fetch(`https://docs.google.com/document/d/e/${id}/pub`);
  if (!response.ok) throw new Error(`Google Docs answered ${response.status}`);
  const html = await response.text();
  const body = html.slice(html.indexOf('id="contents"'));
  const found = [...body.matchAll(/<(p|li)\b[^>]*>(.*?)<\/\1>/gs)]
    .map((m) => toText(m[2]))
    .filter((line) => line && line !== NOTE);
  if (found.length < 50) throw new Error("The document looks empty, so nothing was changed");
  return found;
}

const [categoryLines, wordLines] = await Promise.all([lines(DOCS.categories), lines(DOCS.words)]);
const categories = new Map();
for (const line of categoryLines) {
  const [text, ...topics] = line.split("^").map((part) => part.trim());
  if (text) categories.set(text, topics.filter(Boolean));
}
const words = [...new Set(wordLines.map((word) => word.toLowerCase()))];

writeFileSync(
  new URL("../src/bank.ts", import.meta.url),
  `// Made by scripts/update-bank.mjs from the Google Docs. Edit those instead, then run it again.

/** A category, then its topics. */
export const CATEGORIES: [text: string, ...topics: string[]][] = [
${[...categories].map(([text, topics]) => `  ${JSON.stringify([text, ...topics])},`).join("\n")}
];

/** The words that answers are added to in the compound words game. */
export const WORDS: string[] = [
${words.map((word) => `  ${JSON.stringify(word)},`).join("\n")}
];
`,
);
console.log(`${categories.size} categories and ${words.length} words`);
