import { defineGame } from "@bored/engine";
import { expect, it, vi } from "vitest";
import { z } from "zod";
import type { GameClient } from "../src/index.js";
import { setup } from "./helpers.js";

it("remembers what players had in earlier games, even in another room or on another server", async () => {
  const game = defineGame({
    id: "quiz",
    name: "Quiz",
    minPlayers: 1,
    maxPlayers: 2,
    defaultConfig: {},
    config: z.object({}),
    action: z.number(),
    setup: ({ remembered }) => ({ had: [...remembered], question: `q${remembered.length + 1}` }),
    activePlayers: () => [],
    remember: (s) => [s.question],
    act: () => {},
    view: (s) => s,
    result: () => ({ winners: [] }),
  });
  const { connect, restart } = await setup({ games: [game] });
  const [a, b] = [connect("a"), connect("b")] as unknown as GameClient<{ had: string[] }>[];
  const had = (client: GameClient<{ had: string[] }>) => client.getState().room?.game?.view.had;
  await a!.createRoom("quiz", "Ann");
  await a!.start();
  await a!.start();
  expect(had(a!)).toEqual(["q1"]);
  await a!.leaveRoom();
  await restart();

  await b!.createRoom("quiz", "Bob");
  await a!.joinRoom(b!.getState().room!.code, "Ann");
  await vi.waitFor(async () => {
    await b!.start();
    expect(had(b!)).toContain("q2"); // only Ann had this one
  });
}, 15_000);
