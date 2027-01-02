// @vitest-environment jsdom
import { GameSession } from "@bored/engine";
import type { BoardProps } from "@bored/ui";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Board } from "../src/Board.js";
import { scattergories, type Action, type Config, type View } from "../src/rules.js";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** One player's board, connected straight to the rules. */
function show(game: GameSession, id: string | null) {
  const props = (): BoardProps<View, Action, Config> => {
    const { view, canAct, active, result } = game.snapshot(id);
    const player = (p: string) => ({ id: p, name: p, color: "red", connected: true, isMe: p === id, team: null });
    return {
      view, canAct, active, result, player, me: id, config: scattergories.defaultConfig,
      players: game.players.map(player), totals: null, looks: {}, hosts: id === "Ann", host: player("Ann"),
      act: async (action) => {
        game.act(id!, action);
        rerender(<Board {...props()} />);
        return true;
      },
    };
  };
  const { rerender } = render(<Board {...props()} />);
  /** Shows what others did. */
  return () => rerender(<Board {...props()} />);
}

function begin() {
  const config = { ...scattergories.defaultConfig, questions: 2, letters: ["S"] };
  return new GameSession(scattergories, { players: ["Ann", "Bob"], config, gamesPlayed: 1 });
}

it("sends answers as they are typed", async () => {
  const game = begin();
  show(game, "Ann");
  const inputs = screen.getAllByRole<HTMLInputElement>("textbox");
  await act(async () => inputs[0]!.focus());
  fireEvent.change(inputs[0]!, { target: { value: "Snake" } });
  await act(async () => inputs[1]!.focus()); // leaving one sends it
  expect(game.snapshot("Ann").view.answers).toEqual(["Snake", ""]);
  fireEvent.change(inputs[1]!, { target: { value: "Tea" } });
  expect(screen.getByText("Must start with S")).toBeTruthy();
  expect(game.snapshot("Ann").view.answers[1]).toBe("");
  await act(() => new Promise((r) => setTimeout(r, 800)));
  expect(game.snapshot("Ann").view).toMatchObject({ answers: ["Snake", "Tea"] });
});

it("jumps past answers that are fine when pressing Enter", () => {
  show(begin(), "Ann");
  const inputs = screen.getAllByRole<HTMLInputElement>("textbox");
  inputs[0]!.focus();
  fireEvent.keyDown(inputs[0]!, { key: "Enter" });
  expect(document.activeElement).toBe(inputs[1]);
});

const collected = () => {
  vi.useFakeTimers();
  const game = begin();
  vi.advanceTimersByTime(120_000);
  for (const id of ["Ann", "Bob"]) game.act(id, { type: "write", answers: { 0: `S ${id}` }, editing: null, done: true });
  vi.useRealTimers();
  return game;
};

it("lets only the host move on", () => {
  show(collected(), "Bob");
  expect(screen.getAllByRole("radiogroup")).toHaveLength(1);
  expect(screen.queryByRole("button", { name: /Next/ })).toBeNull();
});

it("lets others vote, but not on their own answer", async () => {
  show(collected(), "Ann");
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

it("ends with the best answers", async () => {
  const game = collected();
  const update = show(game, "Ann");
  game.act("Bob", { type: "vote", question: 0, entry: game.snapshot("Bob").view.entries.findIndex((e) => !e.mine), vote: 2 });
  for (const question of [0, 1]) game.act("Ann", { type: "next", question });
  await act(async () => update());
  expect(screen.getByRole("heading", { name: "Best answers" })).toBeTruthy();
  expect(screen.getByText("S Ann", { exact: false })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Back to room" })).toBeTruthy();
});

it("shows spectators the sheet without letting them write", () => {
  show(begin(), null);
  expect(screen.getAllByRole<HTMLInputElement>("textbox").every((i) => i.disabled)).toBe(true);
  expect(screen.queryByRole("button")).toBeNull();
});

it("sends a half-typed answer when time runs out", async () => {
  vi.useFakeTimers();
  const game = begin();
  const update = show(game, "Ann");
  await act(() => vi.advanceTimersByTimeAsync(119_900));
  await act(async () => screen.getAllByRole("textbox")[0]!.focus());
  fireEvent.change(screen.getAllByRole("textbox")[0]!, { target: { value: "Sna" } });
  await act(() => vi.advanceTimersByTimeAsync(100)); // before the next draft would be sent
  expect(game.snapshot("Ann").view).toMatchObject({ phase: "collect", answers: ["", ""] });
  await act(async () => update());
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(game.snapshot("Ann").view.answers[0]).toBe("Sna");
});

it("keeps teammates off the question someone is on, and shows what they write", async () => {
  const config = { ...scattergories.defaultConfig, questions: 3, letters: ["S"], teams: true };
  const team = (id: string) => Number(id === "Cat");
  const game = new GameSession(scattergories, { players: ["Ann", "Bob", "Cat"], config, gamesPlayed: 1, team });
  const bob = (answers: Record<number, string>, editing: number | null) =>
    game.act("Bob", { type: "write", answers, editing, done: false });
  const update = show(game, "Ann");
  const inputs = screen.getAllByRole<HTMLInputElement>("textbox");
  bob({ 1: "Sun" }, 1);
  await act(async () => update());
  expect(document.body.textContent).toContain("Bob is answering");
  expect([inputs[1]!.value, inputs[1]!.disabled]).toEqual(["Sun", true]);

  await act(async () => inputs[0]!.focus());
  expect(game.snapshot("Bob").view.editing).toEqual([{ player: "Ann", question: 0 }]);
  fireEvent.change(inputs[0]!, { target: { value: "Snake" } });
  await act(async () => void fireEvent.keyDown(inputs[0]!, { key: "ArrowDown" }));
  expect(document.activeElement).toBe(inputs[2]); // past Bob's
  expect(game.snapshot("Bob").view).toMatchObject({ answers: ["Snake", "Sun", ""], editing: [{ question: 2 }] });

  bob({ 0: "Seal" }, 0);
  await act(async () => update());
  expect(inputs.map((i) => [i.value, i.disabled])).toEqual([["Seal", true], ["Sun", false], ["", false]]);
});
