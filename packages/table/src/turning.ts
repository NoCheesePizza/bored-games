const FULL_TURN = Math.PI * 2;

/** How the floating card is turned. The screen writes it and the card reads it. */
export interface Turning {
  pitch: number;
  yaw: number;
  speed: { pitch: number; yaw: number };
  held: boolean;
  /** Where it leans to by itself, towards the mouse. */
  lean: { pitch: number; yaw: number };
}
export const facingPlayer = (): Turning => ({ pitch: 0, yaw: 0, speed: { pitch: 0, yaw: 0 }, held: false, lean: { pitch: 0, yaw: 0 } });

/** Swings back until its front faces the player again, however often it was turned around. */
export function swingBack(turn: Turning, seconds: number): void {
  for (const axis of ["pitch", "yaw"] as const) {
    const goal = turn.lean[axis] + Math.round((turn[axis] - turn.lean[axis]) / FULL_TURN) * FULL_TURN;
    // In small steps, so that a slow computer does not make it swing too far.
    const steps = Math.max(1, Math.ceil(seconds / 0.01));
    for (let i = 0; i < steps; ++i) {
      turn.speed[axis] += ((goal - turn[axis]) * 26 - turn.speed[axis] * 4.5) * (seconds / steps);
      turn[axis] += turn.speed[axis] * (seconds / steps);
    }
  }
}
