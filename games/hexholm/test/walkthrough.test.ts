import { rehearse } from "@bored/engine";
import { expect, it } from "vitest";
import { walkthrough } from "../src/walkthrough.js";

it("can be finished by following the lessons", () => {
  expect(rehearse(walkthrough)).toHaveLength(walkthrough.chapters("me").length);
});

it("fits on a phone", () => {
  for (const { lessons } of walkthrough.chapters("me")) for (const { title, text } of lessons) expect(text.length, title).toBeLessThanOrEqual(195);
});
