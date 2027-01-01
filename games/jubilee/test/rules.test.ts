import { decode, encode, GameSession, seededRandom, type GameSnapshot } from "@bored/engine";
import { describe, expect, it } from "vitest";
import { CARDS, COLORS, type CalamityId, type Color, type Kind } from "../src/cards.js";
import { besideLocusts, CALAMITIES, CELLS, eatenBy, flights, goldOn, harmful, jubilee, MIDDLE, neighbours, nextSteps, walks, type Action, type Season, type View } from "../src/rules.js";

type State = ReturnType<typeof jubilee.setup>;
const at = (q: number, r: number) => CELLS.findIndex((c) => c.q === q && c.r === r);
const NORTH = 0, SOUTH = 3;

/** All sun, except the camp and what a test asks for. */
function game(change: (state: State) => void = () => {}) {
  const real = new GameSession(jubilee, { players: ["a"], config: {}, random: seededRandom(1) });
  const save = real.save();
  const state = decode(save.state) as State;
  state.tiles.forEach((tile, cell) => cell !== MIDDLE && (tile.kind = "sun"));
  change(state);
  const session = GameSession.restore(jubilee, { ...save, state: encode(state) }, Date.now());
  session.unpause();
  const see = () => (session.snapshot("a") as GameSnapshot<View>).view;
  return {
    session,
    see,
    act: (action: Action) => session.act("a", action),
    tile: (cell: number) => see().tiles[cell]!,
  };
}
const paint = (state: State, kind: Kind, ...cells: number[]) => cells.forEach((cell) => (state.tiles[cell]!.kind = kind));
const season = (state: State, name: Season, ...ids: CalamityId[]) => {
  state.season = name;
  // Written in the order they happen.
  state.calamities = ids.toReversed().map((id, i) => ({ key: `c${i}`, id, shown: i === ids.length - 1, direction: NORTH, tile: "sun" }));
  state.calamityDeck = [];
};
const own = (state: State, ...colors: Color[]) => colors.forEach((c) => (state.idols[c] = { lesser: true, greater: true }));

describe("setup", () => {
  it("lays out the island with the camp in the middle", () => {
    const { view } = new GameSession(jubilee, { players: ["a"], config: {} }).snapshot("a") as GameSnapshot<View>;
    for (const color of COLORS) expect(view.tiles.filter((t) => t.kind === color)).toHaveLength(6);
    expect(view.tiles[MIDDLE]!.kind).toBe("camp");
    expect(view).toMatchObject({ year: 1, season: "spring", at: MIDDLE, health: 3, gold: 0 });
    expect(view.hand).toHaveLength(12);
  });

  it("has the cards from the rules", () => {
    expect(CARDS.map((c) => c.steps.map((s) => ({ leaf: "G", sun: "Y", water: "B", wild: "W" })[s]).join(""))).toEqual([
      "BGGG", "YYGG", "BYGG", "WBBG", "GYYY", "BGYY", "BBYY", "WGGY", "YBBB", "GYBB", "GGBB", "WYYB",
    ]);
    expect(CARDS.filter((c) => !c.power).map((c) => c.id)).toEqual(["wild-leaf", "wild-sun", "wild-water"]);
  });
});

describe("walking", () => {
  it("uses every colour once and ends on the card's own", () => {
    const g = game((s) => {
      paint(s, "leaf", at(0, -1), at(1, -2));
      paint(s, "water", at(0, -2));
    });
    // Sun, sun, leaf, leaf: one of these ends on a sun tile.
    expect(() => g.act({ type: "walk", card: "growth", path: [at(0, -1), at(1, -2), at(2, -2), at(2, -1)] })).toThrow("does not match");
    g.act({ type: "walk", card: "growth", path: [at(1, 0), at(1, -1), at(0, -1), at(1, -2)] });
    expect(g.see().at).toBe(at(1, -2));
    expect(g.see().hand).not.toContain("growth");
    expect(g.see().used).toEqual(["growth"]);
  });

  it("never enters the camp, steps on a tile twice, jumps or stops early", () => {
    const g = game((s) => {
      s.at = at(0, -1);
      paint(s, "leaf", at(0, -2));
    });
    const bad = [
      [at(0, 0), at(0, 1), at(1, 0), at(1, -1)], // the camp
      [at(0, -2), at(1, -2), at(0, -2), at(1, -2)], // twice on one tile
      [at(0, -2), at(2, 0), at(1, 0), at(1, -1)], // not next to each other
      [at(0, -2), at(1, -2), at(1, -1)],
    ];
    for (const path of bad) expect(() => g.act({ type: "walk", card: "rainbows", path })).toThrow("does not match");
    for (const walk of walks(g.see(), "rainbows")) {
      expect(walk).not.toContain(MIDDLE);
      expect(new Set(walk).size).toBe(4);
    }
    g.act({ type: "walk", card: "rainbows", path: [at(0, -2), at(1, -2), at(1, -1), at(1, 0)] });
  });

  it("may come back to the tile it started on, once", () => {
    const start = at(0, -1);
    const set = (s: State) => ((s.at = start), paint(s, "leaf", at(0, -2)));
    const g = game(set);
    const loop = [at(0, -2), at(1, -2), at(1, -1)];
    expect(nextSteps(g.see(), "rainbows", loop)).toContain(start);
    g.act({ type: "walk", card: "rainbows", path: [...loop, start] });
    expect(g.see()).toMatchObject({ at: start, used: ["rainbows"] });

    // Or cross it and go on, but not cross it again.
    game(set).act({ type: "walk", card: "rainbows", path: [at(0, -2), start, at(1, -1), at(1, 0)] });
    expect(() => game(set).act({ type: "walk", card: "rainbows", path: [at(0, -2), start, at(1, -1), start] })).toThrow("does not match");
  });

  it("does not let a wildcard onto the camp", () => {
    const g = game((s) => ((s.at = at(0, -1)), paint(s, "leaf", at(1, -1), at(1, 0))));
    expect(walks(g.see(), "wild-sun").flat()).not.toContain(MIDDLE);
    expect(walks(g.see(), "wild-sun").length).toBeGreaterThan(0);
  });

  it("may end anywhere with the lesser idol", () => {
    const path = [at(0, -1), at(1, -1), at(2, -1), at(2, 0)];
    const set = (s: State) => paint(s, "leaf", at(2, 0));
    expect(() => game(set).act({ type: "walk", card: "rainbows", path })).toThrow("does not match");
    const g = game((s) => (set(s), (s.idols.sun.lesser = true)));
    g.act({ type: "walk", card: "rainbows", path });
    expect(g.see().at).toBe(at(2, 0));
  });

  it("only offers steps that can still be finished", () => {
    const g = game((s) => paint(s, "leaf", at(0, -2)));
    // The only leaf is two tiles away, and has to be on the way.
    expect(nextSteps(g.see(), "rainbows", []).length).toBeGreaterThan(0);
    expect(nextSteps(g.see(), "rainbows", [])).not.toContain(at(0, 1));
    expect(nextSteps(g.see(), "fountain", [])).toEqual([]);
  });
});

describe("the seasons", () => {
  const ring = [at(0, -1), at(1, -1), at(1, 0), at(0, 1)];

  it("plants only where a spring walk ends, one card each", () => {
    const g = game((s) => paint(s, "leaf", ring[0]!, ring[2]!, ring[3]!) ?? paint(s, "water", ring[1]!));
    g.act({ type: "walk", card: "fountain", path: ring });
    expect(g.see().tiles.flatMap((t, i) => (t.plant ? [i] : []))).toEqual([ring[3]]);
    expect(() => g.act({ type: "stay" })).toThrow("next season");
  });

  it("starts summer with a locust on every water tile and one of five calamities showing", () => {
    const g = game((s) => paint(s, "water", at(0, -2), at(0, 2), at(2, 0)));
    g.act({ type: "nextSeason" });
    const { calamities, tiles, season: now } = g.see();
    expect(now).toBe("summer");
    expect(tiles.flatMap((t, i) => (t.locust ? [i] : []))).toEqual([at(0, -2), at(0, 2), at(2, 0)]);
    expect(calamities.map((c) => c.id !== null)).toEqual([false, false, false, false, true]);
    expect(() => g.act({ type: "nextSeason" })).toThrow("every calamity");
  });

  it("goes on to autumn by itself, where the locusts are gone", () => {
    const g = game((s) => (season(s, "summer", "appetite"), (s.tiles[at(2, 0)]!.locust = "l")));
    g.act({ type: "stay" });
    expect(g.see().season).toBe("autumn");
    expect(g.see().tiles.some((t) => t.locust)).toBe(false);
  });

  it("harvests whatever it walks through in autumn, with more beside three water tiles", () => {
    const g = game((s) => {
      s.season = "autumn";
      paint(s, "leaf", ring[0]!, ring[2]!, ring[3]!);
      paint(s, "water", ring[1]!, at(2, 0), at(2, -1));
      s.tiles[ring[0]!]!.plant = s.tiles[ring[2]!]!.plant = true;
    });
    g.act({ type: "walk", card: "fountain", path: ring });
    expect(g.see().gold).toBe(1 + 2);
    // The plants stay, without their gold. None were planted in autumn either.
    expect(g.see().tiles.flatMap((t, i) => (t.plant ? [[i, t.picked]] : [])).sort()).toEqual([[ring[0], true], [ring[2], true]].sort());
    expect(goldOn(g.see().tiles, ring[0]!)).toBe(0);
    g.act({ type: "walk", card: "wild-leaf", path: walks(g.see(), "wild-leaf").find((w) => w.includes(ring[2]!))! });
    expect(g.see().gold).toBe(3);
    g.act({ type: "nextSeason" });
    expect(g.see()).toMatchObject({ season: "winter" });
    expect(g.see().tiles.some((t) => t.plant || t.picked)).toBe(false);
  });

  it("sells idols after winter, then starts the next year where the last one ended", () => {
    const g = game((s) => {
      season(s, "winter", "slope");
      s.gold = 7;
      s.health = 2;
      s.at = at(2, 0);
      s.hand = [];
    });
    g.act({ type: "stay" });
    expect(g.see().phase).toEqual({ name: "market" });
    expect(() => g.act({ type: "buy", color: "sun", idol: "greater" })).toThrow("lesser idol first");
    g.act({ type: "buy", color: "sun", idol: "lesser" });
    expect(() => g.act({ type: "buy", color: "sun", idol: "lesser" })).toThrow("already");
    g.act({ type: "buy", color: "sun", idol: "greater" });
    g.act({ type: "buy", color: "leaf", idol: "lesser" });
    expect(() => g.act({ type: "buy", color: "leaf", idol: "greater" })).toThrow("A greater idol costs 3 gold");
    expect(() => g.act({ type: "buy", color: "water", idol: "lesser" })).toThrow("A lesser idol costs 2 gold");
    const before = g.see().tiles.map((t) => t.id);
    g.act({ type: "nextYear" });
    expect(g.see()).toMatchObject({ year: 2, season: "spring", at: at(2, 0), gold: 0, health: 2, used: [], idols: { sun: { greater: true } } });
    expect(g.see().hand).toHaveLength(12);
    expect(g.see().tiles.map((t) => t.id)).toEqual(
      before.map((id, i) => (i === MIDDLE ? before[at(2, 0)] : i === at(2, 0) ? "camp" : id)),
    );
    expect(g.see().news).toHaveLength(1);
  });

  it("goes on without any cards left", () => {
    const g = game((s) => (s.hand = []));
    g.act({ type: "nextSeason" });
    for (let i = 0; g.see().season === "summer"; ++i) {
      // Everlasting Summer adds two more.
      expect(i).toBeLessThan(CALAMITIES + 2);
      g.act({ type: "stay" });
    }
    g.act({ type: "nextSeason" });
    expect(g.see().season).toBe("winter");
  });
});

describe("summer calamities", () => {
  it("moves locusts together, eating plants and coming back on the other side", () => {
    const g = game((s) => {
      season(s, "summer", "advance", "appetite");
      s.tiles[at(1, 1)]!.locust = "one";
      s.tiles[at(-1, -1)]!.locust = "two";
      s.tiles[at(1, 0)]!.plant = true;
    });
    g.act({ type: "stay" });
    expect(g.tile(at(1, 0))).toMatchObject({ locust: "one", plant: false });
    expect(g.tile(at(-1, 2)).locust).toBe("two");
  });

  it("kills locusts that reach the player, which saves the plant there", () => {
    const g = game((s) => {
      season(s, "summer", "advance", "appetite");
      s.at = at(1, 0);
      s.tiles[at(1, 0)]!.plant = true;
      s.tiles[at(1, 1)]!.locust = "one";
    });
    g.act({ type: "stay" });
    expect(g.tile(at(1, 0))).toMatchObject({ locust: null, plant: true });
    expect(g.see().tiles.some((t) => t.locust)).toBe(false);
  });

  it("evolves wings, eating on the way too", () => {
    const g = game((s) => {
      season(s, "summer", "wings", "advance", "appetite");
      s.calamities.forEach((c) => (c.shown = true));
      s.tiles[at(1, 1)]!.locust = "one";
      s.tiles[at(1, 0)]!.plant = s.tiles[at(1, -1)]!.plant = true;
    });
    g.act({ type: "stay" });
    expect(g.tile(at(1, 1)).locust).toBe("one"); // only faster, it does not move them
    g.act({ type: "stay" });
    expect(g.tile(at(1, -1)).locust).toBe("one");
    expect(g.see().tiles.some((t) => t.plant)).toBe(false);
  });

  it("eats everything next to a locust", () => {
    const g = game((s) => {
      season(s, "summer", "appetite", "advance");
      s.tiles[at(1, 1)]!.locust = "one";
      s.tiles[at(1, 0)]!.plant = s.tiles[at(-1, 0)]!.plant = true;
    });
    g.act({ type: "stay" });
    expect(g.see().tiles.flatMap((t, i) => (t.plant ? [i] : []))).toEqual([at(-1, 0)]);
  });

  it("infests the camp after every calamity, but not under the player", () => {
    const g = game((s) => season(s, "summer", "infestation", "advance", "appetite", "appetite"));
    g.act({ type: "stay" });
    expect(g.tile(MIDDLE).locust).toBeNull();
    const h = game((s) => (season(s, "summer", "infestation", "advance", "appetite", "appetite"), (s.at = at(2, 0)), s.calamities.forEach((c) => (c.shown = true))));
    h.act({ type: "stay" });
    const first = h.tile(MIDDLE).locust;
    expect(first).toBeTruthy();
    h.act({ type: "stay" });
    expect(h.tile(at(0, -1)).locust).toBe(first);
    expect(h.tile(MIDDLE).locust).toBeTruthy();
    h.act({ type: "stay" });
    expect(h.see().tiles.filter((t) => t.locust)).toHaveLength(2);
  });

  it("draws two more, and shows one at a time", () => {
    const g = game((s) => (season(s, "summer", "everlasting", "wings"), (s.calamityDeck = ["appetite", "advance", "advance"])));
    g.act({ type: "stay" });
    expect(g.see().calamities.map((c) => c.id)).toEqual([null, null, "wings"]);
    g.act({ type: "stay" });
    expect(g.see().calamities.map((c) => c.id)).toEqual([null, "appetite"]);
  });

  it("rolls the direction when it is shown, before the player moves", () => {
    const g = game((s) => season(s, "summer", "appetite", "advance"));
    g.act({ type: "stay" });
    expect(g.see().calamities[0]).toMatchObject({ id: "advance", direction: expect.any(Number) });
  });
});

describe("seeing what locusts will do", () => {
  const set = (s: State) => {
    s.tiles[at(0, -2)]!.locust = "loops";
    s.tiles[at(1, 1)]!.locust = "meets";
    s.tiles[at(0, 2)]!.plant = s.tiles[at(0, 1)]!.plant = s.tiles[at(1, 0)]!.plant = true;
    s.at = at(1, 0);
  };
  it("finds every tile touched, round the edge and up to the player", () => {
    const { tiles } = game(set).see();
    const moves = flights(tiles, at(1, 0), NORTH, 2);
    expect(moves).toContainEqual({ locust: "loops", cells: [at(0, 2), at(0, 1)], dies: false });
    expect(moves).toContainEqual({ locust: "meets", cells: [], dies: true });
    expect(eatenBy(tiles, moves).sort()).toEqual([at(0, 2), at(0, 1)].sort());
    expect(flights(tiles, at(1, 0), SOUTH, 1)).toContainEqual({ locust: "loops", cells: [at(0, -1)], dies: false });
  });

  it("matches what then happens", () => {
    for (const calamity of ["advance", "appetite"] as const) {
      for (let direction = 0; direction < 6; ++direction) {
        for (const wings of [false, true]) {
          const g = game((s) => {
            season(s, "summer", calamity, "wings");
            s.calamities.at(-1)!.direction = direction;
            if (wings) s.lasting = ["wings"];
            set(s);
          });
          const { tiles, at: player } = g.see();
          const moves = flights(tiles, player, direction, wings ? 2 : 1);
          const eaten = calamity === "advance" ? eatenBy(tiles, moves) : besideLocusts(tiles);
          g.act({ type: "stay" });
          expect(g.see().tiles.flatMap((t, i) => (tiles[i]!.plant && !t.plant ? [i] : []))).toEqual(eaten.sort((a, b) => a - b));
          if (calamity === "advance") {
            for (const { locust, cells, dies } of moves) expect(g.see().tiles.findIndex((t) => t.locust === locust)).toBe(dies ? -1 : cells.at(-1));
          }
        }
      }
    }
  });
});

describe("winter calamities", () => {
  const cells = (id: CalamityId, tile: Color | null = null) => {
    const g = game((s) => paint(s, "water", at(2, 0), at(0, 1)));
    return harmful(g.see().tiles, id, tile);
  };
  it("harms the right tiles", () => {
    expect(cells("blizzard", "water").sort()).toEqual([at(2, 0), at(0, 1)].sort());
    expect(cells("avalanche", "water")).toHaveLength(17);
    expect(cells("avalanche", "water")).toContain(MIDDLE);
    expect(cells("tornado")).toHaveLength(8);
    expect(cells("hurricane")).toHaveLength(11);
    expect(cells("hurricane")).toContain(MIDDLE);
    expect(cells("home")).toHaveLength(12);
    expect(cells("toxic").sort()).toEqual([...neighbours(MIDDLE)].sort());
    for (const id of ["silent", "slope"] as const) expect(cells(id)).toEqual([]);
  });

  it("costs 1 health on a harmful tile, and ends the game at 0", () => {
    const g = game((s) => (season(s, "winter", "hurricane", "tornado", "hurricane"), (s.health = 2)));
    g.act({ type: "stay" });
    expect(g.see().health).toBe(1);
    g.act({ type: "stay" });
    expect(g.see().health).toBe(1);
    g.act({ type: "stay" });
    expect(g.session.result).toMatchObject({ winners: [], reason: "You did not survive the winter of year 1" });
  });

  it("forbids wildcards only after the turn in which Slippery Slope is shown", () => {
    const set = (s: State) => {
      season(s, "winter", "slope", "tornado", "tornado");
      paint(s, "leaf", at(0, -1), at(1, -1));
    };
    const path = [at(0, -1), at(1, -1), at(1, 0), at(2, 0)];
    const last = game(set);
    expect(last.see().slippery).toBe(false);
    last.act({ type: "walk", card: "wild-sun", path });
    expect(last.see().slippery).toBe(true);
    const g = game(set);
    g.act({ type: "stay" });
    expect(() => g.act({ type: "walk", card: "wild-sun", path })).toThrow("Too slippery");
    const covered = game((s) => (set(s), (s.cover = 1)));
    covered.act({ type: "stay" });
    expect(covered.see().slippery).toBe(false);
    covered.act({ type: "walk", card: "wild-sun", path });
  });
});

describe("powers", () => {
  const ring = [at(0, -1), at(1, -1), at(1, 0), at(0, 1)];
  /** Makes a card's walk possible around the camp, ending south of it. */
  const pave = (s: State, card: string, ...colors: Color[]) => {
    CARDS.find((c) => c.id === card)!.steps.forEach((kind, i) => paint(s, kind as Kind, ring[i]!));
    own(s, ...colors);
  };
  const walk = (card: string): Action => ({ type: "walk", card, path: ring });

  it("does nothing without the greater idol", () => {
    const g = game((s) => (pave(s, "fountain"), (s.health = 1), (s.idols.leaf.lesser = true)));
    g.act(walk("fountain"));
    expect(g.see().health).toBe(1);
    expect(() => g.act({ type: "power", card: "laminar", to: 0 })).toThrow("greater idol");
  });

  it("Fountain of Youth heals, up to 3", () => {
    const g = game((s) => (pave(s, "fountain", "leaf"), (s.health = 1)));
    g.act(walk("fountain"));
    expect(g.see().health).toBe(2);
    const full = game((s) => pave(s, "fountain", "leaf"));
    full.act(walk("fountain"));
    expect(full.see().health).toBe(3);
  });

  it("Growth Formula plants all around in any season, and not for harvesting right away", () => {
    const g = game((s) => {
      pave(s, "growth", "leaf");
      paint(s, "leaf", at(-1, 1), at(0, 2), at(0, -2));
      s.season = "autumn";
    });
    g.act(walk("growth"));
    expect(g.see().tiles.flatMap((t, i) => (t.plant ? [i] : [])).sort()).toEqual([at(0, 1), at(1, 0), at(-1, 1), at(0, 2)].sort());
    expect(g.see().gold).toBe(0);
  });

  it("Growth Formula gives harvested plants their gold back, but nothing grows in winter", () => {
    const grow = (name: Season) => {
      const g = game((s) => {
        pave(s, "growth", "leaf");
        if (name === "winter") season(s, name, "slope");
        else s.season = name;
        if (name === "autumn") Object.assign(s.tiles[at(0, 1)]!, { kind: "leaf", plant: true, picked: true });
      });
      g.act(walk("growth"));
      return g.see().tiles;
    };
    expect(goldOn(grow("autumn"), at(0, 1))).toBe(1);
    expect(grow("winter").some((t) => t.plant)).toBe(false);
  });

  it("Reap What You Sow doubles everything from the walk", () => {
    const g = game((s) => {
      pave(s, "reap", "leaf");
      s.season = "autumn";
      paint(s, "water", at(2, 0), at(2, -1), at(1, 1));
      s.tiles[at(1, 0)]!.plant = s.tiles[at(0, 1)]!.plant = true;
    });
    g.act(walk("reap"));
    expect(g.see().gold).toBe((2 + 1) * 2);
  });

  it("never gives more than 15 gold", () => {
    const g = game((s) => {
      pave(s, "reap", "leaf");
      s.season = "autumn";
      s.gold = 14;
      s.tiles[at(1, 0)]!.plant = s.tiles[at(0, 1)]!.plant = true;
    });
    g.act(walk("reap"));
    expect(g.see().gold).toBe(15);
    expect(g.see().news.join(" ")).toContain("harvested 1 gold. You cannot hold more than 15.");
  });

  it("remembers the calamities of this season", () => {
    const g = game((s) => season(s, "summer", "appetite", "wings", "appetite"));
    g.act({ type: "stay" });
    g.act({ type: "stay" });
    expect(g.see().past.map((c) => c.id)).toEqual(["appetite", "wings"]);
    g.act({ type: "stay" });
    expect(g.see()).toMatchObject({ season: "autumn", past: [{}, {}, {}] });
    g.act({ type: "nextSeason" });
    expect(g.see()).toMatchObject({ season: "winter", past: [], undrawn: 8 - 5 });
  });

  it("Sunshine and Rainbows ignores this calamity and the next", () => {
    const g = game((s) => (own(s, "sun"), season(s, "winter", "hurricane", "silent", "hurricane", "tornado"), (s.calamityDeck = ["toxic"])));
    g.act({ type: "power", card: "rainbows" });
    expect(g.see()).toMatchObject({ health: 3, cover: 1, at: MIDDLE });
    g.act({ type: "stay" });
    expect(g.see().calamities).toHaveLength(2); // nothing was drawn
    g.act({ type: "stay" });
    expect(g.see().health).toBe(2);
    expect(() => game((s) => own(s, "sun")).act({ type: "power", card: "rainbows" })).toThrow("no calamities");
  });

  it("Irradiate kills locusts next to where it ends", () => {
    const g = game((s) => {
      pave(s, "irradiate", "sun");
      season(s, "summer", "wings", "appetite");
      for (const cell of [at(0, 2), at(-1, 1), at(-2, 0)]) s.tiles[cell]!.locust = `l${cell}`;
    });
    g.act(walk("irradiate"));
    expect(g.see().tiles.flatMap((t, i) => (t.locust ? [i] : []))).toEqual([at(-2, 0)]);
  });

  it("Clear Skies reveals the rest of the season", () => {
    const g = game((s) => (pave(s, "clear-skies", "sun"), season(s, "winter", "slope", "blizzard", "tornado")));
    g.act(walk("clear-skies"));
    expect(g.see().calamities.map((c) => c.id)).toEqual(["tornado", "blizzard"]);
    expect(COLORS).toContain(g.see().calamities[1]!.tile);
  });

  it("Laminar Flow jumps anywhere but the camp, and harvests there", () => {
    const g = game((s) => (own(s, "water"), (s.season = "autumn"), (s.tiles[at(2, 0)]!.plant = true), (s.at = at(0, 1))));
    expect(() => g.act({ type: "power", card: "laminar", to: MIDDLE })).toThrow("not the camp");
    expect(() => g.act({ type: "power", card: "laminar" })).toThrow("not the camp");
    g.act({ type: "power", card: "laminar", to: at(2, 0) });
    expect(g.see()).toMatchObject({ at: at(2, 0), gold: 1 });
  });

  it("Rejuvenate brings back another used card, before the calamity", () => {
    const g = game((s) => {
      pave(s, "rejuvenate", "water");
      season(s, "winter", "slope", "tornado");
      s.hand = ["rejuvenate"];
      s.used = ["fountain", "sands"];
    });
    g.act(walk("rejuvenate"));
    expect(g.see().phase.name).toBe("recover");
    expect(() => g.act({ type: "recover", card: "rejuvenate" })).toThrow("another card");
    expect(g.see().calamities).toHaveLength(2);
    g.act({ type: "recover", card: "sands" });
    expect(g.see()).toMatchObject({ hand: ["sands"], used: ["fountain", "rejuvenate"], phase: { name: "move" } });
    expect(g.see().calamities).toHaveLength(1);
  });

  it("Shifting Sands swaps any two tiles with everything on them, even the camp", () => {
    const g = game((s) => {
      pave(s, "sands", "water");
      season(s, "summer", "wings", "infestation", "appetite");
      s.tiles[at(-2, 0)]!.plant = true;
      s.tiles[MIDDLE]!.locust = "l";
    });
    g.act(walk("sands"));
    expect(() => g.act({ type: "swap", cells: [1, 1] })).toThrow("different");
    g.act({ type: "swap", cells: [MIDDLE, at(-2, 0)] });
    expect(g.tile(at(-2, 0))).toMatchObject({ kind: "camp", locust: "l" });
    expect(g.tile(MIDDLE)).toMatchObject({ kind: "sun", plant: true });
    expect(walks(g.see(), "irradiate").flat()).not.toContain(at(-2, 0));
    // It stays that way in the next year.
    const later = game((s) => {
      season(s, "winter", "slope");
      [s.tiles[1], s.tiles[2]] = [s.tiles[2]!, s.tiles[1]!];
      s.health = 3;
    });
    const order = later.see().tiles.map((t) => t.id);
    later.act({ type: "stay" });
    later.act({ type: "nextYear" });
    expect(later.see().tiles.map((t) => t.id)).toEqual(order);
    const mine = game((s) => pave(s, "sands", "water"));
    mine.act(walk("sands"));
    mine.act({ type: "swap", cells: [at(0, 1), at(2, 0)] });
    expect(mine.see().at).toBe(at(2, 0));
  });
});

describe("the end", () => {
  const market = (s: State) => ((s.phase = { name: "market" }), own(s, "leaf", "sun"), (s.idols.water.lesser = true), (s.gold = 3));
  it("is won with the third greater idol, even at the end of year 6", () => {
    const g = game((s) => (market(s), (s.year = 6)));
    g.act({ type: "buy", color: "water", idol: "greater" });
    expect(g.see().gold).toBe(0);
    expect(g.session.result!.winners).toEqual(["a"]);
  });
  it("is lost after 6 years", () => {
    const g = game((s) => (market(s), (s.year = 6)));
    g.act({ type: "nextYear" });
    expect(g.session.result).toEqual({ winners: [], reason: "Six years have passed, and the seventh is for rest" });
  });
  it("does not show what is face down", () => {
    const g = game((s) => season(s, "winter", "slope", "blizzard", "toxic"));
    expect(JSON.stringify(g.see())).not.toMatch(/blizzard|toxic/);
  });
});
