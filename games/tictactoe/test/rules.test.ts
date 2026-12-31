import { GameSession } from "@bored/engine";
import { expect, it } from "vitest";
import { tictactoe } from "../src/rules.js";

function play(cells: number[]) {
  const game = new GameSession(tictactoe, { players: ["a", "b"], config: {} });
  for (const cell of cells) game.act(game.snapshot(null).active[0]!, { cell });
  return game;
}

it("is won with three in a row", () => {
  const first = play([]).snapshot(null).view.first;
  expect(["a", "b"]).toContain(first);
  const game = play([0, 3, 1, 4, 2]);
  expect(game.result!.winners).toEqual([game.snapshot(null).view.first]);
  expect(game.snapshot(null).view.line).toEqual([0, 1, 2]);
});

it("is drawn when the board fills up", () => {
  expect(play([0, 1, 2, 4, 3, 5, 7, 6, 8]).result).toEqual({ winners: [], reason: "The board is full" });
});

it("refuses a square that is taken", () => {
  expect(() => play([4, 4])).toThrow("taken");
});

it("lets a turn be skipped, keeping everyone's marks", () => {
  const game = play([0, 3]);
  const { first } = game.snapshot(null).view;
  const second = first === "a" ? "b" : "a";
  game.skip(first);
  game.act(second, { cell: 4 });
  game.act(first, { cell: 8 });
  game.act(second, { cell: 5 });
  expect(game.result!.winners).toEqual([second]);
});
