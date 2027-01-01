import { rehearse } from "@bored/engine";
import { expect, it } from "vitest";
import { walkthrough } from "../src/walkthrough.js";

it("can be finished by following the lessons", () => {
  expect(rehearse(walkthrough)).toHaveLength(walkthrough.chapters("me").length);
});
