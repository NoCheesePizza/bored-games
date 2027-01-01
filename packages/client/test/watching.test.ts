import { expect, it, vi } from "vitest";
import { startGame, until } from "./helpers.js";

it("shows people watching what players do, and nobody else", async () => {
  const { a, b, connect } = await startGame();
  const c = connect("c");
  await c.joinRoom(a.getState().room!.code, "Cat");
  const [ann, bob] = [a.getState().playerId!, b.getState().playerId!];
  const gesture = { hover: null, look: null, drag: { id: "card", over: "pile", at: [1, 2] as [number, number], wide: true } };
  a.shareGesture(gesture);
  b.shareGesture({ hover: "card", look: null, drag: null });
  await vi.waitFor(() => expect(c.getGestures().size).toBe(2));
  expect(c.getGestures().get(ann)).toEqual(gesture);
  // Someone watching has nothing to show.
  c.shareGesture(gesture);
  a.shareGesture(null);
  await vi.waitFor(() => expect([...c.getGestures().keys()]).toEqual([bob]));
  expect(a.getGestures().size + b.getGestures().size).toBe(0);

  b.close();
  await vi.waitFor(() => expect(c.getGestures().size).toBe(0));
  a.shareGesture(gesture);
  await vi.waitFor(() => expect(c.getGestures().size).toBe(1));
  await a.backToLobby();
  await until(c, (s) => s.room?.status === "lobby");
  expect(c.getGestures().size).toBe(0);
});
