import { expect, it } from "vitest";
import { markName, plainNames, splitNames } from "../src/index.js";

it("finds the names that were marked in a sentence, and only those", () => {
  const text = `${markName("Clay", 2)} gave ${markName("Bo", "var(--x)")} 1 Clay.`;
  expect(splitNames(text)).toEqual([{ name: "Clay", color: "2" }, " gave ", { name: "Bo", color: "var(--x)" }, " 1 Clay."]);
  expect(plainNames(text)).toBe("Clay gave Bo 1 Clay.");
  expect(splitNames("Nobody")).toEqual(["Nobody"]);
});
