// @vitest-environment jsdom
import { GameClient } from "@bored/client";
import { defineGame } from "@bored/engine";
import { createGameServer } from "@bored/server";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { defineGameUI, GameApp, type BoardProps } from "../src/index.js";

// jsdom does not implement dialogs.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute("open");
};

const race = defineGame({
  id: "race",
  name: "Race",
  minPlayers: 2,
  maxPlayers: 3,
  defaultConfig: { goal: 2 },
  config: z.object({ goal: z.number() }),
  action: z.number(),
  setup: ({ players, config }) => ({ players: [...players], turn: 0, steps: 0, goal: config.goal }),
  activePlayers: (s) => [s.players[s.turn % s.players.length]!],
  act: (s, _player, n) => {
    if (n > 1) throw new Error("bug");
    ++s.steps;
    ++s.turn;
  },
  view: ({ steps }) => ({ steps }),
  result: (s) => (s.steps >= s.goal ? { winners: [s.players[(s.turn - 1) % s.players.length]!] } : null),
});

const raceUI = defineGameUI({
  id: "race",
  Board: ({ view, canAct, act }: BoardProps<{ steps: number }, number, { goal: number }>) => {
    return (
      <>
        <p>Steps: {view.steps}</p>
        <button disabled={!canAct} onClick={() => void act(1)}>
          Step
        </button>
        <button onClick={() => void act(5)}>Bad move</button>
      </>
    );
  },
  Settings: ({ config, disabled, onChange }) => (
    <button disabled={disabled} onClick={() => onChange({ goal: config.goal + 1 })}>
      Goal {config.goal}
    </button>
  ),
  howToPlay: <p>Take steps.</p>,
});

const makeServer = () =>
  createGameServer({ games: [race], origins: "*", pingIntervalMs: 100, pingTimeoutMs: 300, saveIntervalMs: 10, logError: () => {} });

let server: ReturnType<typeof makeServer>;
let port: number;
const clients: GameClient[] = [];
const user = userEvent.setup();

beforeEach(async () => {
  localStorage.clear();
  history.replaceState(null, "", "/");
  vi.stubGlobal("confirm", () => true);
  server = makeServer();
  port = await server.listen(0);
});
afterEach(async () => {
  cleanup();
  for (const client of clients.splice(0)) client.close();
  await server.close();
});

/** One player's whole screen. */
function open(profile: string) {
  // Everyone here shares one page, but a new player starts from the beginning.
  history.replaceState(null, "", "/");
  const client = new GameClient({ url: `http://127.0.0.1:${port}`, profile, connectTimeoutMs: 1000 });
  clients.push(client);
  const { container } = render(<GameApp client={client} games={[raceUI]} />);
  const view = within(container);
  const button = (name: string | RegExp) => view.findByRole<HTMLButtonElement>("button", { name }, { timeout: 4000 });
  return {
    client,
    view,
    button,
    press: async (name: string | RegExp) => {
      const found = await button(name);
      await waitFor(() => expect(found.disabled).toBe(false));
      await user.click(found);
    },
    see: (text: string | RegExp) => view.findByText(text, { exact: false }, { timeout: 4000 }),
    type: async (label: string, text: string) => {
      const input = view.getByLabelText(label);
      await user.clear(input);
      await user.type(input, text);
    },
  };
}

async function openRoom() {
  const ann = open("ann");
  await ann.type("Your name", "Ann");
  await ann.press(/^Race/);
  await ann.press("Play");
  await ann.press("Create room");
  await ann.see("Waiting for 1 more player");
  const bob = open("bob");
  await bob.type("Your name", "Bob");
  await bob.type("Room code", ann.client.getState().room!.code.toLowerCase());
  await bob.press("Join");
  await bob.see("Waiting for Ann to start");
  return { ann, bob };
}

it("goes from an empty page to a finished game and back", async () => {
  const { ann, bob } = await openRoom();
  expect((await bob.button("Goal 2")).disabled).toBe(true);
  await ann.press("Goal 2");
  await bob.see("Goal 3");
  await ann.press("Start game");
  await ann.see("Your turn");
  await bob.see("Waiting for Ann");
  await ann.press("Step");
  await bob.press("Step");
  await ann.press("Step");
  await ann.see("You won!");
  await bob.see("Ann won");
  await ann.press("Play again");
  await ann.press("Step");
  await bob.press("Step");
  await ann.press("Step");
  await bob.press("Scores");
  await bob.see("Total after 2 games");
  expect(bob.view.queryByRole("button", { name: "Reset" })).toBeNull(); // only the leader can
  await bob.press("Close");
  await ann.press("Back to lobby");
  await bob.see("Waiting for Ann to start");
  await bob.see("Total after 2 games");
  await ann.press("Reset");
  await waitFor(() => expect(bob.view.queryByText(/Total after/)).toBeNull());
}, 15_000);

it("has a menu for each game, which remembers results", async () => {
  const { ann, bob } = await openRoom();
  await ann.press("Start game");
  await ann.press("Step");
  await bob.press("Step");
  await bob.see("You won!");
  await ann.press("Menu");
  await ann.press("Leave room");
  await ann.see("2 to 3 players"); // back at the game's menu
  await ann.press("Leaderboard");
  const lines = (await ann.view.findAllByRole("row")).map((row) => row.textContent);
  expect(lines).toEqual(["PlayerWonPlayed", "Bob11", "Ann01"]);
  await ann.press("Close");
  await ann.press("Settings");
  await user.click(ann.view.getByLabelText("Sound"));
  expect(localStorage.getItem("bored-games:muted")).toBe("yes");
  await ann.press("Close");
  await ann.press("How to play");
  await ann.see("Take steps.");
  await ann.press("Close");
  await ann.press("Quit");
  await ann.see("Join a room"); // the list of games
}, 15_000);

it("shows why a move failed", async () => {
  const { ann } = await openRoom();
  await ann.press("Start game");
  await ann.press("Bad move");
  await ann.see("Something went wrong");
}, 15_000);

it("resumes after the server restarts, from one press", async () => {
  const { ann, bob } = await openRoom();
  await ann.press("Start game");
  await ann.press("Step");
  await bob.see("Steps: 1");
  await server.close();
  await ann.see("reconnecting");
  expect(ann.view.getByText("Steps: 1")).toBeTruthy(); // the board stays on screen
  server = makeServer();
  await server.listen(port);
  await bob.see("The server restarted");
  await ann.press("Resume");
  await bob.see("Steps: 1");
  await bob.press("Step");
}, 20_000);

it("pauses, carries on, and explains who is missing", async () => {
  const { ann, bob } = await openRoom();
  await ann.press("Start game");
  await ann.press("Menu");
  await ann.press("Pause");
  await bob.see("Paused.");
  expect((await ann.button("Step")).disabled).toBe(true);
  await bob.press("Carry on");
  await ann.press("Step");
}, 15_000);

it("offers to continue after someone leaves, and lets them back in", async () => {
  const { ann, bob } = await openRoom();
  await ann.press("Start game");
  await ann.press("Step");
  await bob.press("Menu");
  await bob.press("Leave room");
  await ann.see("ended because Bob left");
  await ann.press("Continue last game");
  await ann.see("Paused. Waiting for Bob");
  await bob.type("Room code", ann.client.getState().room!.code);
  await bob.press("Join");
  await bob.press("Step");
  await bob.see("You won!");
}, 15_000);

it("gives a seat back on another device", async () => {
  const { ann, bob } = await openRoom();
  await ann.press("Start game");
  await ann.press("Step");
  bob.client.close();
  const phone = open("phone");
  await phone.type("Your name", "Bob");
  await phone.type("Room code", ann.client.getState().room!.code);
  await phone.press("Join");
  await phone.press("Menu");
  await phone.press("That's me");
  await phone.press("Step");
  await phone.see("You won!");
}, 15_000);

it("keeps the menu when a board crashes", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { ann } = await openRoom();
  await ann.press("Start game");
  cleanup();
  const Broken = () => {
    throw new Error("broken board");
  };
  render(<GameApp client={ann.client} games={[{ ...raceUI, Board: Broken }]} />);
  await screen.findByText("hit a problem", { exact: false });
  expect(screen.getByRole("button", { name: "Menu" })).toBeTruthy();
}, 15_000);
