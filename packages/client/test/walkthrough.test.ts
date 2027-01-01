import { expect, it } from "vitest";
import { loadLast, startGame, until } from "./helpers.js";

it("goes on to the next chapter once everyone has finished", async () => {
  const { a, b, connect } = await startGame({ target: 5 });
  await expect(a.startWalkthrough()).rejects.toThrow();
  await a.backToLobby();
  await expect(b.startWalkthrough()).rejects.toThrow("host");
  await a.startWalkthrough();
  await until(b, (s) => s.room?.walkthrough?.waitingFor.length === 2);

  await a.finishChapter(0, false);
  expect(a.getState().room!.walkthrough).toMatchObject({ chapter: 0, waitingFor: [b.getState().playerId] });
  await b.finishChapter(0, false);
  await until(a, (s) => s.room?.walkthrough?.chapter === 1);
  // Arrives late, so it does not count for the next one.
  await a.finishChapter(0, false);
  expect(a.getState().room!.walkthrough!.done).toEqual([]);

  // The host can go on alone, but others cannot decide that.
  await expect(b.finishChapter(1, false, true)).rejects.toThrow("host");
  await a.finishChapter(1, false, true);
  expect(a.getState().room!.walkthrough!.chapter).toBe(2);

  // Nobody waits for those who skip it.
  const c = connect("c");
  await c.joinRoom(a.getState().room!.code, "Cat");
  await c.skipWalkthrough(true);
  await b.skipWalkthrough(true);
  await a.finishChapter(2, true);
  await until(b, (s) => s.room?.walkthrough === null);
  expect(a.getState().room!.status).not.toBe("playing");
  await a.start();
});

it("ends when everyone skips it, or when the host starts a game", async () => {
  const { a, b } = await startGame({ target: 5 });
  await a.backToLobby();
  await a.startWalkthrough();
  await b.skipWalkthrough(true);
  await a.skipWalkthrough(true);
  expect(a.getState().room!.walkthrough).toBeNull();
  await a.startWalkthrough();
  await a.start();
  expect(a.getState().room).toMatchObject({ walkthrough: null, status: "playing" });
});

it("does not wait for someone who lost their connection", async () => {
  const { a, b } = await startGame({ target: 5 });
  await a.backToLobby();
  await a.startWalkthrough();
  await a.finishChapter(0, false);
  b.close();
  await until(a, (s) => s.room?.walkthrough?.chapter === 1, 8000);
}, 10_000);
