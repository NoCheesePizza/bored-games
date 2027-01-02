// @vitest-environment jsdom
import { GameClient } from "@bored/client";
import { defineGame, defineWalkthrough, withBots } from "@bored/engine";
import { createGameServer } from "@bored/server";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { setPref } from "../src/prefs.js";
import axe from "axe-core";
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
  onSkip: (state) => void ++state.turn,
  view: ({ steps }) => ({ steps }),
  result: (s) => (s.steps >= s.goal ? { winners: [s.players[(s.turn - 1) % s.players.length]!] } : null),
});

const withRobots = withBots(race, ["Slow", "Fast"].map((name) => ({ id: name.toLowerCase(), name, *choose() { return name === "Fast" ? 1 : null; } })));

const raceUI = defineGameUI({
  id: "race",
  settings: [{ key: "goal", label: "Finish line", range: (players) => [1, players * 2] }],
  looks: [{ key: "track", label: "Track", options: [{ value: "grass", label: "Grass" }, { value: "sand", label: "Sand" }] }],
  Board: ({ view, canAct, act, looks }: BoardProps<{ steps: number }, number, { goal: number }>) => {
    return (
      <>
        <p>Steps: {view.steps}</p>
        <p>Running on {looks.track}</p>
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
  walkthrough: async () =>
    defineWalkthrough({
      rules: race,
      others: [{ id: "bot", name: "Robo" }],
      chapters: () => [
        { title: "Basics", prepare: () => {}, lessons: [{ title: "The goal", text: "Be first." }, { title: "Go", text: "Press Step.", moves: [1], hint: "Not that one" }] },
        { title: "The end", prepare: () => {}, lessons: [{ title: "Bye", text: "That is all." }] },
      ],
    }),
});

const tableUI = defineGameUI({ ...raceUI, id: "table", endsInRoom: true });

/** Every player is on the same page here, so rules about the page as a whole do not apply. */
const perPlayer = Object.fromEntries(["region", "landmark-unique", "landmark-no-duplicate-main", "landmark-no-duplicate-banner"].map((id) => [id, { enabled: false }]));

/** What breaks the accessibility rules. Colours are checked in test/contrast.test.ts. */
const problems = async (container: HTMLElement) =>
  (await axe.run(container, { rules: { "color-contrast": { enabled: false }, ...perPlayer } })).violations.map(
    (v) => `${v.help}: ${v.nodes[0]!.html}`,
  );

// A slow computer can freeze for a moment, which must not count as losing the connection. Tests that need that close it themselves.
const makeServer = () =>
  createGameServer({ games: [withRobots, { ...race, id: "table", name: "Table" }], origins: "*", pingTimeoutMs: 20_000, saveIntervalMs: 10, seatHoldMs: 300, botPauseMs: 10, logError: () => {} });

let server: ReturnType<typeof makeServer>;
let port: number;
const clients: GameClient[] = [];
const user = userEvent.setup();

beforeEach(async () => {
  localStorage.clear();
  setPref("game", "");
  setPref("looks", {});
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

const ACKNOWLEDGE = "See the table";

/** One player's whole screen. */
function open(profile: string) {
  // Everyone here shares one page, but a new player starts from the beginning.
  history.replaceState(null, "", "/");
  const client = new GameClient({ url: `http://127.0.0.1:${port}`, profile, connectTimeoutMs: 1000 });
  clients.push(client);
  const { container } = render(<GameApp client={client} games={[raceUI, tableUI]} />);
  const view = within(container);
  const button = (name: string | RegExp) => view.findByRole<HTMLButtonElement>("button", { name }, { timeout: 10_000 });
  return {
    client,
    container,
    view,
    button,
    press: async (name: string | RegExp) => {
      const found = await button(name);
      await waitFor(() => expect(found.disabled).toBe(false));
      await user.click(found);
    },
    // A sentence can have names in it, which are elements of their own.
    see: (text: string) => {
      const has = (element: Element | null) => !!element?.textContent?.replace(/\s+/g, " ").toLowerCase().includes(text.toLowerCase());
      return view.findByText((_, element) => has(element) && ![...element!.children].some(has), {}, { timeout: 10_000 });
    },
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
  await ann.press("Create room");
  await ann.see("Waiting for 1 more player");
  const bob = open("bob");
  await bob.type("Your name", "Bob");
  await bob.type("Search by code, game or player", ann.client.getState().room!.code.toLowerCase());
  await bob.press(/^(?!Close).*Ann's room/);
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
  // Everyone says for themselves that they have seen how it ended.
  expect(ann.view.queryByRole("button", { name: "Back to room" })).toBeNull();
  await ann.button(ACKNOWLEDGE);
  expect(await problems(ann.container)).toEqual([]);
  await ann.press(ACKNOWLEDGE);
  await ann.press("Back to room");
  await ann.see("You won!");
  await ann.press("Start game");
  await ann.press("Step"); // Bob was still looking at the last game
  await bob.press("Step");
  await ann.press("Step");
  await bob.press(ACKNOWLEDGE);
  await bob.press("Scores");
  await bob.see("After 2 games");
  expect(bob.view.queryByRole("button", { name: "Reset" })).toBeNull(); // only the host can
  await bob.press("Close");
  await ann.press(ACKNOWLEDGE);
  await ann.press("Back to room");
  await bob.press("Back to room");
  await bob.see("Waiting for Ann to start");
  await bob.see("After 2 games");
  await ann.press("Reset");
  await waitFor(() => expect(bob.view.queryByText(/Total after/)).toBeNull());
}, 60_000);

it("lets the host change the game, and goes straight back to the room if it asks for that", async () => {
  const { ann, bob } = await openRoom();
  for (const name of ["Change game", "Saved games"]) expect(bob.view.queryByRole("button", { name })).toBeNull();
  await ann.press("Change game");
  expect(await problems(ann.container)).toEqual([]);
  await ann.press(/^Table/);
  await bob.see("Table");
  await ann.press("How to play");
  await ann.see("Take steps.");
  await ann.press("Close");
  expect(await problems(ann.container)).toEqual([]);
  await ann.press("Start game");
  await ann.press("Step");
  expect(await problems(ann.container)).toEqual([]);
  await bob.press("Step");
  await ann.see("Bob won");
  await ann.button("Start game");
}, 60_000);

it("lists rooms, and lets anyone close one", async () => {
  const { ann } = await openRoom();
  const cat = open("cat");
  await cat.see("Race, not started");
  await cat.see("Ann Bob (2 of 2 here)");
  expect(await problems(cat.container)).toEqual([]);
  await cat.type("Search by code, game or player", "nothing");
  await cat.see("No room matches");
  await cat.type("Search by code, game or player", "bob");
  await cat.type("Your name", " ");
  await cat.press(/^(?!Close).*Ann's room/);
  await cat.see("Enter your name first");
  await cat.press("Close Ann's room");
  await cat.see("There are no rooms yet");
  await ann.see("That room was closed");
}, 60_000);

it("keeps personal settings", async () => {
  const ann = open("ann");
  await ann.press("Your settings");
  await user.click(ann.view.getByLabelText("Sound"));
  expect(localStorage.getItem("bored-games:muted")).toBe("yes");
  expect(await problems(ann.container)).toEqual([]);
}, 60_000);

it("lets each player choose how a game looks", async () => {
  const { ann, bob } = await openRoom();
  await bob.press("Your settings");
  await user.selectOptions(bob.view.getByLabelText("Track"), "Sand");
  expect(JSON.parse(localStorage.getItem("bored-games:looks")!)).toEqual({ race: { track: "sand" } });
  await bob.press("Close");
  await ann.press("Start game");
  await bob.see("Running on sand");
}, 60_000);

it("shows why a move failed", async () => {
  const { ann } = await openRoom();
  await ann.press("Start game");
  await ann.press("Bad move");
  await ann.see("Something went wrong");
}, 60_000);

it("carries on after the server restarts, once the host loads the save", async () => {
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
  expect(await problems(ann.container)).toEqual([]);
  expect(ann.view.queryByText("Saved games")).toBeNull();
  await ann.press("Create room");
  await ann.press("Saved games");
  await ann.see("Ann Bob");
  expect(await problems(ann.container)).toEqual([]);
  await ann.press("Load");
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
}, 60_000);

it("offers to continue after someone leaves, and lets them back in", async () => {
  const { ann, bob } = await openRoom();
  await ann.press("Start game");
  await ann.press("Step");
  await bob.press("Menu");
  await bob.press("Leave room");
  await ann.see("ended because Bob left");
  await ann.press("Continue last game");
  await ann.see("Paused. Waiting for Bob");
  await bob.press(/^(?!Close).*Ann's room/);
  await bob.press("Step");
  await bob.see("You won!");
}, 60_000);

it("gives a seat back on another device", async () => {
  const { ann, bob } = await openRoom();
  await ann.press("Start game");
  await ann.press("Step");
  bob.client.close();
  const phone = open("phone");
  await phone.type("Your name", "Bob");
  await phone.press(/^(?!Close).*Ann's room/);
  await phone.press("Take a seat"); // once Bob has been gone for a while
  await phone.see("This game has already started");
  expect(await problems(phone.container)).toEqual([]);
  await phone.press("Watch");
  await phone.see("You are watching until the next game");
  await phone.press("Take a seat");
  await phone.press("Take over from Bob");
  await phone.press("Step");
  await phone.see("You won!");
}, 60_000);

it("lets the host skip someone who is gone, and warns before starting without them", async () => {
  const { ann, bob } = await openRoom();
  const cat = open("cat");
  await cat.type("Your name", "Cat");
  await cat.press(/^(?!Close).*Ann's room/);
  await ann.press("Start game");
  await ann.press("Step");
  bob.client.close();
  await ann.see("Bob is disconnected, and it is their turn");
  expect(cat.view.queryByRole("button", { name: "Skip turn" })).toBeNull();
  expect(await problems(ann.container)).toEqual([]);
  await ann.press("Skip turn");
  await cat.press("Step");
  await cat.press(ACKNOWLEDGE);
  await cat.press("Back to room");
  await ann.press(ACKNOWLEDGE);
  await ann.press("Back to room");
  const ask = vi.fn(() => false);
  vi.stubGlobal("confirm", ask);
  await ann.press("Start game");
  expect(ask).toHaveBeenCalledWith("Bob is disconnected and would miss this game. Start without them?");
  expect(ann.client.getState().room!.status).toBe("finished");
}, 60_000);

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
}, 60_000);

it("lets people who only watch follow someone else's walkthrough", async () => {
  const { ann, bob } = await openRoom();
  const tv = open("tv");
  await tv.type("Your name", "TV");
  await tv.press(/^(?!Close).*Ann's room/);
  await user.click(await within(tv.container).findByRole("checkbox", { name: /Just watch/ }));
  await ann.press("Learn by playing");
  await tv.see("Watching Ann");
  await tv.see("The goal");
  expect(tv.view.queryByRole("button", { name: "Continue" })).toBeNull();
  await ann.press("Continue");
  await tv.see("Press Step.");
  expect(await problems(tv.container)).toEqual([]);
  await ann.press("Step");
  await tv.see("Ann has finished this part");
  await tv.see("Steps: 1");

  await tv.press("Watch Bob");
  await tv.see("The goal");
  await bob.press("Continue");
  await tv.see("Press Step.");
  await tv.press("Try it myself");
  await tv.press("Continue");
  await tv.press("Watch Ann");
  await bob.press("Step");
  // Nobody waits for the one watching.
  await tv.see("Bye");
  expect(ann.client.getState().room!.walkthrough!.steps).toEqual({});
}, 60_000);

it("teaches everyone at the same time, each on their own board", async () => {
  const { ann, bob } = await openRoom();
  expect(bob.view.queryByRole("button", { name: "Learn by playing" })).toBeNull();
  await ann.press("Learn by playing");
  await ann.press("Continue");
  await ann.see("Press Step.");
  expect(await problems(ann.container)).toEqual([]);
  await ann.press("Bad move");
  await ann.see("Not that one");
  await ann.press("Step");
  await ann.see("Waiting for Bob");
  await bob.see("The goal");
  await bob.press("Continue");
  await bob.press("Step");
  await ann.see("Bye");
  await bob.press("Skip");
  await bob.see("Ann is in the walkthrough");
  await bob.press("Join in");
  await bob.see("Bye");
  await ann.press("Finish");
  await ann.press("Don't wait");
  await bob.see("Ready for a real game?");
  await ann.press("Start game");
  await ann.see("Your turn");
}, 60_000);

it("lets the host add bots and say how good they are", async () => {
  const ann = open("ann");
  await ann.type("Your name", "Ann");
  await ann.press("Create room");
  const line = await ann.view.findByLabelText<HTMLSelectElement>("Finish line");
  expect([...line.options].map((o) => o.value)).toEqual(["1", "2", "3", "4"]);
  await ann.press("Add bot");
  await ann.press("Add bot");
  await waitFor(() => expect(line.options).toHaveLength(6));
  expect((await ann.button("Add bot")).disabled).toBe(true);
  const levels = ann.view.getAllByLabelText<HTMLSelectElement>(/^How good/);
  expect(levels.map((l) => l.value)).toEqual(["slow", "slow"]);
  expect(await problems(ann.container)).toEqual([]);
  await user.selectOptions(levels[0]!, "fast");
  await waitFor(() => expect(levels[0]!.value).toBe("fast"));
  await ann.press(/Start game/);
  await ann.press("Step");
  await ann.see("Steps: 2");
});
