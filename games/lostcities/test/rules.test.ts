import { decode, encode, GameSession, seededRandom, type GameSnapshot } from "@bored/engine";
import { describe, expect, it } from "vitest";
import { BRIDGE_STONE, COLORS, limits, lostcities, type Card, type Color, type PlacedTile, type View } from "../src/rules.js";

const card = (color: Color, value: number, copy = "a"): Card => ({ id: `${color}-${value}${copy}`, color, value });
const tile = (color: Color, stone: number, t: PlacedTile["tile"]): PlacedTile => ({
  id: `${color}-${stone}`,
  color,
  stone,
  tile: t,
});
const ARROW = { kind: "arrow" } as const;

type State = ReturnType<typeof lostcities.setup>;

/** A game with no event tiles, where a's hand is chosen by the test and a goes first. */
function game(change: (state: State) => void = () => {}, { players = ["a", "b"], descending = false, crossings = 5 } = {}) {
  const real = new GameSession(lostcities, { players, config: { descending, crossings }, random: seededRandom(1) });
  const save = real.save();
  const state = decode(save.state) as State;
  state.order = players;
  state.tiles = [];
  change(state);
  const session = GameSession.restore(lostcities, { ...save, state: encode(state), active: ["a"] }, Date.now());
  session.unpause();
  return session;
}
const put = (state: State, owner: string, n: number, color: Color, stone: number) =>
  Object.assign(state.explorers.find((e) => e.id === `${owner}-${n}`)!, { color, stone });
const see = (g: GameSession, who: string | null = "a") =>
  g.snapshot(who) as GameSnapshot<View>;
const where = (g: GameSession, id: string) => see(g).view.explorers.find((e) => e.id === id)!.stone;

describe("setup", () => {
  it.each([
    [2, 110 - 30 - 16],
    [3, 110 - 24],
    [4, 110 - 32],
  ])("deals for %i players", (count, deck) => {
    const players = ["a", "b", "c", "d"].slice(0, count);
    const g = new GameSession(lostcities, { players, config: { descending: false, crossings: 5 } });
    const { view } = see(g);
    expect(view.deck).toBe(deck);
    expect(view.hand).toHaveLength(8);
    expect(view.tiles).toHaveLength(25);
    for (const c of COLORS) expect(view.tiles.filter((t) => t.color === c)).toHaveLength(5);
    expect(view.tiles.filter((t) => t.tile.kind === "artifact")).toHaveLength(9);
    expect(view.tiles.filter((t) => t.tile.kind === "arrow")).toHaveLength(9);
  });

  it("shows every hand to people watching, and only to them", () => {
    const g = game((s) => (s.seats.a!.hand = [card("red", 3)]));
    expect(see(g, null).view.seats.a!.hand).toEqual([card("red", 3)]);
    for (const player of ["a", "b"]) expect(Object.values(see(g, player).view.seats).map((seat) => seat.hand)).toEqual([null, null]);
  });

  it("hides hands from everyone else", () => {
    const g = game((s) => (s.seats.a!.hand = [card("red", 3)]));
    expect(JSON.stringify(see(g, "b"))).not.toContain("red-3a");
    expect(see(g, null).view.hand).toEqual([]);
  });
});

describe("a turn", () => {
  it("starts a path, asks which explorer, then draws", () => {
    const g = game((s) => (s.seats.a!.hand = [card("red", 3), card("blue", 1)]));
    g.act("a", { type: "play", card: "red-3a" });
    expect(see(g).view.phase).toEqual({ name: "start", color: "red" });
    expect(() => g.act("a", { type: "stay" })).toThrow("Choose an explorer");
    expect(() => g.act("a", { type: "move", explorer: "b-0" })).toThrow("not your explorer");
    g.act("a", { type: "move", explorer: "a-0" });
    expect(where(g, "a-0")).toBe(1);
    expect(() => g.act("a", { type: "play", card: "blue-1a" })).toThrow("Draw a card");
    g.act("a", { type: "draw", from: "deck" });
    expect(see(g).view.hand).toHaveLength(2);
    expect(see(g).active).toEqual(["b"]);
  });

  it("picks the explorer itself when all that are left are the same", () => {
    const g = game((s) => {
      s.seats.a!.hand = [card("red", 3)];
      put(s, "a", 0, "blue", 3);
    });
    g.act("a", { type: "play", card: "red-3a" });
    expect(see(g).view.phase).toEqual({ name: "draw" });
    expect(see(g).view.explorers.filter((e) => e.color === "red")).toMatchObject([{ owner: "a", researcher: false, stone: 1 }]);
  });

  it("moves the explorer by itself on a path already started", () => {
    const g = game((s) => {
      s.seats.a!.hand = [card("red", 3)];
      s.seats.a!.columns.red = [card("red", 1)];
      put(s, "a", 0, "red", 1);
    });
    g.act("a", { type: "play", card: "red-3a" });
    expect(where(g, "a-0")).toBe(2);
    expect(see(g).view.phase).toEqual({ name: "draw" });
  });

  it("needs equal or higher cards", () => {
    const g = game((s) => {
      s.seats.a!.columns.red = [card("red", 5)];
      s.seats.a!.hand = [card("red", 4), card("red", 5, "b")];
      put(s, "a", 1, "red", 1);
    });
    expect(() => g.act("a", { type: "play", card: "red-4a" })).toThrow("Needs 5 or higher");
    expect(see(g).view.hand).toHaveLength(2);
    g.act("a", { type: "play", card: "red-5b" });
    expect(where(g, "a-1")).toBe(2);
  });

  it("lets a player take back the card they just discarded", () => {
    const g = game((s) => (s.seats.a!.hand = [card("red", 4)]));
    g.act("a", { type: "discard", card: "red-4a" });
    expect(see(g).view.discards.red).toEqual({ top: card("red", 4), count: 1 });
    expect(() => g.act("a", { type: "draw", from: "blue" })).toThrow("empty");
    expect(see(g).view.last).toEqual({ player: "a", card: { color: "red", value: 4 }, played: false });
    g.act("a", { type: "draw", from: "red" });
    expect(see(g).view.last).toMatchObject({ player: "a", drew: "red" });
    expect(see(g).view.hand).toEqual([card("red", 4)]);
    expect(see(g).active).toEqual(["b"]);
  });

  it("can go down as well as up when that is switched on", () => {
    const column = [card("red", 7), card("red", 5)];
    expect(limits(column, true)).toEqual({ min: 0, max: 5 });
    expect(limits([card("red", 7), card("red", 7, "b")], true)).toEqual({ min: 0, max: 10 });
    expect(limits([card("red", 7), card("red", 9)], true)).toEqual({ min: 9, max: 10 });
    expect(limits([card("red", 7)], false)).toEqual({ min: 7, max: 10 });
    const g = game(
      (s) => {
        s.seats.a!.columns.red = column;
        s.seats.a!.hand = [card("red", 6), card("red", 2)];
        put(s, "a", 1, "red", 2);
      },
      { descending: true },
    );
    expect(() => g.act("a", { type: "play", card: "red-6a" })).toThrow("Needs 5 or lower");
    g.act("a", { type: "play", card: "red-2a" });
    expect(where(g, "a-1")).toBe(3);
  });
});

describe("event tiles", () => {
  const ready = (tiles: PlacedTile[], more: (s: State) => void = () => {}) =>
    game((s) => {
      s.tiles = tiles;
      s.seats.a!.hand = [card("red", 9)];
      s.seats.b!.hand = [card("red", 9, "b")];
      put(s, "a", 1, "red", 1);
      put(s, "b", 1, "red", 1);
      more(s);
    });
  const bothLand = (g: GameSession) => {
    g.act("a", { type: "play", card: "red-9a" });
    g.act("a", { type: "draw", from: "deck" });
    g.act("b", { type: "play", card: "red-9b" });
    return see(g).view;
  };

  it("gives an artifact only to the first to arrive", () => {
    const view = bothLand(ready([tile("red", 2, { kind: "artifact" })]));
    expect([view.seats.a!.artifacts, view.seats.b!.artifacts, view.tiles.length]).toEqual([["red-2"], [], 0]);
  });

  it("pays points to everyone who arrives", () => {
    const p = { tile: "red-2", value: 15 };
    const view = bothLand(ready([tile("red", 2, { kind: "points", value: 15 })]));
    expect([view.seats.a!.points, view.seats.b!.points, view.tiles.length]).toEqual([[p], [p], 1]);
  });

  it("moves the only explorer along by itself, in a chain", () => {
    const g = ready([tile("red", 2, ARROW), tile("red", 3, ARROW), tile("red", 4, { kind: "points", value: 5 })]);
    g.act("a", { type: "play", card: "red-9a" });
    expect(where(g, "a-1")).toBe(4);
    expect(see(g).view.seats.a!.points).toEqual([{ tile: "red-4", value: 5 }]);
    expect(see(g).view.phase.name).toBe("draw");
  });

  it("asks which explorer to move, and allows staying put", () => {
    const start = () => ready([tile("red", 2, ARROW)], (s) => put(s, "a", 0, "blue", 3));
    const moved = start();
    moved.act("a", { type: "play", card: "red-9a" });
    expect(see(moved).view.phase.name).toBe("arrow");
    expect(() => moved.act("a", { type: "move", explorer: "a-2" })).toThrow("already on a path");
    moved.act("a", { type: "move", explorer: "a-0" });
    expect(where(moved, "a-0")).toBe(4);
    const stayed = start();
    stayed.act("a", { type: "play", card: "red-9a" });
    stayed.act("a", { type: "stay" });
    expect(see(stayed).view.phase.name).toBe("draw");
  });

  it("never crosses a bridge without asking", () => {
    const g = ready([tile("red", 6, ARROW)], (s) => put(s, "a", 1, "red", 5));
    g.act("a", { type: "play", card: "red-9a" });
    expect(where(g, "a-1")).toBe(6);
    expect(see(g).view.phase.name).toBe("arrow");
  });
});

it("moves any explorer with a card for a finished path", () => {
  const g = game((s) => {
    s.seats.a!.hand = [card("red", 10)];
    put(s, "a", 1, "red", 9);
    put(s, "a", 2, "blue", 1);
    put(s, "a", 3, "green", 1);
  });
  g.act("a", { type: "play", card: "red-10a" });
  expect(() => g.act("a", { type: "move", explorer: "a-1" })).toThrow("reached its city");
  g.act("a", { type: "move", explorer: "a-3" });
  expect(where(g, "a-3")).toBe(2);
});

describe("the end", () => {
  it("comes at the fifth crossing, without that stone's tile", () => {
    const g = game((s) => {
      s.crossings = ["a", "a", "b", "b"];
      s.tiles = [tile("red", 7, { kind: "points", value: 15 })];
      s.seats.a!.hand = [card("red", 10)];
      s.seats.a!.artifacts = ["x", "y"];
      put(s, "a", 0, "red", 6);
      put(s, "a", 1, "blue", 2);
    });
    g.act("a", { type: "play", card: "red-10a" });
    // Researcher on 30, doubled, an adventurer on -15, and 10 for two artifacts.
    expect(g.result).toMatchObject({ winners: ["a"], scores: { a: 55, b: 0 } });
    expect(g.result!.reason).toContain("bridge");
  });

  it("comes after as many crossings as the host chose", () => {
    const nearly = (crossings: number, before: string[]) => {
      const g = game(
        (s) => {
          s.crossings = before;
          s.seats.a!.hand = [card("red", 10)];
          put(s, "a", 0, "red", 6);
        },
        { crossings },
      );
      g.act("a", { type: "play", card: "red-10a" });
      return g;
    };
    expect(nearly(1, []).result!.reason).toBe("An explorer crossed a bridge");
    expect(nearly(7, ["a", "a", "b", "b", "b"]).result).toBeNull();
    expect(nearly(7, ["a", "a", "b", "b", "b", "b"]).result!.reason).toBe("7 explorers crossed a bridge");
    // Two players only have ten explorers.
    expect(see(game(() => {}, { crossings: 20 })).view.lastCrossing).toBe(10);
  });

  it("never needs more crossings than the players who are left can make", () => {
    const g = game(() => {}, { players: ["a", "b", "c"], crossings: 14 });
    expect(see(g).view.lastCrossing).toBe(14);
    g.leave("c");
    expect(see(g).view.lastCrossing).toBe(10);
  });

  it("comes at the fifth crossing in games saved before there was a choice", () => {
    expect(see(game((s) => void delete s.lastCrossing)).view.lastCrossing).toBe(5);
    expect(lostcities.config.parse({ descending: true })).toEqual({ descending: true, crossings: 5 });
  });

  it("comes when the last card is drawn", () => {
    const g = game((s) => {
      s.deck = [card("blue", 1)];
      s.seats.a!.hand = [card("red", 10)];
    });
    g.act("a", { type: "discard", card: "red-10a" });
    g.act("a", { type: "draw", from: "deck" });
    expect(g.result!.reason).toContain("deck");
  });

  it("never pays below zero, before or after artifacts", () => {
    const g = game((s) => {
      s.seats.a!.artifacts = ["v", "w", "x", "y", "z"];
      put(s, "a", 0, "red", 1);
    });
    expect(see(g).view.seats.a!.score.total).toBe(50);
    expect(see(g).view.seats.b!.score.total).toBe(0);
  });

  it("breaks ties by artifacts", () => {
    const g = game((s) => {
      s.deck = [card("blue", 1)];
      s.seats.a!.hand = [card("red", 10)];
      s.seats.a!.points = [{ tile: "x", value: 15 }];
      s.seats.b!.artifacts = ["p", "q", "r"];
    });
    // 15 - 20 for no artifacts is 0 for a, and 15 for b.
    expect([see(g).view.seats.a!.score.total, see(g).view.seats.b!.score.total]).toEqual([0, 15]);
    const tied = game((s) => {
      s.deck = [card("blue", 1)];
      s.seats.a!.hand = [card("red", 10)];
      s.seats.a!.points = [{ tile: "x", value: 5 }];
      s.seats.a!.artifacts = ["x", "y"];
      s.seats.b!.artifacts = ["p", "q", "r"];
    });
    tied.act("a", { type: "discard", card: "red-10a" });
    tied.act("a", { type: "draw", from: "deck" });
    expect(tied.result).toMatchObject({ winners: ["b"], scores: { a: 15, b: 15 } });
  });
});

it.each([2, 3, 4])("can be played to the end by %i random players", (count) => {
  for (let seed = 0; seed < 6; ++seed) {
    const random = seededRandom(seed * 10 + count);
    const players = ["a", "b", "c", "d"].slice(0, count);
    const g = new GameSession(lostcities, { players, config: { descending: seed % 2 === 0, crossings: 1 + (seed % 20) }, random });
    let moves = 0;
    while (!g.result) {
      expect(++moves).toBeLessThan(5000);
      const me = see(g, null).active[0]!;
      const { view } = see(g, me);
      const cards = view.hand.flatMap((c) => [
        { type: "play", card: c.id },
        { type: "discard", card: c.id },
      ]);
      const moving = view.explorers.map((e) => ({ type: "move", explorer: e.id }));
      const drawing = ["deck", ...COLORS].map((from) => ({ type: "draw", from }));
      // Mostly from the deck, or the game would hardly ever end.
      const deck = random.int(4) ? [{ type: "draw", from: "deck" }] : [];
      const options = [...deck, ...random.shuffle([...cards, ...moving, { type: "stay" }, ...drawing])];
      const worked = options.some((option) => {
        try {
          g.act(me, option);
          return true;
        } catch (error) {
          expect((error as Error).name).toBe("RuleError");
          return false;
        }
      });
      expect(worked).toBe(true);
      const after = see(g, me).view;
      const held = Object.values(after.seats).reduce(
        (n, s) => n + s.cards + Object.values(s.columns).flat().length,
        after.deck + Object.values(after.discards).reduce((n, d) => n + d.count, 0),
      );
      expect(held).toBe(count === 2 ? 80 : 110);
    }
  }
}, 30_000);

describe("someone is gone", () => {
  it("skips a turn that has not started", () => {
    const g = game();
    const before = see(g).view.hand;
    g.skip("a");
    expect(see(g).view.hand).toEqual(before);
    expect(see(g).active).toEqual(["b"]);
    expect(() => g.skip("a")).toThrow("not their turn");
  });

  it("finishes a turn that was under way", () => {
    const g = game((s) => (s.seats.a!.hand = [card("red", 3), card("blue", 1)]));
    g.act("a", { type: "play", card: "red-3a" });
    g.skip("a");
    expect(where(g, "a-1")).toBe(1); // the researcher is kept
    expect(see(g).view.hand).toHaveLength(2); // drew a card
    expect(see(g).active).toEqual(["b"]);
    const last = game((s) => {
      s.seats.a!.hand = [card("red", 3)];
      s.deck = [card("blue", 5)];
    });
    last.act("a", { type: "discard", card: "red-3a" });
    last.skip("a");
    expect(last.result!.reason).toBe("The deck ran out");
  });

  it("skips past a waiting move", () => {
    const g = game((s) => {
      s.seats.a!.hand = [card("red", 3)];
      put(s, "a", 0, "red", 1);
      put(s, "a", 1, "blue", 1);
      s.tiles = [tile("red", 2, ARROW)];
    });
    g.act("a", { type: "play", card: "red-3a" });
    expect(see(g).view.phase.name).toBe("arrow");
    g.skip("a");
    expect(where(g, "a-1")).toBe(1);
    expect(see(g).active).toEqual(["b"]);
  });

  it.each([
    ["a", "b", "b"], // the one whose turn it is
    ["b", "a", "c"],
    ["c", "a", "b"],
  ])("carries on when %s leaves", (leaver, active, next) => {
    const g = game((s) => put(s, "c", 0, "red", 7) && s.crossings.push("c", "a"), { players: ["a", "b", "c"] });
    const { deck } = see(g).view;
    expect(g.leave(leaver)).toBe(true);
    const { view, active: now } = see(g, null);
    expect(now).toEqual([active]);
    expect(view.order).not.toContain(leaver);
    expect(view.deck).toBe(deck + 8);
    expect(view.explorers.some((e) => e.owner === leaver)).toBe(false);
    expect(view.crossings).toEqual(["c", "a"].filter((id) => id !== leaver));
    g.skip(active);
    expect(see(g).active).toEqual([leaver === "a" ? "c" : next]);
    expect(g.leave(active)).toBe(false); // needs two players
  });
});

describe("undoing", () => {
  const view = (g: GameSession) => see(g).view;

  it.each([
    ["an artifact", { kind: "artifact" }],
    ["points", { kind: "points", value: 15 }],
  ] as const)("puts back %s, the explorer and the card", (_, found) => {
    const g = game((s) => {
      s.seats.a!.hand = [card("red", 3)];
      s.tiles = [tile("red", 1, found)];
    });
    const before = view(g);
    g.act("a", { type: "play", card: "red-3a" });
    g.act("a", { type: "move", explorer: "a-0" });
    expect(view(g).phase.name).toBe("draw");
    expect(view(g)).not.toEqual(before);
    g.act("a", { type: "undo" });
    expect(view(g)).toEqual(before);
  });

  it("takes back steps from an arrow and a bridge crossing", () => {
    const g = game((s) => {
      s.seats.a!.hand = [card("red", 3)];
      s.tiles = [tile("red", 3, ARROW)];
      put(s, "a", 1, "red", 2);
      put(s, "a", 2, "blue", BRIDGE_STONE - 1);
    });
    const before = view(g);
    g.act("a", { type: "play", card: "red-3a" });
    g.act("a", { type: "move", explorer: "a-2" });
    expect(view(g).crossings).toEqual(["a"]);
    g.act("a", { type: "undo" });
    expect(view(g)).toEqual(before);
  });

  it("works before choosing an explorer and after a discard, but not after drawing", () => {
    const g = game((s) => (s.seats.a!.hand = [card("red", 3)]));
    const before = view(g);
    expect(before.canUndo).toBe(false);
    g.act("a", { type: "play", card: "red-3a" });
    g.act("a", { type: "undo" });
    expect(view(g)).toEqual(before);
    g.act("a", { type: "discard", card: "red-3a" });
    expect(() => g.act("b", { type: "undo" })).toThrow("not your turn");
    g.act("a", { type: "undo" });
    expect(view(g)).toEqual(before);
    g.act("a", { type: "discard", card: "red-3a" });
    g.act("a", { type: "draw", from: "deck" });
    expect(view(g).canUndo).toBe(false);
    expect(() => g.act("a", { type: "undo" })).toThrow();
    expect(() => g.act("b", { type: "undo" })).toThrow("nothing to undo");
  });
});
