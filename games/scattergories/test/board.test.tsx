// @vitest-environment jsdom
import { GameSession } from "@bored/engine";
import type { BoardProps } from "@bored/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { Board } from "../src/Board.js";
import { scattergories, type Action, type Config, type View } from "../src/rules.js";

afterEach(cleanup);

/** One player's board, connected straight to the rules. */
function show(game: GameSession, id: string | null) {
  const props = (): BoardProps<View, Action, Config> => {
    const { view, canAct, active, result } = game.snapshot(id);
    const player = (p: string) => ({ id: p, name: p, color: "red", connected: true, isMe: p === id });
    return {
      view, canAct, active, result, player, me: id, config: scattergories.defaultConfig,
      players: game.players.map(player), totals: null,
      act: async (action) => {
        game.act(id!, action);
        rerender(<Board {...props()} />);
        return true;
      },
    };
  };
  const { rerender } = render(<Board {...props()} />);
}

function begin() {
  const config = { ...scattergories.defaultConfig, questions: 2, letter: "S" };
  return new GameSession(scattergories, { players: ["Ann", "Bob"], config, gamesPlayed: 1 });
}

it("sends answers as they are typed, and on Done", async () => {
  const game = begin();
  show(game, "Ann");
  const inputs = screen.getAllByRole<HTMLInputElement>("textbox");
  fireEvent.change(inputs[0]!, { target: { value: "Snake" } });
  fireEvent.change(inputs[1]!, { target: { value: "Tea" } });
  expect(screen.getByText("Must start with S")).toBeTruthy();
  expect(game.snapshot("Ann").view.myAnswers).toEqual([]);
  await act(() => new Promise((r) => setTimeout(r, 800)));
  expect(game.snapshot("Ann").view).toMatchObject({ myAnswers: ["Snake", "Tea"], iAmDone: false });
  await act(async () => screen.getByRole("button", { name: "Done" }).click());
  expect(game.snapshot("Ann").view.iAmDone).toBe(true);
  expect(inputs[0]!.disabled).toBe(true);
});

it("jumps past answers that are fine when pressing Enter", () => {
  show(begin(), "Ann");
  const inputs = screen.getAllByRole<HTMLInputElement>("textbox");
  inputs[0]!.focus();
  fireEvent.keyDown(inputs[0]!, { key: "Enter" });
  expect(document.activeElement).toBe(inputs[1]);
});

it("lets others vote, but not on their own answer", async () => {
  const game = begin();
  for (const id of ["Ann", "Bob"]) game.act(id, { type: "write", answers: [`S ${id}`], done: true });
  show(game, "Ann");
  expect(screen.getAllByRole("radiogroup")).toHaveLength(1);
  await act(async () => screen.getByRole("radio", { name: "+1" }).click());
  expect(screen.getByText("1 point")).toBeTruthy();
  const next = () => screen.getByRole<HTMLButtonElement>("button", { name: /Next/ });
  expect(next().disabled).toBe(true); // too soon
  await act(() => new Promise((r) => setTimeout(r, 1100)));
  await act(async () => next().click());
  expect(next().disabled).toBe(true);
  expect(screen.getByText(/Nobody has an answer/)).toBeTruthy();
});

it("shows spectators the sheet without letting them write", () => {
  show(begin(), null);
  expect(screen.getAllByRole<HTMLInputElement>("textbox").every((i) => i.disabled)).toBe(true);
  expect(screen.queryByRole("button")).toBeNull();
});
