import { GameSession, hexNeighbours, seededRandom } from "@bored/engine";
import { describe, expect, it } from "vitest";
import { BOXES, chances, GOODS, GRIDS, makeIsland, type Good } from "../src/map.js";
import {
  countGoods, emptyBag, foundingSpots, hexholm, isFree, piecesLeft, rateOf, roadLength, roadSpots, spotsFor, townSpots, villageSpots,
  type Action, type Bag, type Card, type View, movers,
} from "../src/rules.js";

type State = ReturnType<typeof hexholm.setup>;
const NAMES = ["a", "b", "c", "d", "e", "f"];
const some = (goods: Partial<Bag>): Bag => ({ ...emptyBag(), ...goods });
const plenty = some({ timber: 3, clay: 3, wool: 3, grain: 3, stone: 3 });

/** A game where a starts. `throws` are the dice to come. */
function table({ count = 3, seed = 1, goal = 10, opening = false } = {}) {
  const random = seededRandom(seed);
  const throws: number[] = [];
  const timers = new Map<string, number>();
  const ctx = {
    players: NAMES.slice(0, count), config: { goal }, now: 0, remembered: [], gamesPlayed: 0, team: () => null,
    random: { ...random, die: (sides?: number) => throws.shift() ?? random.die(sides) },
    setTimer: (name: string, ms: number) => void timers.set(name, ms),
    clearTimer: (name: string) => void timers.delete(name),
  };
  const state: State = hexholm.setup(ctx);
  // Everyone throws in turn, and the first throws the most.
  if (!opening) {
    throws.push(6, 6, ...NAMES.slice(1, count).flatMap(() => [1, 1]));
    for (const id of [...state.order]) hexholm.act(state, id, { type: "roll" }, ctx);
    state.news = [];
  }
  const names = [...state.order];
  const act = (player: string, action: Action) => {
    expect(hexholm.activePlayers(state)).toContain(player);
    hexholm.act(state, player, action, ctx);
    balanced();
  };
  /** Nothing is ever lost or made up. */
  const balanced = () => {
    for (const good of GOODS) {
      const held = state.order.reduce((sum, id) => sum + state.seats[id]!.goods[good], 0);
      expect(held + state.supply[good]).toBe(BOXES[state.size].goods);
      for (const id of state.order) expect(state.seats[id]!.goods[good]).toBeGreaterThanOrEqual(0);
    }
  };
  /** Everyone places their first pieces wherever they fit. */
  const found = () => {
    while (state.phase.name === "found") {
      const player = state.founding[0]!;
      const what = state.phase.village === null ? "village" : "road";
      act(player, { type: "build", what, at: spotsFor(state, player, what)[0]!, done: true });
    }
  };
  const give = (player: string, goods: Partial<Bag>) => {
    for (const good of GOODS) {
      state.supply[good] += state.seats[player]!.goods[good] - (goods[good] ?? 0);
      state.seats[player]!.goods[good] = goods[good] ?? 0;
    }
  };
  const roll = (a: number, b: number) => {
    throws.push(a, b);
    act(state.actor, { type: "roll" });
  };
  const view = (viewer: string | null) => hexholm.view(state, viewer) as View;
  const hold = (player: string, ...cards: Card[]) => state.seats[player]!.cards.push(...cards.map((card) => ({ card, bought: -1 })));
  const leave = (player: string) => {
    ctx.players = ctx.players.filter((id) => id !== player);
    hexholm.onLeave!(state, player, ctx);
    balanced();
  };
  const skip = (player: string) => {
    hexholm.onSkip!(state, player, ctx);
    balanced();
  };
  const timer = (name: string) => hexholm.onTimer!(state, name, ctx);
  return { state, names, act, found, give, roll, view, hold, leave, skip, timer, timers, ctx, throws };
}

/** After the first villages, when nobody has any goods. */
function started(options: Parameters<typeof table>[0] = {}) {
  const t = table(options);
  t.found();
  for (const name of t.names) t.give(name, {});
  return { ...t, a: t.names[0]!, b: t.names[1]!, c: t.names[2]! };
}
/** An empty board to draw roads and villages on. */
function empty(options: Parameters<typeof table>[0] = {}) {
  const t = started(options);
  t.state.buildings = {};
  t.state.roads = {};
  t.state.phase = { name: "build" };
  return t;
}
/** Roads going on from a corner. Returns the corners they pass. */
function pave(state: State, player: string, from: number, count: number): number[] {
  const { corners, edges } = GRIDS[state.size];
  const path = [from];
  const go = (): boolean => {
    if (path.length > count) return true;
    for (const next of corners[path.at(-1)!]!.next) {
      const edge = edges.findIndex(({ ends }) => ends.includes(next) && ends.includes(path.at(-1)!));
      if (path.includes(next) || state.roads[edge] !== undefined) continue;
      path.push(next);
      state.roads[edge] = player;
      if (go()) return true;
      path.pop();
      delete state.roads[edge];
    }
    return false;
  };
  expect(go()).toBe(true);
  return path;
}

describe("the island", () => {
  it.each([["small", 19, 54, 72, 30], ["large", 30, 80, 109, 38]] as const)("has the right shape: %s", (size, tiles, corners, edges, coast) => {
    const grid = GRIDS[size];
    expect([grid.cells.length, grid.corners.length, grid.edges.length, grid.coast.length]).toEqual([tiles, corners, edges, coast]);
    expect(new Set(grid.coast).size).toBe(coast);
    const middle = (axis: "x" | "z") => grid.corners.reduce((sum, corner) => sum + corner[axis], 0) / corners;
    expect(Math.abs(middle("x")) + Math.abs(middle("z"))).toBeLessThan(0.01);
  });

  it.each(["small", "large"] as const)("is fair and uses everything in the box: %s", (size) => {
    const { cells, corners, edges } = GRIDS[size];
    const box = BOXES[size];
    for (let seed = 0; seed < 40; ++seed) {
      const { tiles, ports } = makeIsland(size, seededRandom(seed));
      for (const [land, count] of Object.entries(box.lands)) expect(tiles.filter((t) => t.land === land)).toHaveLength(count);
      const sorted = (numbers: number[]) => numbers.toSorted((x, y) => x - y);
      expect(sorted(tiles.flatMap((t) => t.number ?? []))).toEqual(sorted(box.numbers));
      tiles.forEach(({ number }, i) => {
        for (const j of hexNeighbours(cells, i)) {
          if (number !== null) expect(tiles[j]!.number).not.toBe(number);
          if (chances(number) === 5) expect(chances(tiles[j]!.number)).toBeLessThan(5);
        }
      });
      for (const { tiles: near } of corners) if (near.length === 3) expect(new Set(near.map((i) => tiles[i]!.land)).size).toBeGreaterThan(1);
      expect(ports.map((p) => p.harbour).toSorted()).toEqual(box.harbours.toSorted());
      // No village can have two harbours.
      expect(new Set(ports.flatMap(({ edge }) => edges[edge]!.ends)).size).toBe(ports.length * 2);
    }
  });

  it("has as many cards as it should", () => {
    expect(table().state.deck).toHaveLength(25);
    expect(table({ count: 5 }).state.deck).toHaveLength(34);
  });
});

describe("who goes first", () => {
  const throwing = (t: ReturnType<typeof table>, player: string, a: number, b: number) => {
    t.throws.push(a, b);
    t.act(player, { type: "roll" });
  };
  it("is whoever throws the most, in any order, and the others follow clockwise", () => {
    const t = table({ count: 4, opening: true });
    expect(hexholm.activePlayers(t.state)).toEqual(["a", "b", "c", "d"]);
    expect(() => t.act("a", { type: "build", what: "village", at: 3 })).toThrow("who starts");
    throwing(t, "c", 5, 4);
    expect(() => hexholm.act(t.state, "a", { type: "end" }, t.ctx)).toThrow("who starts");
    throwing(t, "a", 1, 2);
    throwing(t, "d", 4, 4);
    throwing(t, "b", 2, 2);
    expect(t.state).toMatchObject({ phase: { name: "found" }, order: ["c", "d", "a", "b"], founding: ["c", "d", "a", "b", "b", "a", "d", "c"], turn: "c", rolls: 0 });
  });
  it("is settled by another throw between those with the same", () => {
    const t = table({ count: 3, opening: true });
    throwing(t, "a", 5, 5);
    throwing(t, "b", 1, 2);
    throwing(t, "c", 4, 6);
    expect(hexholm.activePlayers(t.state)).toEqual(["a", "c"]);
    throwing(t, "c", 3, 3);
    throwing(t, "a", 2, 4);
    expect(hexholm.activePlayers(t.state)).toEqual(["a", "c"]);
    throwing(t, "c", 3, 3);
    throwing(t, "a", 2, 3);
    expect(t.state.order).toEqual(["c", "a", "b"]);
  });
  it("goes on when somebody is skipped or leaves", () => {
    const t = table({ count: 4, opening: true });
    throwing(t, "a", 5, 5);
    throwing(t, "b", 1, 2);
    t.leave("c");
    expect(t.state.phase.name).toBe("start");
    t.throws.push(1, 1);
    t.skip("d");
    expect(t.state.order).toEqual(["a", "b", "d"]);
    t.found();
    expect(t.state.phase.name).toBe("roll");
  });
});

describe("the first villages", () => {
  it("go round and back again, and the second one brings goods", () => {
    const { state, names, act, found } = table({ count: 4 });
    const turns: string[] = [];
    while (state.phase.name === "found") {
      const player = state.founding[0]!;
      if (state.phase.village === null) turns.push(player);
      const what = state.phase.village === null ? "village" : "road";
      act(player, { type: "build", what, at: spotsFor(state, player, what)[0]!, done: true });
    }
    expect(turns).toEqual([...names, ...names.toReversed()]);
    expect(state.phase).toEqual({ name: "roll" });
    expect(state.actor).toBe(names[0]);
    for (const id of names) expect(countGoods(state.seats[id]!.goods)).toBeGreaterThan(0);
    found();
  });

  it("keep their distance, and get their road at the new village", () => {
    const { state, names, act } = table();
    const [a, b] = names as [string, string];
    expect(() => act(a, { type: "build", what: "road", at: 0 })).toThrow("village first");
    expect(() => act(a, { type: "roll" })).toThrow("Place your first");
    act(a, { type: "build", what: "village", at: 0 });
    expect(() => act(a, { type: "build", what: "village", at: 20 })).toThrow("road");
    expect(() => act(a, { type: "build", what: "road", at: GRIDS.small.corners[20]!.edges[0]! })).toThrow("new village");
    act(a, { type: "build", what: "road", at: GRIDS.small.corners[0]!.edges[0]!, done: true });
    for (const at of [0, ...GRIDS.small.corners[0]!.next]) expect(() => act(b, { type: "build", what: "village", at })).toThrow("two roads");
    expect(foundingSpots(state)).not.toContain(0);
  });
});

describe("the dice", () => {
  /** One tile with this land and number, and villages on its corners. */
  const farm = (count = 3) => {
    const t = empty({ count });
    t.state.phase = { name: "roll" };
    const tile = t.state.tiles.findIndex(({ land, number }) => land === "grain" && number !== null);
    const corners = GRIDS[t.state.size].corners.flatMap((corner, i) => (corner.tiles.includes(tile) ? [i] : []));
    const { number } = t.state.tiles[tile]!;
    t.state.tiles = t.state.tiles.map((other, i) => (i !== tile && other.number === number ? { ...other, number: number === 3 ? 4 : 3 } : other));
    const low = Math.max(1, number! - 6);
    return { ...t, tile, corners, throwIt: () => t.roll(low, number! - low) };
  };

  it("bring one card for a village and two for a town", () => {
    const { state, a, b, corners, throwIt } = farm();
    state.buildings = { [corners[0]!]: { owner: a, town: false }, [corners[3]!]: { owner: b, town: true } };
    throwIt();
    expect(state.seats[a]!.goods).toEqual(some({ grain: 1 }));
    expect(state.seats[b]!.goods).toEqual(some({ grain: 2 }));
    expect(state.phase.name).toBe("build");
    expect(state.news.at(-1)).toMatchObject({ kind: "roll", gains: { [a]: { grain: 1 }, [b]: { grain: 2 } } });
  });

  it("bring nothing where the bandit is", () => {
    const { state, a, tile, corners, throwIt } = farm();
    state.buildings = { [corners[0]!]: { owner: a, town: false } };
    state.bandit = tile;
    throwIt();
    expect(countGoods(state.seats[a]!.goods)).toBe(0);
  });

  it("bring nobody anything if there is not enough for everyone, but one player gets the rest", () => {
    const { state, a, b, c, give, corners, throwIt } = farm();
    state.buildings = { [corners[0]!]: { owner: a, town: true }, [corners[3]!]: { owner: b, town: false } };
    give(c, { grain: 17 });
    throwIt();
    expect(state.supply.grain).toBe(2);
    expect(state.seats[c]!.goods.grain).toBe(17);

    delete state.buildings[corners[3]!];
    give(c, { grain: 18 });
    state.phase = { name: "roll" };
    throwIt();
    expect(state.seats[a]!.goods.grain).toBe(1);
  });

  it("make everyone with more than seven cards discard half on a 7, all at once", () => {
    const { state, a, b, c, give, roll, act } = started();
    give(a, { wool: 9 });
    give(b, { clay: 8 });
    give(c, { stone: 7 });
    roll(3, 4);
    expect(movers(state).toSorted()).toEqual([a, b].toSorted());
    expect(() => act(b, { type: "discard", goods: some({ clay: 3 }) })).toThrow("exactly 4");
    expect(() => act(b, { type: "discard", goods: some({ wool: 4 }) })).toThrow("that many");
    act(b, { type: "discard", goods: some({ clay: 4 }) });
    expect(state.phase.name).toBe("discard");
    act(a, { type: "discard", goods: some({ wool: 4 }) });
    expect(state.phase).toEqual({ name: "bandit", back: "build" });
    expect(movers(state)).toEqual([a]);
  });
});

describe("the bandit", () => {
  it("moves and steals one card, which the others do not get to see", () => {
    const { state, a, b, c, give, roll, act, view } = started();
    give(b, { stone: 2 });
    give(c, { wool: 1 });
    roll(1, 6);
    expect(() => act(a, { type: "bandit", tile: state.bandit, victim: null })).toThrow("somewhere else");
    const at = Number(Object.keys(state.buildings).find((corner) => state.buildings[Number(corner)]!.owner === b));
    const tile = GRIDS.small.corners[at]!.tiles.find((i) => i !== state.bandit)!;
    expect(() => act(a, { type: "bandit", tile, victim: null })).toThrow("who to rob");
    expect(() => act(a, { type: "bandit", tile, victim: a })).toThrow("who to rob");
    act(a, { type: "bandit", tile, victim: b });
    expect(state.seats[a]!.goods).toEqual(some({ stone: 1 }));
    expect(state.phase).toEqual({ name: "build" });
    const good = (viewer: string | null) => (view(viewer).news.at(-1) as { good: Good | null }).good;
    expect([good(a), good(b), good(c), good(null)]).toEqual(["stone", "stone", null, "stone"]);
    expect(view(c).seats[a]!.goods).toBeNull();
  });

  it("can go where there is nobody to rob", () => {
    const { state, a, roll, act } = started();
    roll(1, 6);
    act(a, { type: "bandit", tile: state.bandit === 0 ? 1 : 0, victim: null });
    expect(state.phase.name).toBe("build");
  });
});

describe("building", () => {
  it("costs goods, and has to be connected", () => {
    const { state, a, give, act } = empty();
    const path = pave(state, a, 0, 2);
    expect(() => act(a, { type: "build", what: "village", at: path[2]! })).toThrow("the goods");
    give(a, plenty);
    const far = GRIDS.small.corners.findIndex((_, i) => isFree(state, i) && !villageSpots(state, a).includes(i));
    expect(() => act(a, { type: "build", what: "village", at: far })).toThrow("your own road");
    act(a, { type: "build", what: "village", at: path[2]! });
    expect(state.seats[a]!.goods).toEqual(some({ timber: 2, clay: 2, wool: 2, grain: 2, stone: 3 }));
    act(a, { type: "build", what: "town", at: path[2]! });
    expect(state.seats[a]!.goods).toEqual(some({ timber: 2, clay: 2, wool: 2 }));
    expect(piecesLeft(state, a)).toEqual({ road: 13, village: 5, town: 3 });
    expect(() => act(a, { type: "build", what: "town", at: path[2]! })).toThrow("become a town");
    act(a, { type: "build", what: "road", at: roadSpots(state, a)[0]! });
  });

  it("does not go past somebody else's village", () => {
    const { state, a, b } = empty();
    const path = pave(state, a, 0, 3);
    const beyond = GRIDS.small.corners[path[3]!]!.edges.filter((edge) => state.roads[edge] === undefined);
    expect(beyond.length).toBeGreaterThan(0);
    expect(roadSpots(state, a)).toEqual(expect.arrayContaining(beyond));
    state.buildings[path[3]!] = { owner: b, town: false };
    for (const edge of beyond) expect(roadSpots(state, a)).not.toContain(edge);
  });

  it("stops when there are no pieces left", () => {
    const { state, a, give, act } = empty();
    const path = pave(state, a, 0, 15);
    give(a, plenty);
    expect(() => act(a, { type: "build", what: "road", at: 0 })).toThrow("no roads left");
    const spots = GRIDS.small.corners.flatMap((_, i) => (path.includes(i) ? [] : [i]));
    for (const at of spots.slice(0, 5)) state.buildings[at] = { owner: a, town: false };
    expect(() => act(a, { type: "build", what: "village", at: path[0]! })).toThrow("no villages left");
  });

  it("is only possible after throwing the dice", () => {
    const { a, give, act } = started();
    give(a, plenty);
    expect(() => act(a, { type: "buy" })).toThrow("Throw the dice");
    expect(() => act(a, { type: "end" })).toThrow("Throw the dice");
  });
});

describe("the longest road", () => {
  it("starts at five, and is only taken by a longer one", () => {
    const { state, a, b, give, act, view } = empty();
    pave(state, a, 0, 4);
    give(a, plenty);
    act(a, { type: "buy" });
    expect(state.longestRoad).toBeNull();
    const ends = roadSpots(state, a).find((edge) => {
      const longer = { ...state, roads: { ...state.roads, [edge]: a } };
      return roadLength(longer, a) === 5;
    })!;
    act(a, { type: "build", what: "road", at: ends });
    expect(state.longestRoad).toBe(a);
    expect(view(b).seats[a]!.points).toBeGreaterThanOrEqual(2);
    const far = GRIDS.small.corners.length - 1;
    pave(state, b, far, 5);
    act(a, { type: "buy" });
    expect(state.longestRoad).toBe(a);
  });

  it("does not count a fork twice, but counts a ring", () => {
    const { state, a } = empty();
    const ring = GRIDS.small.edges.flatMap(({ tiles }, i) => (tiles.includes(9) ? [i] : []));
    for (const edge of ring) state.roads[edge] = a;
    expect(roadLength(state, a)).toBe(6);
    const spoke = GRIDS.small.edges.findIndex(({ ends }, i) => !ring.includes(i) && ends.some((end) => GRIDS.small.corners[end]!.tiles.includes(9)));
    state.roads[spoke] = a;
    expect(roadLength(state, a)).toBe(7);
  });

  it("is broken by a village, and then belongs to nobody or to the next one", () => {
    const { state, a, b, c, give, act } = empty();
    const { corners } = GRIDS.small;
    const middle = corners.findIndex((_, i) => corners[i]!.tiles.length === 3);
    // Three roads either way, and one of somebody else's in between.
    pave(state, a, middle, 3);
    const other = corners[middle]!.edges.filter((edge) => state.roads[edge] === undefined);
    state.roads[other[0]!] = b;
    pave(state, a, middle, 3);
    expect(roadLength(state, a)).toBe(6);
    state.longestRoad = a;
    state.turn = state.actor = b;
    give(b, plenty);
    act(b, { type: "build", what: "village", at: middle });
    expect(roadLength(state, a)).toBe(3);
    expect(state.longestRoad).toBeNull();
    pave(state, c, GRIDS.small.corners.length - 1, 5);
    act(b, { type: "buy" });
    expect(state.longestRoad).toBe(c);
  });
});

describe("cards", () => {
  it("cannot be played in the turn they were bought, and only one each turn", () => {
    const { state, a, give, hold, act } = started();
    state.phase = { name: "build" };
    give(a, plenty);
    state.deck.push("guard");
    act(a, { type: "buy" });
    expect(() => act(a, { type: "play", card: "guard" })).toThrow("just now");
    expect(() => act(a, { type: "play", card: "crew" })).toThrow("do not have that card");
    hold(a, "collector", "harvest");
    act(a, { type: "play", card: "collector", good: "wool" });
    expect(() => act(a, { type: "play", card: "harvest", take: ["wool", "wool"] })).toThrow("one card each turn");
  });

  it("can be played before the dice are thrown", () => {
    const { state, a, hold, act } = started();
    hold(a, "guard");
    act(a, { type: "play", card: "guard" });
    act(a, { type: "bandit", tile: state.bandit === 0 ? 1 : 0, victim: null });
    expect(state.phase).toEqual({ name: "roll" });
  });

  it("give the biggest guard to the first with three", () => {
    const { state, a, b, hold, act, names } = started();
    for (const player of [a, b]) {
      state.seats[player]!.guards = 2;
      state.actor = state.turn = player;
      state.phase = { name: "build" };
      state.played = false;
      hold(player, "guard");
      act(player, { type: "play", card: "guard" });
      expect(state.biggestGuard).toBe(a);
      act(player, { type: "bandit", tile: state.bandit === 0 ? 1 : 0, victim: null });
    }
    expect(names).toContain(state.biggestGuard);
    state.seats[b]!.guards = 4;
    act(b, { type: "end" });
    hold(state.actor, "guard");
    act(state.actor, { type: "play", card: "guard" });
    expect(state.biggestGuard).toBe(b);
  });

  it("collect one good from everyone, or bring two from the supply", () => {
    const { state, a, b, c, give, hold, act } = started();
    give(b, { wool: 3, clay: 1 });
    give(c, { wool: 2 });
    // A real game takes back a move that fails, with its card.
    hold(a, "collector", "harvest", "harvest");
    act(a, { type: "play", card: "collector", good: "wool" });
    expect(state.seats[a]!.goods).toEqual(some({ wool: 5 }));
    expect(state.seats[b]!.goods).toEqual(some({ clay: 1 }));
    state.played = false;
    give(c, { stone: 18 });
    expect(() => act(a, { type: "play", card: "harvest", take: ["stone", "stone"] })).toThrow("does not have");
    state.played = false;
    act(a, { type: "play", card: "harvest", take: ["stone", "grain"] });
    expect(state.seats[a]!.goods).toEqual(some({ wool: 5, stone: 1, grain: 1 }));
  });

  it("lay two free roads, or fewer", () => {
    const { state, a, hold, act } = started();
    hold(a, "crew", "crew");
    act(a, { type: "play", card: "crew" });
    act(a, { type: "build", what: "road", at: roadSpots(state, a)[0]! });
    expect(state.phase).toEqual({ name: "roads", left: 1, back: "roll" });
    act(a, { type: "build", what: "road", at: roadSpots(state, a)[0]! });
    expect(state.phase).toEqual({ name: "roll" });
    expect(piecesLeft(state, a).road).toBe(11);
    state.played = false;
    act(a, { type: "play", card: "crew" });
    act(a, { type: "end" });
    expect(state.phase).toEqual({ name: "roll" });
    expect(state.actor).toBe(a);
  });

  it("run out", () => {
    const { state, a, give, act } = empty();
    give(a, plenty);
    state.deck = [];
    expect(() => act(a, { type: "buy" })).toThrow("no cards left");
  });
});

describe("trading", () => {
  it("with the supply takes four, three at a harbour and two at a special one", () => {
    const { state, a, give, act } = empty();
    give(a, { wool: 9 });
    act(a, { type: "market", give: "wool", take: "stone" });
    expect(state.seats[a]!.goods).toEqual(some({ wool: 5, stone: 1 }));
    const at = (harbour: string) => GRIDS.small.edges[state.ports.find((p) => p.harbour === harbour)!.edge]!.ends[0];
    state.buildings[at("any")] = { owner: a, town: false };
    act(a, { type: "market", give: "wool", take: "stone" });
    state.buildings[at("wool")] = { owner: a, town: false };
    act(a, { type: "market", give: "wool", take: "stone" });
    expect(state.seats[a]!.goods).toEqual(some({ stone: 3 }));
    expect([rateOf(state, a, "wool"), rateOf(state, a, "clay")]).toEqual([2, 3]);
    expect(() => act(a, { type: "market", give: "wool", take: "stone" })).toThrow("wants 2 wool");
    give(a, { wool: 4 });
    expect(() => act(a, { type: "market", give: "wool", take: "wool" })).toThrow("same good");
    state.supply.stone = 0;
    expect(() => hexholm.act(state, a, { type: "market", give: "wool", take: "stone" }, {} as never)).toThrow("no stone left");
  });

  it("with others goes through an offer that somebody accepts", () => {
    const { state, a, b, c, give, act, timers, view } = empty();
    give(a, { wool: 2 });
    give(b, { stone: 1 });
    act(a, { type: "offer", to: null, give: some({ wool: 1 }), want: some({ stone: 1 }) });
    const { id } = state.offer!;
    // Everyone can take their time.
    expect(timers.size).toBe(0);
    expect(view(a).waiting).toEqual([b, c]);
    expect(hexholm.visibleActive!(state, a)).toEqual([a, b, c]);
    expect(() => act(c, { type: "answer", offer: id, yes: true })).toThrow("that many");
    expect(() => act(c, { type: "answer", offer: id - 1, yes: false })).toThrow("gone");
    act(c, { type: "answer", offer: id, yes: false });
    act(b, { type: "answer", offer: id, yes: true });
    expect(() => act(a, { type: "trade", with: c, reply: state.replies[c]!.id })).toThrow("changed their mind");
    act(a, { type: "trade", with: b, reply: state.replies[b]!.id });
    expect(state.seats[a]!.goods).toEqual(some({ wool: 1, stone: 1 }));
    expect(state.seats[b]!.goods).toEqual(some({ wool: 1 }));
    expect([state.offer, state.replies]).toEqual([null, {}]);
  });

  it("can start with someone who proposes another deal", () => {
    const { state, a, b, c, give, act } = empty();
    give(a, { wool: 2 });
    give(b, { stone: 1 });
    expect(() => act(b, { type: "propose", give: some({ clay: 1 }), want: some({ wool: 2 }) })).toThrow("that many");
    act(b, { type: "propose", give: some({ stone: 1 }), want: some({ wool: 2 }) });
    const { id } = state.replies[b]!;
    act(b, { type: "propose", give: some({ stone: 1 }), want: some({ wool: 1 }) });
    expect(() => act(a, { type: "trade", with: b, reply: id })).toThrow("changed their mind");
    expect(() => act(c, { type: "trade", with: b, reply: id })).toThrow("not your turn");
    act(a, { type: "trade", with: b, reply: state.replies[b]!.id });
    expect(state.seats[a]!.goods).toEqual(some({ wool: 1, stone: 1 }));
  });

  it("can be a gift or a favour", () => {
    const { a, b, c, state, give, act } = empty();
    give(a, { wool: 2 });
    give(b, { clay: 1 });
    act(a, { type: "offer", to: null, give: some({ wool: 1 }), want: some({}) });
    act(c, { type: "answer", offer: state.offer!.id, yes: true });
    act(a, { type: "trade", with: c, reply: state.replies[c]!.id });
    expect(state.seats[c]!.goods).toEqual(some({ wool: 1 }));
    act(a, { type: "offer", to: null, give: some({}), want: some({ clay: 1 }) });
    act(b, { type: "answer", offer: state.offer!.id, yes: true });
    act(a, { type: "trade", with: b, reply: state.replies[b]!.id });
    expect(state.seats[a]!.goods).toEqual(some({ wool: 1, clay: 1 }));
    act(c, { type: "propose", give: some({ wool: 1 }), want: some({}) });
    act(a, { type: "trade", with: c, reply: state.replies[c]!.id });
    expect(state.seats[a]!.goods).toEqual(some({ wool: 2, clay: 1 }));
  });

  it("needs something to trade, and does not swap a good for itself", () => {
    const { a, give, act } = empty();
    give(a, { wool: 2 });
    expect(() => act(a, { type: "offer", to: null, give: some({}), want: some({}) })).toThrow("Choose what");
    expect(() => act(a, { type: "offer", to: null, give: some({ wool: 2 }), want: some({ wool: 1 }) })).toThrow("same good");
  });

  it("drops an offer that cannot be kept any more", () => {
    const { state, a, b, give, act } = empty();
    give(a, { wool: 1, grain: 1, stone: 1 });
    give(b, { clay: 1 });
    act(a, { type: "offer", to: null, give: some({ wool: 1 }), want: some({ clay: 1 }) });
    act(b, { type: "answer", offer: state.offer!.id, yes: false });
    act(b, { type: "answer", offer: state.offer!.id, yes: true });
    act(a, { type: "buy" });
    expect([state.offer, state.replies]).toEqual([null, {}]);
  });
});

describe("talking about trades", () => {
  it("is possible at any time after the start, for anyone, and closes nothing", () => {
    const { state, a, b, c, give, act, view, roll } = started();
    give(b, { stone: 1 });
    give(c, { clay: 1 });
    expect(state.phase.name).toBe("roll");
    expect(hexholm.visibleActive!(state, a)).toEqual([a]);
    act(b, { type: "idea", to: null, give: some({}), want: some({ clay: 1 }) });
    const { id } = state.talk!.ideas[b]!;
    expect(() => act(a, { type: "reply", to: b, idea: id, say: "yes" })).toThrow("that many");
    act(a, { type: "reply", to: b, idea: id, say: "ask" });
    act(c, { type: "reply", to: b, idea: id, say: { give: some({ clay: 1 }), want: some({ stone: 1 }) } });
    expect(Object.values(view(b).ideas[b]!.replies).map(({ kind }) => kind)).toEqual(["ask", "deal"]);
    expect(() => act(b, { type: "propose", give: some({ stone: 1 }), want: some({ clay: 1 }) })).toThrow("Throw the dice");
    roll(1, 1);
    // Trades are only with whoever has the turn, so b and c cannot trade.
    expect(() => act(c, { type: "offer", to: [b], give: some({ clay: 1 }), want: some({ stone: 1 }) })).toThrow("not your turn");
    act(b, { type: "propose", give: some({ stone: 1 }), want: some({ clay: 1 }) });
    expect(() => act(c, { type: "trade", with: b, reply: state.replies[b]!.id })).toThrow("not your turn");
    expect(state.seats[b]!.goods).toEqual(some({ stone: 1 }));
  });

  it("can be meant for some only", () => {
    const { state, a, b, c, give, act, view } = empty();
    give(a, { wool: 1 });
    give(c, { clay: 1 });
    act(a, { type: "idea", to: [b], give: some({ wool: 1 }), want: some({}) });
    expect(() => act(c, { type: "reply", to: a, idea: state.talk!.ideas[a]!.id, say: "no" })).toThrow("not for you");
    act(a, { type: "offer", to: [c], give: some({ wool: 1 }), want: some({ clay: 1 }) });
    expect(view(a).waiting).toEqual([c]);
    expect(() => act(b, { type: "answer", offer: state.offer!.id, yes: false })).toThrow("not for you");
  });

  it("is forgotten after a round, a trade, or when the goods are spent", () => {
    const { state, names, a, b, give, act, roll } = empty();
    give(a, { wool: 1, grain: 1, stone: 1 });
    give(b, { clay: 2 });
    act(a, { type: "idea", to: null, give: some({ wool: 1 }), want: some({ clay: 1 }) });
    act(b, { type: "idea", to: null, give: some({}), want: some({ wool: 1 }) });
    act(a, { type: "buy" });
    expect(Object.keys(state.talk!.ideas)).toEqual([b]);
    expect(Object.keys(state.talk!.asked)).toEqual([b]);
    act(a, { type: "end" });
    for (const name of names.slice(1)) {
      expect(Object.keys(state.talk!.ideas)).toEqual([b]);
      roll(1, 1);
      act(name, { type: "end" });
    }
    expect([state.talk!.ideas, state.talk!.asked]).toEqual([{}, {}]);
  });

  it("remembers who was good to whom", () => {
    const { state, a, b, give, act } = empty();
    give(a, { wool: 2 });
    give(b, { clay: 1 });
    act(a, { type: "offer", to: null, give: some({ wool: 2 }), want: some({ clay: 1 }) });
    act(b, { type: "answer", offer: state.offer!.id, yes: true });
    act(a, { type: "trade", with: b, reply: state.replies[b]!.id });
    expect(state.talk!.favours).toEqual({ [a]: { [b]: 0 }, [b]: { [a]: 2 } });
  });

  it("shows who is working on a deal, until they are done or take too long", () => {
    const { state, a, b, give, act, timer, timers, view, leave } = started({ count: 4 });
    act(b, { type: "prepare", busy: true });
    expect([view(a).busy, timers.has("talk")]).toEqual([[b], true]);
    act(b, { type: "prepare", busy: false });
    expect([view(a).busy, timers.has("talk")]).toEqual([[], false]);
    act(b, { type: "prepare", busy: true });
    timer("talk");
    expect(view(a).busy).toEqual([]);
    give(b, { wool: 1 });
    act(b, { type: "prepare", busy: true });
    act(b, { type: "idea", to: [a], give: some({ wool: 1 }), want: some({}) });
    leave(b);
    expect([state.talk!.busy, state.talk!.ideas]).toEqual([[], {}]);
  });

  it("can turn down what somebody proposes", () => {
    const { state, a, b, give, act } = empty();
    give(b, { clay: 1 });
    act(b, { type: "propose", give: some({ clay: 1 }), want: some({ wool: 1 }) });
    act(a, { type: "refuse", with: b });
    expect(state.replies[b]!.kind).toBe("refused");
    expect(() => act(a, { type: "trade", with: b, reply: state.replies[b]!.id })).toThrow("changed their mind");
  });

  it("works in games that were saved before it existed", () => {
    const { state, a, b, give, act, view } = empty();
    delete state.talk;
    give(a, { wool: 1 });
    expect(view(b).ideas).toEqual({});
    act(a, { type: "idea", to: null, give: some({ wool: 1 }), want: some({}) });
    expect(Object.keys(view(b).ideas)).toEqual([a]);
  });
});

describe("turns", () => {
  it("go round one by one with four players", () => {
    const { state, names, act, roll } = started({ count: 4 });
    for (const name of [...names, names[0]!]) {
      expect(state.actor).toBe(name);
      roll(1, 1);
      act(name, { type: "end" });
    }
  });

  it("come in pairs with five or six, and the partner cannot trade with others", () => {
    for (const count of [5, 6]) {
      const { state, names, act, roll, give, a } = started({ count });
      roll(1, 1);
      act(a, { type: "end" });
      const partner = names[3]!;
      expect([state.turn, state.actor, state.phase]).toEqual([a, partner, { name: "build" }]);
      expect(movers(state)).toEqual([partner]);
      give(partner, { wool: 4, stone: 1, grain: 1 });
      expect(() => act(partner, { type: "offer", to: null, give: some({ wool: 1 }), want: some({ clay: 1 }) })).toThrow("only trade with the supply");
      act(partner, { type: "buy" });
      act(partner, { type: "end" });
      expect([state.turn, state.actor, state.phase]).toEqual([names[1], names[1], { name: "roll" }]);
    }
  });
});

describe("winning", () => {
  it("happens at once, also with landmarks that nobody knew about", () => {
    const { state, a, b, give, act, view, hold } = empty({ goal: 8 });
    for (const at of [0, 10, 20]) state.buildings[at] = { owner: a, town: true };
    hold(a, "landmark");
    give(a, plenty);
    expect(view(b).seats[a]).toMatchObject({ points: 6, cards: null, cardCount: 1 });
    expect(view(a).seats[a]!.points).toBe(7);
    state.deck.push("landmark");
    act(a, { type: "buy" });
    expect(hexholm.result(state)).toMatchObject({ winners: [a], scores: { [a]: 8 } });
    expect(hexholm.activePlayers(state)).toEqual([]);
    expect(view(b).seats[a]!.cards).toHaveLength(2);
  });

  it("has to wait for your own turn", () => {
    const { state, a, b, act } = empty({ goal: 8 });
    for (const at of [0, 10, 20, 30]) state.buildings[at] = { owner: b, town: true };
    act(a, { type: "end" });
    expect(hexholm.result(state)?.winners).toEqual([b]);
  });
});

describe("skipping and leaving", () => {
  it("places the first pieces for whoever is gone", () => {
    const { state, names, skip, act } = table();
    act(names[0]!, { type: "build", what: "village", at: 0 });
    skip(names[0]!);
    expect(Object.keys(state.roads)).toHaveLength(1);
    while (state.phase.name === "found") skip(state.founding[0]!);
    expect(Object.keys(state.buildings)).toHaveLength(6);
  });

  it("throws the dice and ends the turn, also on a 7", () => {
    const { state, a, b, give, skip, act, ctx } = started();
    skip(a);
    while (state.phase.name === "discard") skip(hexholm.activePlayers(state)[0]!);
    expect([state.actor, state.phase]).toEqual([b, { name: "roll" }]);
    give(a, { wool: 8 });
    const bandit = state.bandit;
    ctx.random.die = () => 3.5;
    skip(b);
    expect(movers(state)).toEqual([a]);
    act(a, { type: "discard", goods: some({ wool: 4 }) });
    expect([state.bandit, state.actor]).toEqual([bandit, state.order[2]]);
  });

  it("skips any other part of a turn, and discards for somebody", () => {
    const { state, a, b, c, give, roll, skip, act } = started();
    give(a, { wool: 8 });
    give(c, { clay: 1 });
    roll(3, 4);
    skip(a);
    expect(countGoods(state.seats[a]!.goods)).toBe(4);
    skip(a);
    expect(state.actor).toBe(b);
    roll(1, 1);
    give(b, { wool: 1 });
    act(b, { type: "offer", to: null, give: some({ wool: 1 }), want: some({ clay: 1 }) });
    skip(c);
    expect(state.replies[c]!.kind).toBe("no");
    expect(state.actor).toBe(b);
    skip(b);
    expect(state.actor).toBe(c);
  });

  it("goes on without somebody, whoever's turn it is", () => {
    for (const phase of ["roll", "discard", "bandit", "build"] as const) {
      for (const who of [0, 1]) {
        const { state, names, give, roll, leave } = started({ count: 4 });
        give(names[1]!, { wool: 8 });
        if (phase === "discard" || phase === "bandit") roll(3, 4);
        if (phase === "bandit") state.phase = { name: "bandit", back: "build" };
        if (phase === "build") roll(1, 1);
        leave(names[who]!);
        expect(state.order).toHaveLength(3);
        expect(state.order).toContain(state.actor);
        expect(state.actor).toBe(who === 0 ? names[1] : names[0]);
        if (who === 1 && phase === "discard") expect(state.phase.name).toBe("bandit");
        expect(Object.values(state.buildings).some(({ owner }) => owner === names[who])).toBe(false);
        expect(Object.values(state.roads)).not.toContain(names[who]);
      }
    }
  });

  it("goes on without somebody while placing the first pieces", () => {
    const { state, names, leave, act, found } = table({ count: 4 });
    act(names[0]!, { type: "build", what: "village", at: 0 });
    leave(names[0]!);
    expect(state.phase).toEqual({ name: "found", village: null });
    found();
    expect(state.actor).toBe(names[1]);
  });

  it("ends pairs of turns when there are only four left", () => {
    const { state, names, leave, roll, act } = started({ count: 5 });
    roll(1, 1);
    act(names[0]!, { type: "end" });
    leave(names[3]!);
    expect([state.actor, state.phase]).toEqual([names[1], { name: "roll" }]);
    roll(1, 1);
    act(names[1]!, { type: "end" });
    expect(state.actor).toBe(names[2]);
  });
});

it("runs in a real session and never shows hands to the others", () => {
  const session = new GameSession(hexholm, { players: NAMES.slice(0, 3), config: { goal: 10 }, random: seededRandom(5) });
  for (let active = session.snapshot(null).active; (session.snapshot(null).view as View).phase.name === "start"; active = session.snapshot(null).active) session.act(active[0]!, { type: "roll" });
  const first = (session.snapshot(null).view as View).founding[0]!;
  session.act(first, { type: "build", what: "village", at: 3 });
  const seats = (session.snapshot("a").view as View).seats;
  expect([seats.a!.goods, seats.b!.goods, seats.b!.cards]).toEqual([emptyBag(), null, null]);
  expect(JSON.stringify(session.snapshot("a").view)).not.toContain('"deck":[');
  expect(() => session.act(first, { type: "market", give: "gold", take: "wool" })).toThrow();
});

describe("undoing", () => {
  /** What everyone can see and hold, without the news about it. */
  const look = (state: object) => {
    const { news: _, nextId: __, undos: ___, talk: ____, ...rest } = structuredClone(state) as Record<string, unknown>;
    return rest;
  };

  it("lets somebody change their first village and road until they are done", () => {
    const { state, names, act, view } = table();
    const a = names[0]!;
    const fresh = look(state);
    expect(view(a).canUndo).toBe(false);
    expect(() => act(a, { type: "end" })).toThrow("Place a village and a road first");
    act(a, { type: "build", what: "village", at: 0 });
    const road = spotsFor(state, a, "road")[0]!;
    act(a, { type: "build", what: "road", at: road });
    expect(state.founding[0]).toBe(a);
    expect(spotsFor(state, a, "road")).toEqual([]);
    act(a, { type: "undo" });
    expect(state.phase).toEqual({ name: "found", village: 0 });
    act(a, { type: "undo" });
    expect(look(state)).toEqual(fresh);
    act(a, { type: "build", what: "village", at: 0 });
    act(a, { type: "build", what: "road", at: road });
    act(a, { type: "end" });
    expect(state.founding[0]).toBe(names[1]);
    expect(view(names[1]!).canUndo).toBe(false);
  });

  it("gives the goods for everything built since, one piece at a time", () => {
    const { state, a, act, give, roll, view } = started();
    roll(1, 1);
    give(a, { timber: 2, clay: 2, grain: 2, stone: 3 });
    const before = look(state);
    act(a, { type: "build", what: "road", at: roadSpots(state, a)[0]! });
    const between = look(state);
    act(a, { type: "build", what: "town", at: townSpots(state, a)[0]! });
    act(a, { type: "undo" });
    expect(look(state)).toEqual(between);
    act(a, { type: "undo" });
    expect(look(state)).toEqual(before);
    expect(view(a).canUndo).toBe(false);
    expect(JSON.stringify(view(a))).not.toContain("undos");
    expect(() => act(a, { type: "undo" })).toThrow("nothing to undo");
  });

  it("stops at a bought card, a trade with the supply, and the end of the turn", () => {
    const { state, a, b, act, give, roll, view } = started();
    roll(1, 1);
    const lay = () => {
      give(a, { timber: 1, clay: 1, wool: 5, grain: 1, stone: 1 });
      act(a, { type: "build", what: "road", at: roadSpots(state, a)[0]! });
      expect(view(a).canUndo).toBe(true);
    };
    lay();
    act(a, { type: "buy" });
    expect(view(a).canUndo).toBe(false);
    lay();
    act(a, { type: "market", give: "wool", take: "grain" });
    expect(view(a).canUndo).toBe(false);
    lay();
    act(a, { type: "end" });
    expect(view(b).canUndo).toBe(false);
  });

  it("takes back free roads, but not the card", () => {
    const { state, a, act, hold, view } = started();
    hold(a, "crew");
    act(a, { type: "play", card: "crew" });
    expect(view(a).canUndo).toBe(false);
    for (let i = 0; i < 2; ++i) act(a, { type: "build", what: "road", at: roadSpots(state, a)[0]! });
    expect(state.phase).toEqual({ name: "roll" });
    act(a, { type: "undo" });
    expect(state.phase).toEqual({ name: "roads", left: 1, back: "roll" });
    act(a, { type: "undo" });
    expect(state.phase).toEqual({ name: "roads", left: 2, back: "roll" });
    expect(view(a).canUndo).toBe(false);
  });

  it("keeps a first road that somebody left without pressing Done", () => {
    const { state, names, act, skip } = table();
    act(names[0]!, { type: "build", what: "village", at: 0 });
    act(names[0]!, { type: "build", what: "road", at: spotsFor(state, names[0]!, "road")[0]! });
    skip(names[0]!);
    expect(Object.keys(state.roads)).toHaveLength(1);
    expect(state.founding[0]).toBe(names[1]);
  });
});
