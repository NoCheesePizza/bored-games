import { compareHands, GameSession, seededRandom } from "@bored/engine";
import { describe, expect, it } from "vitest";
import { thegang, type Action, type Mode, type View } from "../src/rules.js";

const NAMES = ["a", "b", "c", "d", "e", "f"];

describe("whole games", () => {
  /** Plays at random, through the real session with saving in between. */
  const play = (mode: Mode, count: number, seed: number, remembered: readonly string[]) => {
    const random = seededRandom(seed);
    const players = NAMES.slice(0, count);
    let game = new GameSession(thegang, { players, config: { mode }, random, remembered });
    const seen = { c: new Set<number>(), s: new Set<number>() };
    for (let moves = 0; moves < 5000; ++moves) {
      const whole = game.snapshot(null);
      if (whole.result) return { view: whole.view as View, result: whole.result, seen, remembered: game.remember };
      const view = whole.view as View;
      view.challenges.forEach((id) => seen.c.add(id));
      if (view.permanent !== null) seen.c.add(view.permanent);
      if (view.specialist !== null) seen.s.add(view.specialist);
      const held = Object.values(view.seats).flatMap((seat) => seat.pocket!);
      expect(new Set([...held, ...view.shared]).size).toBe(held.length + view.shared.length);

      expect(whole.active.length).toBeGreaterThan(0);
      const waiting = whole.active.filter((id) => !view.ready.includes(id));
      const me = random.pick(waiting);
      const mine = view;
      const card = random.pick(mine.seats[me]!.pocket!);
      const chips = mine.chips[mine.round - 1]!;
      const options: Action[] = [];
      const free = chips.flatMap((owner, i) => (owner === null ? [i + 1] : []));
      if (mine.choosing === me) options.push({ type: "giveUp", card });
      else if (mine.phase === "chips") {
        // In half of the games they somehow know who has the best hand.
        const strong = players.map((id) => ({ id, hand: view.seats[id]!.hand! })).sort((a, b) => compareHands(a.hand, b.hand));
        const place = strong.findIndex(({ id }) => id === me) + 1;
        if (seed % 2 === 1 && mine.round === 4 && chips[place - 1] !== me) options.push({ type: "take", stars: place });
        else if (!chips.includes(me)) options.push({ type: "take", stars: random.pick(free) });
        else if (free.length === 0) options.push({ type: "ready", ready: true });
        if (seed % 2 === 0 && random.int(20) === 0) options.unshift({ type: "take", stars: 1 + random.int(count) });
        if (random.int(3) === 0 && mine.specialist && !mine.used && !mine.choosing) {
          const other = random.pick(players.filter((id) => id !== me));
          if (mine.specialist === 1) options.unshift({ type: "show", card, to: other });
          else if (mine.specialist === 4) options.unshift({ type: "count", value: 2 + random.int(13) });
          else if ([2, 5, 7, 10].includes(mine.specialist)) options.unshift({ type: "use" });
        }
      } else if (mine.phase === "pass") options.push({ type: "giveUp", card });
      else if (mine.phase === "showdown") options.push({ type: "reveal" });
      else if (mine.phase === "guess") options.push({ type: "guess", scan: mine.openScans[0]!, answer: 2 + random.int(2) });
      else options.push({ type: "ready", ready: true });
      if (options.length === 0) continue;
      try {
        game.act(me, options[0]!);
      } catch (error) {
        expect((error as Error).name).toBe("RuleError");
        expect((error as Error).message).toMatch(/dark chip|throw a card away/);
      }
      if (moves % 60 === 0) {
        game = GameSession.restore(thegang, game.save(), 0, { random });
        game.unpause();
      }
    }
    throw new Error(`${mode} with ${count} players never ended`);
  };

  it.each(["basic", "advanced", "professional", "master"] as const)("always end in %s mode, and every card comes up", (mode) => {
    const seen = { c: new Set<number>(), s: new Set<number>() };
    let remembered: readonly string[] = [];
    for (let seed = 0; seed < 16; ++seed) {
      // As in a room, where games remember which cards came up.
      const game = play(mode, 3 + (seed % 4), seed, remembered);
      remembered = [...remembered.filter((id) => !game.remembered.includes(id)), ...game.remembered];
      const { gold, alarms, alarmLimit } = game.view;
      expect(game.result.winners.length > 0).toBe(gold === 3);
      expect(gold === 3 || alarms === alarmLimit).toBe(true);
      game.seen.c.forEach((id) => seen.c.add(id));
      game.seen.s.forEach((id) => seen.s.add(id));
    }
    expect([seen.c.size, seen.s.size]).toEqual({ basic: [0, 0], advanced: [10, 10], professional: [9, 10], master: [9, 0] }[mode]);
  }, 30_000);
});
