import { describe, expect, it } from "vitest";
import { facingPlayer, swingBack } from "../src/turning.js";

const settle = (turn: ReturnType<typeof facingPlayer>, frame: number) => {
  for (let time = 0; time < 5; time += frame) swingBack(turn, frame);
};

describe("a card floating in front of the player", () => {
  it("shows its front again, by the shortest way", () => {
    const turn = { ...facingPlayer(), yaw: Math.PI * 1.7, pitch: -0.8 };
    settle(turn, 1 / 60);
    expect(turn.yaw).toBeCloseTo(Math.PI * 2, 2);
    expect(turn.pitch).toBeCloseTo(0, 2);
  });
  it("settles on slow computers too", () => {
    const turn = { ...facingPlayer(), yaw: 1, speed: { yaw: 30, pitch: 0 }, lean: { yaw: 0.2, pitch: 0 } };
    settle(turn, 0.05);
    expect(Math.cos(turn.yaw - 0.2)).toBeCloseTo(1, 3);
  });
});
