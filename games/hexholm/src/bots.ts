import { withBots, type BotLevel, type BotSeat, type PlayerId, type Random } from "@bored/engine";
import { chances, GOODS, GRIDS } from "./map.js";
import {
  COSTS, countGoods, covers, emptyBag, foundingSpots, hexholm, HAND_LIMIT, isFree, LONGEST_ROAD, BIGGEST_GUARD, isFor, movers, neighboursOf, piecesLeft, rateOf, roadLength, roadSpots,
  spotsFor, townSpots, type Action, type Bag, type Board, type Config, type Deal, type Piece, type View,
} from "./rules.js";

/** What a bot cares about, in points. Playing many whole games against each other decided the numbers. */
export interface Taste {
  /** For making goods faster. */
  speed: number;
  /** After this many throws, something is worth about a third of having it now. */
  patience: number;
  /** For a card whose kind is not known yet. */
  card: number;
  /** For each step towards the biggest guard. */
  guard: number;
  /** For each road in the longest row. */
  road: number;
  /** For the second and third best thing to build, next to the best. */
  others: number;
  /** For every good in the hand, and for every one above the limit. */
  hand: number;
  risk: number;
  /** For building something now instead of waiting for better. */
  eager: number;
  /** A trade has to be worth at least this. */
  margin: number;
  /** How much it minds helping someone, for each point they have more than it has. */
  envy: number;
  /** For room to grow around a first village, and for what the bandit keeps others from making. */
  room: number;
  harm: number;
  /** What an offer has to bring to be worth asking, and how much it minds what the others gain from it. */
  matters: number;
  spite: number;
  /** How much easier it trades with somebody for each good turn they did it, and how much likelier others are to take what they asked for. */
  loyal: number;
  listens: number;
}
interface Habits extends Taste {
  /** How far off its judgement can be, in points. */
  sloppy: number;
  /** How many roads ahead it looks. */
  reach: number;
  /** Offers in one turn. People have to answer all of them, so it asks only when it matters. */
  offers: number;
  /** Whether it suggests another deal instead of only saying no. */
  haggles: boolean;
  /** Whether it remembers what the others took. */
  remembers: boolean;
  /** Whether it goes after whoever is ahead, and stops trading with somebody about to win. */
  watches: boolean;
  /** Whether it plans both first villages together, and where their roads could lead. */
  plans: boolean;
  /** Whether it offers what others could use, also several goods at once. */
  deals: boolean;
  /** Whether it tells the others what it needs, and proposes trades in their turns. */
  talks: boolean;
}

type Seated = BotSeat<View, Config>;

// ---- How long things take

const indexes: readonly number[] = [0, 1, 2, 3, 4];
const listed = (goods: Bag): number[] => GOODS.map((good) => goods[good]);
const PRICE = { road: listed(COSTS.road), village: listed(COSTS.village), town: listed(COSTS.town), card: listed(COSTS.card) };
const plus = (a: number[], b: number[], times = 1): number[] => a.map((value, i) => value + b[i]! * times);
const LONGEST_WAIT = 90;

/** After how many throws somebody probably has all of this, if they swap what they do not need with the supply. */
function wait(cost: number[], goods: number[], income: number[], rates: number[]): number {
  let [short, spare] = [0, 0];
  for (const i of indexes) {
    const over = goods[i]! - cost[i]!;
    if (over < 0) short -= over;
    else spare += Math.floor(over / rates[i]!);
  }
  if (spare >= short) return 0;
  let [low, high] = [0, LONGEST_WAIT];
  for (let step = 0; step < 8; ++step) {
    const t = (low + high) / 2;
    let missing = 0;
    for (const i of indexes) {
      const over = goods[i]! + income[i]! * t - cost[i]!;
      missing -= over < 0 ? over : over / rates[i]!;
    }
    if (missing <= 0) high = t;
    else low = t;
  }
  return high;
}

const NOTHING = [0, 0, 0, 0, 0];
/** How fast somebody builds from nothing, about 1 for a good start. */
const speedOf = (income: number[], rates: number[]): number =>
  5 / (3 + wait(PRICE.village, NOTHING, income, rates)) + 5 / (3 + wait(PRICE.town, NOTHING, income, rates)) + 3 / (3 + wait(PRICE.card, NOTHING, income, rates)) + 2 / (3 + wait(PRICE.road, NOTHING, income, rates));

/** What the tiles around a corner bring in with each throw. The bandit will not stay forever. */
function harvestAt(board: Board, corner: number, times = 1): number[] {
  const income = [0, 0, 0, 0, 0];
  for (const i of GRIDS[board.size].corners[corner]!.tiles) {
    const { land, number } = board.tiles[i]!;
    if (land !== "barren") income[GOODS.indexOf(land)]! += (times * chances(number) * (board.bandit === i ? 0.6 : 1)) / 36;
  }
  return income;
}
function incomeOf(board: Board, player: PlayerId): number[] {
  let income = NOTHING;
  for (const [at, { owner, town }] of Object.entries(board.buildings)) if (owner === player) income = plus(income, harvestAt(board, Number(at), town ? 2 : 1));
  return income;
}
const ratesOf = (board: Board, player: PlayerId): number[] => GOODS.map((good) => rateOf(board, player, good));
/** The same rates with another village here. */
function ratesWith(board: Board, rates: number[], corner: number): number[] {
  const port = board.ports.find(({ edge }) => GRIDS[board.size].edges[edge]!.ends.includes(corner));
  return port ? rates.map((rate, i) => (port.harbour === "any" ? Math.min(rate, 3) : port.harbour === GOODS[i] ? 2 : rate)) : rates;
}

// ---- What is worth doing

/** Something to save up for. */
interface Plan {
  cost: number[];
  /** In points, if it were there now. */
  value: number;
  /** What to build first, or null for a card. */
  first: { what: Piece; at: number } | null;
}
/** Everything about a board that does not depend on the goods in the hand. */
interface Outlook {
  base: number;
  plans: Plan[];
  income: number[];
  rates: number[];
  points: number;
}

/** Free corners within so many roads, with the first road towards them. */
function reachable(board: Board, me: PlayerId, reach: number): { corner: number; roads: number; first: number | null }[] {
  const { corners, edges } = GRIDS[board.size];
  const seen = new Map<number, { roads: number; first: number | null }>();
  const mine = Object.entries(board.roads).flatMap(([edge, owner]) => (owner === me ? edges[Number(edge)]!.ends : []));
  let now = [...new Set([...mine, ...Object.entries(board.buildings).flatMap(([at, { owner }]) => (owner === me ? [Number(at)] : []))])];
  for (const corner of now) seen.set(corner, { roads: 0, first: null });
  const passable = (corner: number) => (board.buildings[corner]?.owner ?? me) === me;
  for (let roads = 1; roads <= reach; ++roads) {
    const next: number[] = [];
    for (const corner of now) {
      if (!passable(corner)) continue;
      for (const edge of corners[corner]!.edges) {
        if (board.roads[edge] !== undefined) continue;
        const end = edges[edge]!.ends.find((other) => other !== corner)!;
        if (seen.has(end)) continue;
        seen.set(end, { roads, first: seen.get(corner)!.first ?? edge });
        next.push(end);
      }
    }
    now = next;
  }
  return [...seen].flatMap(([corner, { roads, first }]) => (isFree(board, corner) ? [{ corner, roads, first }] : []));
}

interface Around {
  view: View;
  me: PlayerId;
  goal: number;
}

function lookAt(board: Board, { view, me, goal }: Around, habits: Habits, extra = { points: 0, cards: 0, guards: 0 }): Outlook {
  const { corners } = GRIDS[board.size];
  const seat = view.seats[me]!;
  const left = piecesLeft(board, me);
  const income = incomeOf(board, me);
  const rates = ratesOf(board, me);
  const speed = speedOf(income, rates);

  const length = roadLength(board, me);
  const others = view.order.filter((id) => id !== me);
  const rival = Math.max(0, ...others.map((id) => (board === view ? view.seats[id]!.road : roadLength(board, id))));
  const mineNow = view.longestRoad === me;
  const longest = length >= LONGEST_ROAD && (mineNow ? length >= rival : length > rival);
  const built = Object.values(board.buildings).reduce((sum, { owner, town }) => sum + (owner === me ? (town ? 2 : 1) : 0), 0);
  const landmarks = seat.cards?.filter(({ card }) => card === "landmark").length ?? 0;
  const points = built + landmarks + (longest ? 2 : 0) + (view.biggestGuard === me ? 2 : 0) + extra.points;
  /** Making goods matters less and less towards the end. */
  const time = Math.max(0.15, (goal - points) / goal);
  const faster = habits.speed * time;

  const plans: Plan[] = [];
  if (left.town > 0) {
    for (const at of townSpots(board, me)) {
      plans.push({ cost: PRICE.town, value: 1 + faster * (speedOf(plus(income, harvestAt(board, at)), rates) - speed), first: { what: "town", at } });
    }
  }
  if (left.village > 0) {
    for (const { corner, roads, first } of reachable(board, me, Math.min(habits.reach, left.road))) {
      const gain = speedOf(plus(income, harvestAt(board, corner)), ratesWith(board, rates, corner)) - speed;
      // Somebody else may get there first.
      const contested = corners[corner]!.edges.some((edge) => board.roads[edge] !== undefined && board.roads[edge] !== me);
      plans.push({
        cost: plus(PRICE.village, PRICE.road, roads),
        value: (1 + faster * gain) * (contested ? (roads > 0 ? 0.6 : 1.1) : 1),
        first: first === null ? { what: "village", at: corner } : { what: "road", at: first },
      });
    }
  }
  const needed = Math.max(LONGEST_ROAD, rival + 1) - length;
  if (!longest && needed <= Math.min(3, left.road)) {
    const spot = roadSpots(board, me).find((edge) => roadLength({ ...board, roads: { ...board.roads, [edge]: me } }, me) > length);
    if (spot !== undefined) plans.push({ cost: plus(NOTHING, PRICE.road, needed), value: (view.longestRoad ? 2.3 : 2) * 0.85 ** (needed - 1), first: { what: "road", at: spot } });
  }
  const guards = seat.guards + (seat.cards?.filter(({ card }) => card === "guard").length ?? 0) + extra.guards;
  const best = Math.max(BIGGEST_GUARD - 1, ...others.map((id) => view.seats[id]!.guards));
  const race = view.biggestGuard === me ? 0.3 : best - guards <= 2 ? habits.guard : habits.guard / 2;
  if (view.deck > 0) plans.push({ cost: PRICE.card, value: habits.card + race, first: null });

  const base = points + (points >= goal ? 100 : 0) + faster * speed + length * habits.road + (seat.cardCount + extra.cards) * (habits.card + race) * 0.9;
  return { base, plans, income, rates, points };
}

/** What somebody with this board and these goods can look forward to, in points. */
function worth({ base, plans, income, rates }: Outlook, goods: number[], habits: Habits, players: number): number {
  let [first, second, third] = [0, 0, 0];
  for (const { cost, value } of plans) {
    const throws = wait(cost, goods, income, rates);
    // Anything that cannot be done now has to wait for the next turn at least.
    const now = value * Math.exp(-(throws === 0 ? 0 : throws + players / 2) / habits.patience);
    if (now > first) [first, second, third] = [now, first, second];
    else if (now > second) [second, third] = [now, second];
    else if (now > third) third = now;
  }
  const count = goods.reduce((sum, n) => sum + n, 0);
  return base + first + habits.others * (second + third * 0.6) + habits.hand * Math.min(count, HAND_LIMIT) - habits.risk * Math.max(0, count - HAND_LIMIT);
}

// ---- Choosing

interface Mind extends Around {
  habits: Habits;
  random: Random;
  goods: number[];
  outlook: Outlook;
  /** What these goods would be worth with the board as it is. */
  judge: (goods: number[]) => number;
  noise: () => number;
  /** People hear what it thinks about their offers. With bots, it goes straight to trading. */
  isPerson: (id: PlayerId) => boolean;
  people: PlayerId[] | undefined;
}

function think({ me, view, config, random, people }: Seated, habits: Habits): Mind {
  const around: Around = { view, me, goal: config.goal };
  const outlook = lookAt(view, around, habits);
  return {
    ...around, habits, random, outlook, people,
    isPerson: (id) => !people || people.includes(id),
    goods: listed(view.seats[me]!.goods ?? emptyBag()),
    judge: (goods) => worth(outlook, goods, habits, view.order.length),
    noise: () => (habits.sloppy * random.int(1000)) / 1000,
  };
}
const withPiece = (board: Board, me: PlayerId, what: Piece, at: number): Board =>
  what === "road"
    ? { ...board, roads: { ...board.roads, [at]: me } }
    : { ...board, buildings: { ...board.buildings, [at]: { owner: me, town: what === "town" } } };
/** What the board would be worth with one more piece. */
const afterPiece = (mind: Mind, what: Piece, at: number, goods: number[]): number =>
  worth(lookAt(withPiece(mind.view, mind.me, what, at), mind, mind.habits), goods, mind.habits, mind.view.order.length);

const best = <T>(items: readonly T[], score: (item: T) => number): { item: T; score: number } | null => {
  let top: { item: T; score: number } | null = null;
  for (const item of items) {
    const value = score(item);
    if (!top || value > top.score) top = { item, score: value };
  }
  return top;
};

/** What is known about somebody's goods. */
const goodsOf = ({ view, habits }: Mind, player: PlayerId): number[] => {
  const seat = view.seats[player]!;
  if (!habits.remembers) return GOODS.map(() => seat.count / GOODS.length);
  // They can only offer what they have.
  const shown = view.asked[player] && listed(view.asked[player].give);
  return listed(view.guesses[player]!).map((n, i) => Math.max(n, shown?.[i] ?? 0));
};
/** How much somebody has to be stopped. 1 for an ordinary opponent. */
function threat({ view, me, habits, goal }: Mind, player: PlayerId): number {
  if (!habits.watches) return 1;
  const { points } = view.seats[player]!;
  return Math.max(0.3, 1 + (points - view.seats[me]!.points) * 0.15) * (points >= goal - 2 ? 2 : 1);
}

/** What a corner brings in, for somebody who may have another village already. */
const settleAt = (board: Board, income: number[], rates: number[], corner: number): number => speedOf(plus(income, harvestAt(board, corner)), ratesWith(board, rates, corner));
const firstGoods = (board: Board, corner: number): number[] => {
  const goods = [0, 0, 0, 0, 0];
  for (const i of GRIDS[board.size].corners[corner]!.tiles) if (board.tiles[i]!.land !== "barren") ++goods[GOODS.indexOf(board.tiles[i]!.land as (typeof GOODS)[number])]!;
  return goods;
};
const topOf = <T>(items: readonly T[], count: number, score: (item: T) => number): T[] =>
  items.map((item) => ({ item, value: score(item) })).sort((a, b) => b.value - a.value).slice(0, count).map(({ item }) => item);

/** How good it is to have these two villages, with the best road next to the second one. */
function bestPair(mind: Mind, board: Board, second: number): { score: number; road: number } {
  const { me, habits, view } = mind;
  const after = withPiece(board, me, "village", second);
  const goods = firstGoods(board, second);
  const top = best(GRIDS[board.size].corners[second]!.edges.filter((edge) => board.roads[edge] === undefined), (edge) => worth(lookAt(withPiece(after, me, "road", edge), mind, habits), goods, habits, view.order.length))!;
  return { score: top.score, road: top.item };
}

/** Chooses a first village by what the two could do together, after the others have taken the places they like. */
function* plant(mind: Mind): Generator<void, Action, void> {
  const { view, me, noise } = mind;
  const spots = foundingSpots(view);
  const income = incomeOf(view, me);
  const rates = ratesOf(view, me);
  if (countVillages(view, me) > 0) {
    const options: { at: number; score: number }[] = [];
    for (const at of topOf(spots, 12, (corner) => settleAt(view, income, rates, corner))) {
      options.push({ at, score: bestPair(mind, view, at).score + noise() });
      yield;
    }
    return { type: "build", what: "village", at: best(options, ({ score }) => score)!.item.at };
  }
  const next = view.founding.indexOf(me, 1);
  const between = view.founding.slice(1, next).filter((id) => id !== me);
  const options: { at: number; score: number }[] = [];
  for (const at of topOf(spots, 10, (corner) => settleAt(view, income, rates, corner))) {
    let board = withPiece(view, me, "village", at);
    for (const id of between) {
      const [theirs, their] = [incomeOf(board, id), ratesOf(board, id)];
      const taken = best(foundingSpots(board), (corner) => settleAt(board, theirs, their, corner));
      if (taken) board = withPiece(board, id, "village", taken.item);
    }
    const [mine, rate] = [incomeOf(board, me), ratesOf(board, me)];
    const seconds = topOf(foundingSpots(board), 4, (corner) => settleAt(board, mine, rate, corner)).map((corner) => bestPair(mind, board, corner).score).sort((a, b) => b - a);
    // The best place may be gone by then, after all.
    options.push({ at, score: 0.7 * seconds[0]! + 0.3 * (seconds[1] ?? seconds[0]!) + noise() });
    yield;
  }
  return { type: "build", what: "village", at: best(options, ({ score }) => score)!.item.at };
}

function* found(mind: Mind): Generator<void, Action, void> {
  if (mind.habits.plans && mind.view.phase.name === "found") {
    const { village } = mind.view.phase;
    if (village === null) return yield* plant(mind);
    if (countVillages(mind.view, mind.me) > 1)
      return { type: "build", what: "road", done: true, at: best(spotsFor(mind.view, mind.me, "road"), (edge) => worth(lookAt(withPiece(mind.view, mind.me, "road", edge), mind, mind.habits), mind.goods, mind.habits, mind.view.order.length))!.item };
  }
  const { view, me, habits, noise } = mind;
  const { corners, edges } = GRIDS[view.size];
  const income = incomeOf(view, me);
  const rates = ratesOf(view, me);
  const value = (corner: number) => speedOf(plus(income, harvestAt(view, corner)), ratesWith(view, rates, corner)) * 3 + noise();
  if (view.phase.name === "found" && view.phase.village !== null) {
    const from = view.phase.village;
    /** The best place for a village this road could lead to. */
    const leads = (edge: number) => {
      const end = edges[edge]!.ends.find((other) => other !== from)!;
      const further = corners[end]!.next.filter((corner) => corner !== from);
      return Math.max(0, ...further.filter((corner) => isFree(view, corner)).map(value), ...further.flatMap((corner) => corners[corner]!.next.filter((next) => isFree(view, next)).map((next) => value(next) * 0.6)));
    };
    return { type: "build", what: "road", done: true, at: best(spotsFor(view, me, "road"), leads)!.item };
  }
  const starting = countVillages(view, me) > 0;
  const top = best(foundingSpots(view), (corner) => {
    // The second village also brings its first goods.
    const goods = starting ? corners[corner]!.tiles.filter((i) => view.tiles[i]!.land !== "barren").length * 0.05 : 0;
    const room = habits.watches ? Math.max(0, ...corners[corner]!.next.flatMap((next) => corners[next]!.next).filter((far) => far !== corner && isFree(view, far)).map((far) => harvestAt(view, far).reduce((sum, n) => sum + n, 0))) * habits.room : 0;
    return value(corner) + goods + room;
  })!;
  return { type: "build", what: "village", at: top.item };
}
const countVillages = (board: Board, me: PlayerId) => Object.values(board.buildings).filter(({ owner }) => owner === me).length;

function discard({ goods, judge, noise }: Mind, count: number): Action {
  let left = goods;
  for (let i = 0; i < count; ++i) {
    left = best(indexes.filter((k) => left[k]! > 0).map((k) => left.map((n, j) => (j === k ? n - 1 : n))), (after) => judge(after) + noise())!.item;
  }
  return { type: "discard", goods: bagFrom(plus(goods, left, -1)) };
}
const bagFrom = (goods: number[]): Bag => Object.fromEntries(GOODS.map((good, i) => [good, goods[i]])) as Bag;

/** What blocking a tile does, and who to rob there. */
function bestTheft(mind: Mind): { tile: number; victim: PlayerId | null; score: number } {
  const { view, me, noise } = mind;
  const { corners } = GRIDS[view.size];
  const options = view.tiles.flatMap(({ land, number }, tile) => {
    if (tile === view.bandit) return [];
    let harm = 0;
    if (land !== "barren") {
      for (const [at, { owner, town }] of Object.entries(view.buildings)) {
        if (corners[Number(at)]!.tiles.includes(tile)) harm += (town ? 2 : 1) * chances(number) * (owner === me ? -1.4 : threat(mind, owner));
      }
    }
    const victims = neighboursOf(view, tile).filter((id) => id !== me && view.seats[id]!.count > 0);
    const victim = best(victims, (id) => {
      const guess = goodsOf(mind, id);
      const gain = indexes.reduce((sum, i) => sum + (guess[i]! / view.seats[id]!.count) * (mind.judge(plus(mind.goods, GOODS.map((_, j) => Number(i === j)))) - mind.judge(mind.goods)), 0);
      return gain + threat(mind, id) * 0.15;
    });
    return [{ tile, victim: victim?.item ?? null, score: harm * mind.habits.harm + (victim?.score ?? 0) + noise() }];
  });
  return best(options, ({ score }) => score)!.item;
}

/** What a deal is worth to this player, who gives `give`. */
function gain(mind: Mind, give: number[], want: number[], other: PlayerId): number {
  const { view, habits, goal } = mind;
  if (habits.watches && view.seats[other]!.points >= goal - 2) return -Infinity;
  const ahead = Math.max(0, view.seats[other]!.points - view.seats[mind.me]!.points + 1);
  return mind.judge(plus(plus(mind.goods, give, -1), want)) - mind.judge(mind.goods) - habits.envy * ahead + habits.loyal * (view.favours[mind.me]?.[other] ?? 0);
}

const one = (i: number, count = 1) => GOODS.map((_, j) => (i === j ? count : 0));
const sameDeal = (a: Deal, b: Deal) => GOODS.every((good) => a.give[good] === b.give[good] && a.want[good] === b.want[good]);

const pairsOf = indexes.flatMap((a) => indexes.filter((b) => b > a).map((b) => plus(one(a), one(b))));
/** What somebody might give or ask for at once. */
const BUNDLES = [...indexes.map((i) => one(i)), ...indexes.map((i) => one(i, 2)), ...pairsOf];
const overlaps = (a: number[], b: number[]) => a.some((n, i) => n > 0 && b[i]! > 0);

/** How likely somebody is to take a deal, and what it would bring them, by what is known about them. */
function reader(mind: Mind, other: PlayerId): (gets: number[], gives: number[]) => { chance: number; gain: number } {
  const { view, goal, habits } = mind;
  const outlook = lookAt(view, { view, me: other, goal }, habits);
  const goods = goodsOf(mind, other);
  const now = worth(outlook, goods, habits, view.order.length);
  const asked = habits.remembers && view.asked[other] ? listed(view.asked[other].want) : NOTHING;
  return (gets, gives) => {
    const able = gives.reduce((chance, n, i) => (n === 0 ? chance : chance * Math.max(0, Math.min(1, goods[i]! - n + 1))), 1);
    if (able < 0.1) return { chance: 0, gain: 0 };
    const gain = worth(outlook, plus(plus(goods, gives, -1).map((n) => Math.max(0, n)), gets), habits, view.order.length) - now + habits.listens * gets.reduce((sum, n, i) => sum + Math.min(n, asked[i]!), 0);
    return { chance: able / (1 + Math.exp((0.1 - gain) / 0.07)), gain };
  };
}

/** The offer that brings the most, by what the others would probably say to it. */
function bestDeal(mind: Mind, others: PlayerId[], allowed: (give: number[], want: number[]) => boolean = () => true): { give: number[]; want: number[]; score: number } | null {
  const { goods, habits } = mind;
  const now = mind.judge(goods);
  const able = BUNDLES.filter((give) => give.every((n, i) => n <= goods[i]!));
  const good = able.flatMap((give) =>
    BUNDLES.flatMap((want) => {
      if (overlaps(give, want) || !allowed(give, want)) return [];
      const better = mind.judge(plus(plus(goods, give, -1), want)) - now;
      return better < habits.matters ? [] : [{ give, want, better }];
    }),
  );
  if (good.length === 0) return null;
  const readers = others.map((id) => reader(mind, id));
  const top = best(topOf(good, 60, ({ better }) => better), ({ give, want, better }) => {
    let nobody = 1;
    let most = 0;
    for (const read of readers) {
      const { chance, gain } = read(give, want);
      nobody *= 1 - chance;
      most = Math.max(most, gain * chance);
    }
    return better * (1 - nobody) - habits.spite * most;
  });
  return top && top.score > habits.matters * 0.4 ? { ...top.item, score: top.score } : null;
}

/** An offer that helps, and that somebody might say yes to. */
function bestOffer(mind: Mind): Deal | null {
  const { view, me, goods, habits } = mind;
  if (view.offered.length >= habits.offers) return null;
  const others = view.order.filter((id) => id !== me && view.seats[id]!.count > 0 && !(habits.watches && view.seats[id]!.points >= mind.goal - 2));
  if (others.length === 0) return null;
  if (habits.deals) {
    const top = bestDeal(mind, others, (give, want) => !view.offered.some((old) => sameDeal(old, { give: bagFrom(give), want: bagFrom(want) })));
    return top && { give: bagFrom(top.give), want: bagFrom(top.want) };
  }
  const now = mind.judge(goods);
  const deals = indexes.flatMap((g) =>
    indexes.flatMap((w) => {
      if (g === w) return [];
      const has = 1 - others.reduce((none, id) => none * (1 - Math.min(0.95, goodsOf(mind, id)[w]!)), 1);
      // Nobody has it, by all that was seen.
      if (habits.remembers && has < 0.15) return [];
      return [1, 2].flatMap((count) => {
        if (goods[g]! < count) return [];
        const better = mind.judge(plus(plus(goods, one(g, count), -1), one(w))) - now;
        const deal: Deal = { give: bagFrom(one(g, count)), want: bagFrom(one(w)) };
        if (better < habits.matters || view.offered.some((old) => sameDeal(old, deal))) return [];
        return [{ deal, score: better * has + mind.noise() * 0.3 }];
      });
    }),
  );
  return best(deals, ({ score }) => score)?.item.deal ?? null;
}

/** Another deal for somebody, with something that they want in it, or else some of what they give. */
function counter(mind: Mind, other: PlayerId, wanted: number[], theirs: number[]): Deal | null {
  const { habits, goods } = mind;
  if (gain(mind, NOTHING, NOTHING, other) === -Infinity) return null;
  const asks = wanted.some((n) => n > 0);
  if (habits.deals) {
    // They asked for something, so that has to be part of it, or they would not listen.
    const top = bestDeal(mind, [other], (give, want) => (asks ? overlaps(give, wanted) : overlaps(want, theirs)));
    return top && { give: bagFrom(top.give), want: bagFrom(top.want) };
  }
  // They want this, so perhaps they give more or something else for it.
  const has = goodsOf(mind, other);
  const counters = indexes.flatMap((w) =>
    goods[w]! > 0 && (!asks || wanted[w]! > 0)
      ? indexes.flatMap((g) =>
          g === w || (!asks && theirs[g] === 0) ? [] : [1, 2].flatMap((count) => (has[g]! < count * 0.7 || (asks && count === 1 && theirs[g]! > 0) ? [] : [{ give: one(w), want: one(g, count) }])),
        )
      : [],
  );
  // Something they can hardly say no to, rather than the most.
  const top = best(counters, ({ give, want }) => gain(mind, give, want, other) * (want.some((n) => n > 1) ? 0.6 : 1));
  return top && top.score > habits.margin * 2 ? { give: bagFrom(top.item.give), want: bagFrom(top.item.want) } : null;
}
const wouldTake = (mind: Mind, deal: Deal, other: PlayerId): boolean =>
  covers(bagFrom(mind.goods), deal.give) && gain(mind, listed(deal.give), listed(deal.want), other) + mind.noise() * 0.5 - mind.habits.sloppy * 0.25 > mind.habits.margin;

/** Answers somebody else's trade. */
function answer(mind: Mind): Action | null {
  const { view, me, habits } = mind;
  const { offer, actor } = view;
  if (!offer || !view.waiting.includes(me)) return null;
  if (countGoods(offer.want) === 0) return { type: "answer", offer: offer.id, yes: true };
  if (wouldTake(mind, { give: offer.want, want: offer.give }, actor)) return { type: "answer", offer: offer.id, yes: true };
  const other = habits.haggles ? counter(mind, actor, listed(offer.want), listed(offer.give)) : null;
  return other ? { type: "propose", ...other } : { type: "answer", offer: offer.id, yes: false };
}

const canTrade = ({ phase, actor, turn }: View) => phase.name === "build" && actor === turn;
/** Ideas of people that this bot has not said anything about. */
const unanswered = (view: View, me: PlayerId, isPerson: (id: PlayerId) => boolean) =>
  Object.entries(view.ideas).filter(([maker, idea]) => maker !== me && isPerson(maker) && isFor(idea, me) && !idea.replies[me]);
/** Whether this is a good time to tell everyone what it needs: before its own turn and those of people, once in a round. */
const mayHint = (view: View, me: PlayerId, habits: Habits, people: PlayerId[] | undefined) =>
  habits.talks && view.phase.name === "roll" && people?.length !== 0 && !view.ideas[me] && !view.asked[me] && view.busy.length === 0 && view.seats[me]!.count > 1 && (view.actor === me || !people || people.includes(view.actor));
/** Whether it could propose a trade to somebody who asked for something. */
const mayPropose = (view: View, me: PlayerId, habits: Habits) =>
  habits.talks && canTrade(view) && view.actor !== me && !view.offer && !view.busy.includes(me) && !view.proposed.includes(me) && !view.replies[me] && !!view.asked[view.actor] && !view.ideas[view.actor];

/** Talks about trades, which anyone can do at any time. */
function chat(mind: Mind): Action | null {
  const { view, me, habits, goods, judge } = mind;
  const [asked] = unanswered(view, me, mind.isPerson);
  if (asked) {
    const [to, { id: idea, give, want }] = asked;
    const reply = (say: Extract<Action, { type: "reply" }>["say"]): Action => ({ type: "reply", to, idea, say });
    const both = countGoods(give) > 0 && countGoods(want) > 0;
    if (both && wouldTake(mind, { give: want, want: give }, to)) return reply("yes");
    const other = counter(mind, to, listed(want), listed(give));
    if (other) return reply(other);
    const helps = GOODS.some((good, i) => want[good] > 0 && goods[i]! > 0) && gain(mind, NOTHING, NOTHING, to) !== -Infinity;
    return reply(!both && helps ? "ask" : "no");
  }

  const mine = view.ideas[me];
  for (const [other, reply] of Object.entries(mine?.replies ?? {})) {
    const partner = view.actor === me || view.actor === other;
    if (!mine || !canTrade(view) || !partner || (view.actor !== me && view.proposed.includes(me)) || view.offer) continue;
    const said: Deal | null =
      reply.kind === "deal" ? { give: reply.want, want: reply.give }
      : reply.kind === "yes" ? mine
      : reply.kind === "ask" ? bestDealWith(mind, other, listed(mine.want))
      : null;
    if (!said || view.offered.some((old) => sameDeal(old, said)) || !wouldTake(mind, said, other)) continue;
    const { give, want } = said;
    return view.actor === me ? { type: "offer", to: [other], give, want } : { type: "propose", give, want };
  }

  if (mayPropose(view, me, habits)) {
    const wanted = listed(view.asked[view.actor]!.want);
    const deal = wanted.some((n, i) => n > 0 && goods[i]! > 0) ? counter(mind, view.actor, wanted, NOTHING) : null;
    if (deal) return { type: "propose", ...deal };
  }
  if (mayHint(view, me, habits, mind.people)) {
    const others = view.order.filter((id) => id !== me);
    const now = judge(goods);
    const top = best(BUNDLES, (want) => {
      const there = others.some((id) => goodsOf(mind, id).every((n, i) => n >= want[i]! * 0.7));
      return there ? (judge(plus(goods, want)) - now) / (want.reduce((sum, n) => sum + n, 0) + 1) : 0;
    });
    if (top && top.score > HINT_WORTH) return { type: "idea", to: null, give: emptyBag(), want: bagFrom(top.item) };
  }
  return null;
}
const HINT_WORTH = 0.1;
/** What it would give somebody for some of these. */
function bestDealWith(mind: Mind, other: PlayerId, wanted: number[]): Deal | null {
  const top = bestDeal(mind, [other], (_, want) => overlaps(want, wanted));
  return top && { give: bagFrom(top.give), want: bagFrom(top.want) };
}

/** Closes the best deal on the table, or waits for the others to answer. */
function settle(mind: Mind): Action | "wait" | null {
  const { view, habits, goods } = mind;
  const deals = Object.entries(view.replies).flatMap(([other, reply]) => {
    if (reply.kind !== "deal" && (reply.kind !== "yes" || !view.offer)) return [];
    const deal: Deal = reply.kind === "deal" ? { give: reply.want, want: reply.give } : view.offer!;
    if (!covers(bagFrom(goods), deal.give)) return [];
    return [{ other, id: reply.id, score: gain(mind, listed(deal.give), listed(deal.want), other) }];
  });
  if (view.waiting.length > 0) return "wait";
  const top = best(deals, ({ score }) => score);
  if (top && top.score > habits.margin) return { type: "trade", with: top.item.other, reply: top.item.id };
  if (view.offer) return { type: "withdraw" };
  for (const [other, reply] of Object.entries(view.replies)) {
    if (reply.kind !== "deal") continue;
    const deal = view.offered.length < habits.offers + MORE_OFFERS ? counter(mind, other, listed(reply.want), listed(reply.give)) : null;
    return deal && !view.offered.some((old) => sameDeal(old, deal)) ? { type: "offer", to: [other], ...deal } : { type: "refuse", with: other };
  }
  return null;
}
/** How much longer than usual it goes on with somebody who proposes something. */
const MORE_OFFERS = 2;

const mayPlay = (mind: Mind, card: string) => !mind.view.played && !!mind.view.seats[mind.me]!.cards?.some((c) => c.card === card && !c.fresh);

/** Plays a guard as soon as it helps. */
function guard(mind: Mind): Action | null {
  const { view, me, habits } = mind;
  if (!mayPlay(mind, "guard")) return null;
  const blocked = Object.entries(view.buildings).some(([at, { owner }]) => owner === me && GRIDS[view.size].corners[Number(at)]!.tiles.includes(view.bandit)) && view.tiles[view.bandit]!.land !== "barren";
  const mine = view.seats[me]!.guards + 1;
  const takes = view.biggestGuard !== me && mine >= BIGGEST_GUARD && view.order.every((id) => id === me || view.seats[id]!.guards < mine);
  return blocked || takes || !habits.watches || view.phase.name === "build" ? { type: "play", card: "guard" } : null;
}

/** The roads that lead somewhere, and the best of them. */
const bestRoad = (mind: Mind): { item: number; score: number } | null => {
  const spots = new Set(mind.outlook.plans.flatMap(({ first }) => (first?.what === "road" ? [first.at] : [])));
  const all = spots.size > 0 ? [...spots] : roadSpots(mind.view, mind.me).slice(0, 6);
  return best(all, (at) => afterPiece(mind, "road", at, mind.goods) + mind.noise());
};

function* takeTurn(mind: Mind): Generator<void, Action | null, void> {
  const { view, me, goods, habits, outlook, judge, noise } = mind;
  const mayTrade = view.actor === view.turn;
  // Somebody is working on a deal.
  if (view.busy.some((id) => id !== me)) return null;
  const now = judge(goods);

  const played = guard(mind);
  if (played) return played;
  if (mayPlay(mind, "crew") && piecesLeft(view, me).road >= 2 && outlook.plans.some(({ first }) => first?.what === "road")) return { type: "play", card: "crew" };
  if (mayPlay(mind, "collector")) {
    const option = best(indexes, (i) => {
      const count = view.order.reduce((sum, id) => sum + (id === me ? 0 : goodsOf(mind, id)[i]!), 0);
      return judge(plus(goods, one(i, Math.floor(count)))) - now + count * 0.05;
    })!;
    if (option.score > 0.45) return { type: "play", card: "collector", good: GOODS[option.item]! };
  }
  if (mayPlay(mind, "harvest")) {
    const pairs = indexes.flatMap((a) => indexes.flatMap((b) => (b < a ? [] : [[a, b] as const])));
    const able = pairs.filter(([a, b]) => covers(view.supply, bagFrom(plus(one(a), one(b)))));
    const top = best(able, ([a, b]) => judge(plus(plus(goods, one(a)), one(b))));
    if (top && top.score - now > 0.35) return { type: "play", card: "harvest", take: top.item.map((i) => GOODS[i]!) };
  }

  const deal = mayTrade ? settle(mind) : null;
  if (deal === "wait") return null;
  if (deal) return deal;

  // Build whatever makes the future look best, if that is better than waiting.
  const options = new Map<string, { action: Action; score: number }>();
  for (const { first } of outlook.plans) {
    const what = first?.what ?? "card";
    const key = `${what} ${first?.at}`;
    if (options.has(key) || !covers(bagFrom(goods), COSTS[what])) continue;
    const left = plus(goods, PRICE[what], -1);
    const score = first ? afterPiece(mind, first.what, first.at, left) : worth(lookAt(view, mind, habits, { points: 0, cards: 1, guards: 0 }), left, habits, view.order.length);
    options.set(key, { action: first ? { type: "build", ...first } : { type: "buy" }, score: score + noise() });
    yield;
  }
  const top = best([...options.values()], ({ score }) => score);
  if (top && top.score + habits.eager > now) return top.item.action;

  const offer = mayTrade ? bestOffer(mind) : null;
  // So that people see it coming.
  if (offer && mind.people?.length && !view.busy.includes(me)) return { type: "prepare", busy: true };
  if (offer) return { type: "offer", to: null, ...offer };

  // Swap with the supply if that completes something, or before too many goods get lost.
  const swaps = indexes.flatMap((g) => indexes.flatMap((t) => (g !== t && goods[g]! >= outlook.rates[g]! && view.supply[GOODS[t]!] > 0 ? [{ g, t }] : [])));
  const ready = outlook.plans.filter(({ cost }) => wait(cost, goods, outlook.income, outlook.rates) === 0);
  const plan = best(ready, ({ value }) => value)?.item;
  const swapped = ({ g, t }: { g: number; t: number }) => plus(plus(goods, one(g, outlook.rates[g]!), -1), one(t));
  const swap = best(swaps, (each) => {
    const after = swapped(each);
    // Towards the plan, without giving away anything it needs.
    const helps = plan && goods[each.t]! < plan.cost[each.t]! && after[each.g]! >= plan.cost[each.g]! ? 1 : 0;
    return judge(after) + helps;
  });
  if (swap && swap.score > now + 0.02) return { type: "market", give: GOODS[swap.item.g]!, take: GOODS[swap.item.t]! };
  return { type: "end" };
}

export const makeBot = (id: string, name: string, habits: Habits): BotLevel<View, Action, Config> => ({
  id,
  name,
  *choose(seat) {
    const { view, me, people } = seat;
    const { phase } = view;
    const isMoving = movers(view).includes(me);
    const talks =
      !["start", "found", "over"].includes(phase.name) &&
      (unanswered(view, me, (id) => !people || people.includes(id)).length > 0 || Object.keys(view.ideas[me]?.replies ?? {}).length > 0 || mayHint(view, me, habits, people) || mayPropose(view, me, habits));
    if (!isMoving && !talks && !view.waiting.includes(me)) return null;
    const mind = think(seat, habits);
    yield;
    const said = talks && !(isMoving && phase.name === "build" && view.offer) ? chat(mind) : null;
    if (said) return said;
    if (!isMoving) return view.waiting.includes(me) ? answer(mind) : null;
    switch (phase.name) {
      case "start":
        return { type: "roll" };
      case "found":
        // Somebody else left this seat in the middle of it.
        if (phase.road !== undefined) return { type: "end" };
        return yield* found(mind);
      case "discard":
        return phase.owes[me] ? discard(mind, phase.owes[me]) : null;
      case "over":
        return null;
    }
    switch (phase.name) {
      case "roll":
        return guard(mind) ?? { type: "roll" };
      case "bandit": {
        const { tile, victim } = bestTheft(mind);
        return { type: "bandit", tile, victim };
      }
      case "roads": {
        const road = bestRoad(mind);
        return road ? { type: "build", what: "road", at: road.item } : { type: "end" };
      }
      case "build":
        return yield* takeTurn(mind);
    }
  },
});

const TASTE: Taste = { speed: 3, patience: 24, card: 0.5, guard: 0.35, road: 0.04, others: 0.35, hand: 0.03, risk: 0.06, eager: 0.3, margin: 0.06, envy: 0.02, room: 0.4, harm: 0.04, matters: 0.18, spite: 0, loyal: 0.015, listens: 0.06 };

/** Found by letting bots with slightly different tastes play each other, thousands of times. */
const TUNED: Taste = { ...TASTE, speed: 2.33, patience: 15.9, card: 0.85, guard: 0.356, road: 0.0482, others: 0.31, room: 0.165, harm: 0.0326 };
export const LEVELS = {
  easy: { ...TASTE, sloppy: 1.2, reach: 2, offers: 1, haggles: false, remembers: false, watches: false, plans: false, deals: false, talks: false },
  medium: { ...TASTE, sloppy: 0.35, reach: 2, offers: 1, haggles: false, remembers: false, watches: true, plans: false, deals: false, talks: false },
  hard: { ...TUNED, spite: 0.3, matters: 0.12, sloppy: 0, reach: 3, offers: 3, haggles: true, remembers: true, watches: true, plans: true, deals: true, talks: true },
} satisfies Record<string, Habits>;

export const hexholmWithBots = withBots(hexholm, [makeBot("easy", "Easy", LEVELS.easy), makeBot("medium", "Medium", LEVELS.medium), makeBot("hard", "Hard", LEVELS.hard)]);
