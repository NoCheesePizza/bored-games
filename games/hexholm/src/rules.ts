import { canUndo, defineGame, dropUndos, keepUndo, RuleError, undo, type GameContext, type PlayerId, type Random, type Undoable } from "@bored/engine";
import { z } from "zod";
import { BOXES, chances, CROWD, GOALS, GOODS, GRIDS, makeIsland, type Good, type Port, type Size, type Tile } from "./map.js";

export type Bag = Record<Good, number>;
export type Building = { owner: PlayerId; town: boolean };
export type Piece = "road" | "village" | "town";
export const CARDS = ["guard", "crew", "harvest", "collector", "landmark"] as const;
export type Card = (typeof CARDS)[number];

const bag = (some: Partial<Bag> = {}): Bag => ({ timber: 0, clay: 0, wool: 0, grain: 0, stone: 0, ...some });
export const emptyBag = (): Bag => bag();
export const COSTS: Record<Piece | "card", Bag> = {
  road: bag({ timber: 1, clay: 1 }),
  village: bag({ timber: 1, clay: 1, wool: 1, grain: 1 }),
  town: bag({ grain: 2, stone: 3 }),
  card: bag({ wool: 1, grain: 1, stone: 1 }),
};
export const PIECES: Record<Piece, number> = { road: 15, village: 5, town: 4 };
/** More cards than this, and half of them are lost when a 7 is thrown. */
export const HAND_LIMIT = 7;
export const LONGEST_ROAD = 5;
export const BIGGEST_GUARD = 3;
const AWARD_POINTS = 2;
/** Bots wait for somebody who is working on a deal. This is only for people who walked away from it. */
const TALK_MS = 300_000;

export const countGoods = (goods: Bag): number => GOODS.reduce((sum, good) => sum + goods[good], 0);
export const covers = (goods: Bag, cost: Bag): boolean => GOODS.every((good) => goods[good] >= cost[good]);
const move = (from: Bag, to: Bag, goods: Bag) => {
  for (const good of GOODS) {
    from[good] -= goods[good];
    to[good] += goods[good];
  }
};

/** What somebody gives, and what they want for it. */
export interface Deal {
  give: Bag;
  want: Bag;
}
/**
 * What another player says to whoever has the turn: yes or no to their trade, or a trade of their own, until that is
 * refused. People only ask what they would get for something to an idea.
 */
export type Reply = { id: number; kind: "yes" | "no" | "ask" | "refused" } | ({ id: number; kind: "deal" } & Deal);

/** What players call an offer: only talk, to hear what the others say. Anyone can have one, at any time. */
export interface Idea extends Deal {
  id: number;
  /** Who it is for, or null for everyone. */
  to: PlayerId[] | null;
  /** The moment it was made. */
  at: number;
  replies: Record<PlayerId, Reply>;
}
/** Everything around trading that lasts longer than a turn. */
interface Talk {
  ideas: Record<PlayerId, Idea>;
  /** What everyone last asked for, until they spend their goods or it is long ago. */
  asked: Record<PlayerId, Deal & { at: number }>;
  /** How good the trades of others were to each player: `favours[to][from]`. */
  favours: Record<PlayerId, Record<PlayerId, number>>;
  /** Who is working on a deal now. */
  busy: PlayerId[];
  /** Who proposed a trade in this turn already. */
  proposed: PlayerId[];
}

export type Phase =
  /** Everyone throws the dice to see who starts. `rolling` are those who can still become first, and `throws` is what they threw. */
  | { name: "start"; rolling: PlayerId[]; throws: Record<PlayerId, [number, number]> }
  /** Placing the first two villages, each with a road. Both are where they were just placed, until the player is done. */
  | { name: "found"; village: number | null; road?: number }
  | { name: "roll" }
  | { name: "discard"; owes: Record<PlayerId, number> }
  | { name: "bandit"; back: "roll" | "build" }
  /** Free roads from a card. */
  | { name: "roads"; left: number; back: "roll" | "build" }
  | { name: "build" }
  | { name: "over" };

/** Something that happened, for everyone to see. */
export type News = { id: number; player: PlayerId } & (
  | { kind: "first"; dice: [number, number] }
  /** Several threw the same, and have to throw again. */
  | { kind: "tie"; players: PlayerId[] }
  | { kind: "starts"; dice: [number, number] }
  | { kind: "roll"; dice: [number, number]; gains: Record<PlayerId, Bag>; short: Good[] }
  /** `good` is null for those who may not know what was stolen. */
  | { kind: "bandit"; tile: number; victim: PlayerId | null; good: Good | null }
  | { kind: "build"; what: Piece; at: number }
  | { kind: "buy" }
  | { kind: "undo" }
  | { kind: "card"; card: Card; goods?: Bag }
  | { kind: "trade"; with: PlayerId; give: Bag; want: Bag }
  | { kind: "market"; give: Good; count: number; take: Good }
  | { kind: "discard"; goods: Bag }
  | { kind: "award"; award: "road" | "guard" }
);
type Untold<T> = T extends unknown ? Omit<T, "id"> : never;
const NEWS_KEPT = 24;

interface Seat {
  goods: Bag;
  /** Not played yet, with the moment each was bought. */
  cards: { card: Card; bought: number }[];
  guards: number;
}

export interface Board {
  size: Size;
  tiles: Tile[];
  ports: Port[];
  /** By corner. */
  buildings: Record<number, Building>;
  /** By edge. */
  roads: Record<number, PlayerId>;
  /** The tile it is on. */
  bandit: number;
}

interface State extends Board, Undoable {
  /** Clockwise. */
  order: PlayerId[];
  goal: number;
  /** Who still has to place a village, soonest first. */
  founding: PlayerId[];
  phase: Phase;
  /** Who threw or will throw the dice. */
  turn: PlayerId;
  /** Who is moving: the same, or their partner in a game with many players. */
  actor: PlayerId;
  /** Goes up whenever somebody else starts to move. */
  moment: number;
  /** Whether the actor has played a card. */
  played: boolean;
  dice: [number, number] | null;
  rolls: number;
  /** Throws to see who starts. Missing in older saves. */
  openings?: number;
  supply: Bag;
  deck: Card[];
  seats: Record<PlayerId, Seat>;
  longestRoad: PlayerId | null;
  biggestGuard: PlayerId | null;
  /** A real trade, which others can say yes to. Without `to`, it is for everyone. */
  offer: (Deal & { id: number; to?: PlayerId[] | null }) | null;
  replies: Record<PlayerId, Reply>;
  /** What was offered in this turn already. */
  offered: Deal[];
  /** Missing in older saves. */
  talk?: Talk;
  nextId: number;
  news: News[];
  /** How many of each good everyone probably has, by what all could see. */
  guesses: Record<PlayerId, Bag>;
  /** The host skipped this turn: it ends as soon as the dice have been dealt with. */
  hurried: boolean;
  winner: PlayerId | null;
}

// ---- Places on the board

const gridOf = (board: Board) => GRIDS[board.size];

/** No other building may be next to a village. */
export const isFree = (board: Board, corner: number): boolean =>
  !board.buildings[corner] && gridOf(board).corners[corner]!.next.every((next) => !board.buildings[next]);

/** Whether a road of this player goes on from here. Nobody builds past someone else's village. */
const reaches = (board: Board, player: PlayerId, corner: number): boolean => {
  const building = board.buildings[corner];
  if (building) return building.owner === player;
  return gridOf(board).corners[corner]!.edges.some((edge) => board.roads[edge] === player);
};

export function roadSpots(board: Board, player: PlayerId): number[] {
  return gridOf(board).edges.flatMap(({ ends }, i) => (board.roads[i] === undefined && ends.some((end) => reaches(board, player, end)) ? [i] : []));
}
export function villageSpots(board: Board, player: PlayerId): number[] {
  return gridOf(board).corners.flatMap(({ edges }, i) => (edges.some((edge) => board.roads[edge] === player) && isFree(board, i) ? [i] : []));
}
export const townSpots = (board: Board, player: PlayerId): number[] =>
  Object.entries(board.buildings).flatMap(([at, { owner, town }]) => (owner === player && !town ? [Number(at)] : []));
/** Where the first villages can go. */
export const foundingSpots = (board: Board): number[] => gridOf(board).corners.flatMap((_, i) => (isFree(board, i) ? [i] : []));

/** Where this player can put a piece now, whatever it costs. */
export function spotsFor(view: Board & { phase: Phase }, player: PlayerId, piece: Piece): number[] {
  const { phase } = view;
  if (phase.name !== "found") return piece === "road" ? roadSpots(view, player) : piece === "village" ? villageSpots(view, player) : townSpots(view, player);
  if (phase.road !== undefined) return [];
  if (phase.village === null) return piece === "village" ? foundingSpots(view) : [];
  return piece === "road" ? gridOf(view).corners[phase.village]!.edges.filter((edge) => view.roads[edge] === undefined) : [];
}

/** The most roads in a row, without using one twice. Other players' villages break it. */
export function roadLength(board: Board, player: PlayerId): number {
  const { edges, corners } = gridOf(board);
  const mine = new Set(Object.keys(board.roads).map(Number).filter((edge) => board.roads[edge] === player));
  const used = new Set<number>();
  const blocked = (corner: number) => (board.buildings[corner]?.owner ?? player) !== player;
  const from = (corner: number): number => {
    let best = 0;
    for (const edge of corners[corner]!.edges) {
      if (!mine.has(edge) || used.has(edge)) continue;
      used.add(edge);
      const end = edges[edge]!.ends.find((other) => other !== corner)!;
      best = Math.max(best, 1 + (blocked(end) ? 0 : from(end)));
      used.delete(edge);
    }
    return best;
  };
  return Math.max(0, ...[...new Set([...mine].flatMap((edge) => edges[edge]!.ends))].map(from));
}

/** How many of a good the supply wants for one of another. */
export function rateOf(board: Board, player: PlayerId, good: Good): number {
  let rate = 4;
  for (const { edge, harbour } of board.ports) {
    if (harbour !== "any" && harbour !== good) continue;
    if (gridOf(board).edges[edge]!.ends.some((corner) => board.buildings[corner]?.owner === player)) rate = Math.min(rate, harbour === "any" ? 3 : 2);
  }
  return rate;
}

export const piecesLeft = (board: Board, player: PlayerId): Record<Piece, number> => {
  const mine = Object.values(board.buildings).filter((b) => b.owner === player);
  const towns = mine.filter((b) => b.town).length;
  return {
    road: PIECES.road - Object.values(board.roads).filter((owner) => owner === player).length,
    village: PIECES.village - (mine.length - towns),
    town: PIECES.town - towns,
  };
};

/** Who can be robbed on this tile, if they have any goods. */
export const neighboursOf = (board: Board, tile: number): PlayerId[] => [
  ...new Set(Object.entries(board.buildings).flatMap(([at, { owner }]) => (gridOf(board).corners[Number(at)]!.tiles.includes(tile) ? [owner] : []))),
];

// ---- What happens

type Ctx = Pick<GameContext<Config>, "random" | "setTimer" | "clearTimer">;

const tell = (state: State, news: Untold<News>) => {
  state.news = [...state.news, { ...news, id: state.nextId++ } as News].slice(-NEWS_KEPT);
};

/** Keeps a guess in line with how many cards somebody really has, which everyone can count. */
function recount(state: State, player: PlayerId): void {
  const guess = state.guesses[player]!;
  const count = countGoods(state.seats[player]!.goods);
  for (const good of GOODS) guess[good] = Math.max(0, guess[good]);
  const sum = countGoods(guess);
  for (const good of GOODS) guess[good] = sum > 0 ? Math.round(((guess[good] * count) / sum) * 1000) / 1000 : count / GOODS.length;
}
/** Everyone saw these goods come or go. */
function pay(state: State, player: PlayerId, goods: Bag): void {
  move(state.seats[player]!.goods, state.supply, goods);
  for (const good of GOODS) state.guesses[player]![good] -= goods[good];
  recount(state, player);
}
const negative = (goods: Bag): Bag => bag(Object.fromEntries(GOODS.map((good) => [good, -goods[good]])));
const receive = (state: State, player: PlayerId, goods: Bag) => pay(state, player, negative(goods));

/** What everyone can count. */
export function openPoints(state: Board & { longestRoad: PlayerId | null; biggestGuard: PlayerId | null }, player: PlayerId): number {
  const built = Object.values(state.buildings).reduce((sum, { owner, town }) => sum + (owner === player ? (town ? 2 : 1) : 0), 0);
  return built + (state.longestRoad === player ? AWARD_POINTS : 0) + (state.biggestGuard === player ? AWARD_POINTS : 0);
}
const points = (state: State, player: PlayerId): number =>
  openPoints(state, player) + state.seats[player]!.cards.filter(({ card }) => card === "landmark").length;

/** Hands out the two awards. Whoever has one keeps it until somebody does better. */
function judge(state: State): void {
  const best = (holder: PlayerId | null, least: number, count: (player: PlayerId) => number): PlayerId | null => {
    const counts = state.order.map(count);
    const most = Math.max(...counts);
    if (most < least) return null;
    if (holder !== null && count(holder) === most) return holder;
    const top = state.order.filter((_, i) => counts[i] === most);
    return top.length === 1 ? top[0]! : null;
  };
  const road = best(state.longestRoad, LONGEST_ROAD, (player) => roadLength(state, player));
  const guard = best(state.biggestGuard, BIGGEST_GUARD, (player) => state.seats[player]!.guards);
  if (road && road !== state.longestRoad) tell(state, { kind: "award", player: road, award: "road" });
  if (guard && guard !== state.biggestGuard) tell(state, { kind: "award", player: guard, award: "guard" });
  state.longestRoad = road;
  state.biggestGuard = guard;
}

/** Nobody can win before their own turn. */
function checkWin(state: State): void {
  if (state.phase.name === "start" || state.phase.name === "found" || state.phase.name === "over" || points(state, state.actor) < state.goal) return;
  state.winner = state.actor;
  state.phase = { name: "over" };
}

function closeOffer(state: State): void {
  state.offer = null;
  state.replies = {};
}

/** An offer falls through as soon as somebody no longer has what it takes. */
function dropEmptyDeals(state: State): void {
  const { offer, actor } = state;
  if (offer && !covers(state.seats[actor]!.goods, offer.give)) state.offer = null;
  for (const [player, reply] of Object.entries(state.replies)) {
    const goods = state.seats[player]!.goods;
    const gone = reply.kind === "refused" ? false : reply.kind === "deal" ? !covers(goods, reply.give) : !state.offer || (reply.kind === "yes" && !covers(goods, state.offer.want));
    if (gone) delete state.replies[player];
  }
  dropOldTalk(state);
}

/** Who has not said anything about the offer yet. */
const waitingFor = (state: Pick<State, "offer" | "order" | "actor" | "replies">): PlayerId[] =>
  state.offer ? state.order.filter((id) => id !== state.actor && isFor(state.offer!, id) && !state.replies[id]) : [];
export const isFor = ({ to }: { to?: PlayerId[] | null }, player: PlayerId): boolean => !to || to.includes(player);

// ---- Talking about trades

const noTalk = (): Talk => ({ ideas: {}, asked: {}, favours: {}, busy: [], proposed: [] });
const talkOf = (state: State): Talk => (state.talk ??= noTalk());

/** Bots wait while this player works on a deal. */
function setBusy(state: State, player: PlayerId, busy: boolean, ctx: Ctx): void {
  const talk = talkOf(state);
  talk.busy = talk.busy.filter((id) => id !== player);
  if (busy) talk.busy.push(player);
  if (talk.busy.length > 0) ctx.setTimer("talk", TALK_MS);
  else ctx.clearTimer("talk");
}
const remember = (state: State, player: PlayerId, { give, want }: Deal) => {
  talkOf(state).asked[player] = { give, want, at: state.moment };
};
/** Somebody spent their goods, so what they asked for means little now. */
const forget = (state: State, player: PlayerId) => {
  delete talkOf(state).asked[player];
};
/** Ideas last one round, and only while there is something behind them. */
function dropOldTalk(state: State): void {
  const { ideas, asked } = talkOf(state);
  const isOld = (at: number) => state.moment - at >= state.order.length;
  for (const [player, idea] of Object.entries(ideas)) {
    if (isOld(idea.at) || !covers(state.seats[player]!.goods, idea.give)) {
      delete ideas[player];
      continue;
    }
    for (const [other, reply] of Object.entries(idea.replies)) {
      const goods = state.seats[other]!.goods;
      if ((reply.kind === "deal" && !covers(goods, reply.give)) || (reply.kind === "yes" && !covers(goods, idea.want))) delete idea.replies[other];
    }
  }
  for (const [player, { at }] of Object.entries(asked)) if (isOld(at)) delete asked[player];
}
/** Both remember how well the other treated them. */
function thank(state: State, player: PlayerId, other: PlayerId, { give, want }: Deal): void {
  const { favours } = talkOf(state);
  const better = countGoods(want) - countGoods(give);
  for (const [to, from, got] of [[player, other, better], [other, player, -better]] as const) {
    const all = (favours[to] ??= {});
    all[from] = Math.max(-3, Math.min(5, (all[from] ?? 0) + 1 + got));
  }
}

/** Everything that is only talk. Returns false if this is something else. */
function talked(state: State, player: PlayerId, action: Action, ctx: Ctx): boolean {
  const talk = talkOf(state);
  switch (action.type) {
    case "prepare":
      setBusy(state, player, action.busy, ctx);
      return true;
    case "idea": {
      const { give, want, to } = action;
      checkDeal(state, player, action);
      talk.ideas[player] = { id: state.nextId++, give, want, to: to && state.order.filter((id) => id !== player && to.includes(id)), at: state.moment, replies: {} };
      remember(state, player, action);
      break;
    }
    case "drop":
      delete talk.ideas[player];
      break;
    case "reply": {
      const idea = talk.ideas[action.to];
      if (idea?.id !== action.idea) throw new RuleError("That offer is gone");
      if (player === action.to || !isFor(idea, player)) throw new RuleError("That offer is not for you");
      const { say } = action;
      if (say === "yes" && !covers(state.seats[player]!.goods, idea.want)) throw new RuleError("You do not have that many");
      if (typeof say === "string") idea.replies[player] = { id: state.nextId++, kind: say };
      else {
        checkDeal(state, player, say);
        idea.replies[player] = { id: state.nextId++, kind: "deal", give: say.give, want: say.want };
      }
      break;
    }
    default:
      return false;
  }
  if (talk.busy.length > 0) ctx.setTimer("talk", TALK_MS);
  return true;
}

function startMoving(state: State, player: PlayerId, phase: "roll" | "build", ctx: Ctx): void {
  dropUndos(state);
  setBusy(state, state.actor, false, ctx);
  Object.assign(state, { actor: player, phase: { name: phase }, played: false, offered: [], hurried: false } satisfies Partial<State>);
  ++state.moment;
  closeOffer(state);
  talkOf(state).proposed = [];
  dropOldTalk(state);
  checkWin(state);
}

/** The third player to the left moves too, without throwing dice or trading with others. */
const partnerOf = (state: State): PlayerId | null =>
  state.order.length >= CROWD ? state.order[(state.order.indexOf(state.turn) + 3) % state.order.length]! : null;

function endTurn(state: State, ctx: Ctx): void {
  const partner = partnerOf(state);
  if (partner && state.actor === state.turn) return startMoving(state, partner, "build", ctx);
  nextTurn(state, state.order[(state.order.indexOf(state.turn) + 1) % state.order.length]!, ctx);
}
function nextTurn(state: State, player: PlayerId, ctx: Ctx): void {
  state.turn = player;
  startMoving(state, player, "roll", ctx);
}

/** Goes on with the turn after something that interrupted it. */
function goOn(state: State, back: "roll" | "build", ctx: Ctx): void {
  state.phase = { name: back };
  if (state.hurried) endTurn(state, ctx);
}

/** One throw to see who starts. Whoever throws the most does, and everyone with the same throws again. */
function throwForStart(state: State, player: PlayerId, ctx: Ctx): void {
  const { throws } = state.phase as Extract<Phase, { name: "start" }>;
  const dice: [number, number] = [ctx.random.die(), ctx.random.die()];
  throws[player] = dice;
  state.dice = dice;
  state.openings = (state.openings ?? 0) + 1;
  tell(state, { kind: "first", player, dice });
  findStart(state);
}
function findStart(state: State): void {
  const { rolling, throws } = state.phase as Extract<Phase, { name: "start" }>;
  if (rolling.some((id) => !throws[id])) return;
  const sum = (id: PlayerId) => throws[id]![0] + throws[id]![1];
  const most = Math.max(...rolling.map(sum));
  const top = rolling.filter((id) => sum(id) === most);
  if (top.length > 1) {
    state.phase = { name: "start", rolling: top, throws: {} };
    return tell(state, { kind: "tie", player: top[0]!, players: top });
  }
  const first = top[0]!;
  const at = state.order.indexOf(first);
  state.order = [...state.order.slice(at), ...state.order.slice(0, at)];
  Object.assign(state, { turn: first, actor: first, founding: [...state.order, ...state.order.toReversed()], phase: { name: "found", village: null } } satisfies Partial<State>);
  tell(state, { kind: "starts", player: first, dice: throws[first]! });
}

function roll(state: State, ctx: Ctx): void {
  const dice: [number, number] = [ctx.random.die(), ctx.random.die()];
  state.dice = dice;
  ++state.rolls;
  const sum = dice[0] + dice[1];
  const { corners } = gridOf(state);
  const gains: Record<PlayerId, Bag> = {};
  for (const [at, { owner, town }] of Object.entries(state.buildings)) {
    for (const i of corners[Number(at)]!.tiles) {
      const { land, number } = state.tiles[i]!;
      if (number === sum && i !== state.bandit && land !== "barren") (gains[owner] ??= bag())[land] += town ? 2 : 1;
    }
  }
  const short: Good[] = [];
  for (const good of GOODS) {
    const getting = Object.values(gains).filter((gain) => gain[good] > 0);
    if (getting.reduce((total, gain) => total + gain[good], 0) <= state.supply[good]) continue;
    short.push(good);
    // With only one player waiting for it, they get what is left.
    for (const gain of getting) gain[good] = getting.length === 1 ? state.supply[good] : 0;
  }
  for (const [player, gain] of Object.entries(gains)) {
    if (countGoods(gain) === 0) delete gains[player];
    else receive(state, player, gain);
  }
  tell(state, { kind: "roll", player: state.actor, dice, gains, short });
  if (sum !== 7) return goOn(state, "build", ctx);
  const owes = Object.fromEntries(
    state.order.flatMap((id) => {
      const count = countGoods(state.seats[id]!.goods);
      return count > HAND_LIMIT ? [[id, Math.floor(count / 2)] as const] : [];
    }),
  );
  state.phase = { name: "discard", owes };
  afterDiscards(state, ctx);
}

function afterDiscards(state: State, ctx: Ctx): void {
  if (state.phase.name !== "discard" || Object.keys(state.phase.owes).length > 0) return;
  // Nobody is there to move the bandit, so it stays.
  if (state.hurried) goOn(state, "build", ctx);
  else state.phase = { name: "bandit", back: "build" };
}

function discard(state: State, player: PlayerId, goods: Bag, ctx: Ctx): void {
  const { owes } = state.phase as Extract<Phase, { name: "discard" }>;
  pay(state, player, goods);
  delete owes[player];
  tell(state, { kind: "discard", player, goods });
  afterDiscards(state, ctx);
}

const deckOf = (goods: Bag): Good[] => GOODS.flatMap((good) => Array.from({ length: goods[good] }, () => good));
const bagOf = (goods: readonly Good[]): Bag => {
  const all = bag();
  for (const good of goods) ++all[good];
  return all;
};

function steal(state: State, thief: PlayerId, victim: PlayerId, random: Random): Good {
  const count = countGoods(state.seats[victim]!.goods);
  const good = random.pick(deckOf(state.seats[victim]!.goods));
  move(state.seats[victim]!.goods, state.seats[thief]!.goods, bag({ [good]: 1 }));
  // The others only know that it was one of these.
  for (const each of GOODS) {
    const share = state.guesses[victim]![each] / count;
    state.guesses[victim]![each] -= share;
    state.guesses[thief]![each] += share;
  }
  recount(state, victim);
  recount(state, thief);
  return good;
}

function putDown(state: State, player: PlayerId, what: Piece, at: number): void {
  if (what === "road") state.roads[at] = player;
  else state.buildings[at] = { owner: player, town: what === "town" };
  tell(state, { kind: "build", player, what, at });
}

/** Everything that building can change. */
const CHANGED = ["buildings", "roads", "phase", "supply", "seats", "guesses", "longestRoad", "biggestGuard"] as const;

/** The first pieces, which cost nothing. */
function found(state: State, player: PlayerId, what: Piece, at: number): void {
  const phase = state.phase as Extract<Phase, { name: "found" }>;
  if (what === "town") throw new RuleError("You can build towns later on");
  if (phase.road !== undefined) throw new RuleError("Press Done, or undo your road");
  if (phase.village === null && what === "road") throw new RuleError("Place a village first");
  if (phase.village !== null && what === "village") throw new RuleError("Place a road at your new village first");
  if (!spotsFor(state, player, what).includes(at)) {
    throw new RuleError(what === "road" ? "This road has to start at your new village" : "Villages need at least two roads between them");
  }
  keepUndo(state, CHANGED);
  putDown(state, player, what, at);
  phase[what] = at;
}
/** The player is happy with their new village and road. */
function settle(state: State, player: PlayerId, ctx: Ctx): void {
  const phase = state.phase as Extract<Phase, { name: "found" }>;
  if (phase.road === undefined) throw new RuleError("Place a village and a road first");
  const second = Object.values(state.buildings).filter(({ owner }) => owner === player).length > 1;
  if (second) {
    const lands = gridOf(state).corners[phase.village!]!.tiles.map((i) => state.tiles[i]!.land);
    receive(state, player, bagOf(lands.filter((land) => land !== "barren")));
  }
  dropUndos(state);
  state.founding.shift();
  state.phase = { name: "found", village: null };
  if (state.founding.length === 0) nextTurn(state, state.order[0]!, ctx);
}

function takeBack(state: State, player: PlayerId): void {
  undo(state);
  tell(state, { kind: "undo", player });
}

const WHERE: Record<Piece, string> = {
  road: "A road has to go on from your own roads or villages",
  village: "A village has to be on your own road, with at least two roads to any other",
  town: "Only one of your villages can become a town",
};
const NONE_LEFT: Record<Piece, string> = { road: "You have no roads left", village: "You have no villages left. Turn one into a town first", town: "You have no towns left" };

function build(state: State, player: PlayerId, what: Piece, at: number, free: boolean): void {
  if (piecesLeft(state, player)[what] === 0) throw new RuleError(NONE_LEFT[what]);
  if (!spotsFor(state, player, what).includes(at)) throw new RuleError(WHERE[what]);
  if (!free) {
    if (!covers(state.seats[player]!.goods, COSTS[what])) throw new RuleError("You do not have the goods for that");
    pay(state, player, COSTS[what]);
  }
  putDown(state, player, what, at);
}

const canLayRoad = (state: State) => piecesLeft(state, state.actor).road > 0 && roadSpots(state, state.actor).length > 0;

/** Plays a card from the hand, and does what it says. */
function playCard(state: State, player: PlayerId, action: Extract<Action, { type: "play" }>): void {
  if (state.phase.name !== "roll" && state.phase.name !== "build") throw new RuleError("Finish what you are doing first");
  const back = state.phase.name;
  const seat = state.seats[player]!;
  const { card } = action;
  if (!seat.cards.some((c) => c.card === card)) throw new RuleError("You do not have that card");
  if (state.played) throw new RuleError("Only one card each turn");
  const at = seat.cards.findIndex((c) => c.card === card && c.bought !== state.moment);
  if (at < 0) throw new RuleError("You bought that card just now. Play it from your next turn on");
  seat.cards.splice(at, 1);
  state.played = true;
  switch (action.card) {
    case "guard":
      ++seat.guards;
      tell(state, { kind: "card", player, card });
      state.phase = { name: "bandit", back };
      break;
    case "crew":
      if (!canLayRoad(state)) throw new RuleError("There is nowhere to put a road");
      tell(state, { kind: "card", player, card });
      state.phase = { name: "roads", left: 2, back };
      break;
    case "harvest": {
      const goods = bagOf(action.take);
      if (!covers(state.supply, goods)) throw new RuleError("The supply does not have those");
      receive(state, player, goods);
      tell(state, { kind: "card", player, card, goods });
      break;
    }
    case "collector": {
      const taken = bag();
      for (const other of state.order) {
        if (other === player) continue;
        const all = bag({ [action.good]: state.seats[other]!.goods[action.good] });
        pay(state, other, all);
        receive(state, player, all);
        taken[action.good] += all[action.good];
      }
      tell(state, { kind: "card", player, card, goods: taken });
      break;
    }
  }
}

function checkDeal(state: State, player: PlayerId, { give, want }: Deal): void {
  // One side may be empty: a gift, or a favour to be returned some day.
  if (countGoods(give) + countGoods(want) === 0) throw new RuleError("Choose what to trade first");
  if (GOODS.some((good) => give[good] > 0 && want[good] > 0)) throw new RuleError("You cannot swap a good for the same good");
  if (!covers(state.seats[player]!.goods, give)) throw new RuleError("You do not have that many");
}

/** The most throws on the tiles around a corner. */
const bestSpot = (state: State, spots: number[]): number => {
  const worth = (corner: number) => gridOf(state).corners[corner]!.tiles.reduce((sum, i) => sum + chances(state.tiles[i]!.number), 0);
  return spots.reduce((best, spot) => (worth(spot) > worth(best) ? spot : best));
};

const inBuilding = (state: State) => {
  if (state.phase.name === "roll") throw new RuleError("Throw the dice first");
  if (state.phase.name !== "build") throw new RuleError("Finish what you are doing first");
};
const inTrading = (state: State) => {
  inBuilding(state);
  if (state.actor !== state.turn) throw new RuleError("In this half of the turn you can only trade with the supply");
};

/** Who the game waits for. */
export function movers({ phase, founding, actor }: Pick<State, "phase" | "founding" | "actor">): PlayerId[] {
  switch (phase.name) {
    case "start":
      return phase.rolling.filter((id) => !phase.throws[id]);
    case "found":
      return founding.slice(0, 1);
    case "discard":
      return Object.keys(phase.owes);
    case "over":
      return [];
    default:
      return [actor];
  }
}
/** Once everyone has villages, they can talk about trades at any time. */
const activePlayers = (state: State): PlayerId[] => (["start", "found", "over"].includes(state.phase.name) ? movers(state) : [...new Set([...movers(state), ...state.order])]);

const good = z.enum(GOODS);
const amount = z.number().int().min(0).max(30);
const goods = z.object({ timber: amount, clay: amount, wool: amount, grain: amount, stone: amount });
const place = z.number().int().min(0);
const people = z.array(z.string()).min(1).nullable();
const deal = z.object({ give: goods, want: goods });

export const hexholm = defineGame({
  id: "hexholm",
  name: "Hexholm",
  minPlayers: 3,
  maxPlayers: 6,
  defaultConfig: { goal: 10 },
  config: z.object({ goal: z.number().int().min(GOALS[0]).max(GOALS[1]) }),
  action: z.union([
    z.object({ type: z.literal("roll") }),
    z.object({ type: z.literal("build"), what: z.enum(["road", "village", "town"]), at: place, /** With a first road: no need to press Done. */ done: z.literal(true).optional() }),
    /** Takes back the last piece that was built in this turn. */
    z.object({ type: z.literal("undo") }),
    z.object({ type: z.literal("buy") }),
    z.object({ type: z.literal("play"), card: z.enum(["guard", "crew"]) }),
    z.object({ type: z.literal("play"), card: z.literal("harvest"), take: z.array(good).length(2) }),
    z.object({ type: z.literal("play"), card: z.literal("collector"), good }),
    /** Moves the bandit, and robs somebody there. */
    z.object({ type: z.literal("bandit"), tile: place, victim: z.string().nullable() }),
    z.object({ type: z.literal("discard"), goods }),
    /** Trades with the supply, at the best rate this player has. */
    z.object({ type: z.literal("market"), give: good, take: good }),
    /** Shows that this player is working on a deal, and makes bots wait. */
    z.object({ type: z.literal("prepare"), busy: z.boolean() }),
    /** Only talk: the others say what they think, and nothing can be closed. Anyone can do this at any time. */
    z.object({ type: z.literal("idea"), give: goods, want: goods, to: people }),
    z.object({ type: z.literal("drop") }),
    z.object({ type: z.literal("reply"), to: z.string(), idea: z.number(), say: z.union([z.enum(["yes", "no", "ask"]), deal]) }),
    /** A trade that others can say yes to, from whoever has the turn. */
    z.object({ type: z.literal("offer"), give: goods, want: goods, to: people }),
    z.object({ type: z.literal("withdraw") }),
    z.object({ type: z.literal("answer"), offer: z.number(), yes: z.boolean() }),
    /** A trade for whoever has the turn. `give` is what the player who proposes it gives. */
    z.object({ type: z.literal("propose"), give: goods, want: goods }),
    /** Turns down what somebody proposed. */
    z.object({ type: z.literal("refuse"), with: z.string() }),
    /** Closes the deal with somebody who said yes or proposed one. */
    z.object({ type: z.literal("trade"), with: z.string(), reply: z.number() }),
    z.object({ type: z.literal("end") }),
  ]),

  setup: ({ players, config, random }): State => {
    const size: Size = players.length >= CROWD ? "large" : "small";
    const box = BOXES[size];
    const order = [...players];
    const { tiles, ports } = makeIsland(size, random);
    return {
      size, tiles, ports, order, goal: config.goal,
      buildings: {}, roads: {},
      bandit: tiles.findIndex(({ land }) => land === "barren"),
      founding: [],
      phase: { name: "start", rolling: order, throws: {} },
      turn: order[0]!, actor: order[0]!, moment: 0, played: false, dice: null, rolls: 0, openings: 0,
      supply: bag(Object.fromEntries(GOODS.map((each) => [each, box.goods]))),
      deck: random.shuffle(CARDS.flatMap((card) => Array.from({ length: box.cards[card] }, () => card))),
      seats: Object.fromEntries(order.map((id) => [id, { goods: bag(), cards: [], guards: 0 }])),
      longestRoad: null, biggestGuard: null, offer: null, replies: {}, offered: [], nextId: 1, news: [],
      guesses: Object.fromEntries(order.map((id) => [id, bag()])),
      hurried: false, winner: null,
    };
  },

  activePlayers,
  visibleActive: (state) => {
    if (state.phase.name === "build") return [state.actor, ...waitingFor(state)];
    return movers(state);
  },
  timeless: ({ type }) => ["prepare", "idea", "drop", "reply", "answer", "propose"].includes(type),

  step: ({ moment, founding, rolls, openings }) => [moment, founding.length, rolls, openings].join(),

  act: (state, player, action, ctx) => {
    if (state.phase.name === "start") {
      if (action.type !== "roll") throw new RuleError("First see who starts. Throw the dice");
      return throwForStart(state, player, ctx);
    }
    if (state.phase.name === "found") {
      if (action.type === "undo") return takeBack(state, player);
      if (action.type === "end") return settle(state, player, ctx);
      if (action.type !== "build") throw new RuleError("Place your first villages and roads before anything else");
      found(state, player, action.what, action.at);
      if (action.done && action.what === "road") settle(state, player, ctx);
      return;
    }
    if (talked(state, player, action, ctx)) return;
    if (action.type === "answer" || action.type === "propose") {
      inTrading(state);
      if (player === state.actor) throw new RuleError("Make an offer instead");
      if (action.type === "propose") {
        const { give, want } = action;
        checkDeal(state, player, action);
        state.replies[player] = { id: state.nextId++, kind: "deal", give, want };
        setBusy(state, player, false, ctx);
        talkOf(state).proposed.push(player);
        remember(state, player, action);
      } else {
        if (state.offer && !isFor(state.offer, player)) throw new RuleError("That trade is not for you");
        if (state.offer?.id !== action.offer) throw new RuleError("That offer is gone");
        if (action.yes && !covers(state.seats[player]!.goods, state.offer.want)) throw new RuleError("You do not have that many");
        state.replies[player] = { id: state.nextId++, kind: action.yes ? "yes" : "no" };
      }
      return;
    }
    if (action.type === "discard") {
      const owed = state.phase.name === "discard" ? state.phase.owes[player] : undefined;
      if (!owed) throw new RuleError("You do not have to discard now");
      if (countGoods(action.goods) !== owed) throw new RuleError(`Choose exactly ${owed} cards`);
      if (!covers(state.seats[player]!.goods, action.goods)) throw new RuleError("You do not have that many");
      return discard(state, player, action.goods, ctx);
    }
    if (player !== state.actor || state.phase.name === "discard") throw new RuleError("It is not your turn");

    const mine = state.seats[player]!;
    // These show hidden cards or change things for others, so there is no way back past them.
    if (["roll", "buy", "play", "bandit", "market", "trade"].includes(action.type)) dropUndos(state);
    switch (action.type) {
      case "undo":
        takeBack(state, player);
        break;
      case "roll":
        if (state.phase.name !== "roll") throw new RuleError("You have thrown the dice already");
        roll(state, ctx);
        break;
      case "build": {
        const { phase } = state;
        if (phase.name === "roads") {
          if (action.what !== "road") throw new RuleError("Place your free roads first");
          keepUndo(state, CHANGED);
          build(state, player, "road", action.at, true);
          if (--phase.left === 0 || !canLayRoad(state)) goOn(state, phase.back, ctx);
        } else {
          inBuilding(state);
          keepUndo(state, CHANGED);
          build(state, player, action.what, action.at, false);
          forget(state, player);
        }
        break;
      }
      case "buy": {
        inBuilding(state);
        if (state.deck.length === 0) throw new RuleError("There are no cards left");
        if (!covers(mine.goods, COSTS.card)) throw new RuleError("You do not have the goods for that");
        pay(state, player, COSTS.card);
        forget(state, player);
        mine.cards.push({ card: state.deck.pop()!, bought: state.moment });
        tell(state, { kind: "buy", player });
        break;
      }
      case "play":
        playCard(state, player, action);
        break;
      case "bandit": {
        const { phase } = state;
        if (phase.name !== "bandit") throw new RuleError("Robin stays where he is for now");
        if (!state.tiles[action.tile]) throw new RuleError("There is no such tile");
        if (action.tile === state.bandit) throw new RuleError("Robin has to go somewhere else");
        const victims = neighboursOf(state, action.tile).filter((id) => id !== player && countGoods(state.seats[id]!.goods) > 0);
        if (action.victim === null ? victims.length > 0 : !victims.includes(action.victim)) throw new RuleError("Choose who to rob on that tile");
        state.bandit = action.tile;
        const stolen = action.victim === null ? null : steal(state, player, action.victim, ctx.random);
        tell(state, { kind: "bandit", player, tile: action.tile, victim: action.victim, good: stolen });
        goOn(state, phase.back, ctx);
        break;
      }
      case "market": {
        inBuilding(state);
        const rate = rateOf(state, player, action.give);
        if (action.give === action.take) throw new RuleError("You cannot swap a good for the same good");
        if (mine.goods[action.give] < rate) throw new RuleError(`The supply wants ${rate} ${action.give} for that`);
        if (state.supply[action.take] === 0) throw new RuleError(`The supply has no ${action.take} left`);
        pay(state, player, bag({ [action.give]: rate }));
        receive(state, player, bag({ [action.take]: 1 }));
        tell(state, { kind: "market", player, give: action.give, count: rate, take: action.take });
        break;
      }
      case "offer": {
        inTrading(state);
        const { give, want, to } = action;
        checkDeal(state, player, action);
        closeOffer(state);
        state.offer = { id: state.nextId++, give, want, to: to && state.order.filter((id) => id !== player && to.includes(id)) };
        state.offered.push({ give, want });
        setBusy(state, player, false, ctx);
        remember(state, player, action);
        break;
      }
      case "withdraw":
        inTrading(state);
        closeOffer(state);
        break;
      case "refuse":
        inTrading(state);
        if (state.replies[action.with]?.kind !== "deal") throw new RuleError("They do not propose anything");
        state.replies[action.with] = { id: state.nextId++, kind: "refused" };
        break;
      case "trade": {
        inTrading(state);
        const reply = state.replies[action.with];
        if (!reply || reply.id !== action.reply || (reply.kind !== "yes" && reply.kind !== "deal")) throw new RuleError("They have changed their mind");
        const deal: Deal = reply.kind === "deal" ? { give: reply.want, want: reply.give } : state.offer!;
        checkDeal(state, player, deal);
        if (!covers(state.seats[action.with]!.goods, deal.want)) throw new RuleError("They no longer have that");
        // By way of the supply, which is the same for everyone.
        pay(state, player, deal.give);
        pay(state, action.with, deal.want);
        receive(state, player, deal.want);
        receive(state, action.with, deal.give);
        tell(state, { kind: "trade", player, with: action.with, give: deal.give, want: deal.want });
        thank(state, player, action.with, deal);
        for (const id of [player, action.with]) {
          forget(state, id);
          delete talkOf(state).ideas[id];
        }
        closeOffer(state);
        break;
      }
      case "end":
        // Free roads can be left out.
        if (state.phase.name === "roads") {
          goOn(state, state.phase.back, ctx);
          break;
        }
        inBuilding(state);
        endTurn(state, ctx);
        return;
    }
    judge(state);
    checkWin(state);
    dropEmptyDeals(state);
  },

  quietTimers: ["talk"],
  onTimer: (state, name) => {
    if (name === "talk") talkOf(state).busy = [];
  },

  onSkip: (state, player, ctx) => {
    const { phase } = state;
    // Everyone can talk at any time, but the game only waits for some.
    if (phase.name !== "build" && !movers(state).includes(player)) return;
    switch (phase.name) {
      case "start":
        throwForStart(state, player, ctx);
        return;
      case "found":
        if (phase.village === null) found(state, player, "village", bestSpot(state, foundingSpots(state)));
        if (phase.road === undefined) found(state, player, "road", ctx.random.pick(spotsFor(state, player, "road")));
        settle(state, player, ctx);
        return;
      case "discard":
        discard(state, player, bagOf(ctx.random.shuffle(deckOf(state.seats[player]!.goods)).slice(0, phase.owes[player])), ctx);
        return;
      case "over":
        return;
      case "roll":
        // The others still get what the dice bring them.
        state.hurried = true;
        roll(state, ctx);
        return;
      default:
        if (player === state.actor) endTurn(state, ctx);
        else if (state.offer) state.replies[player] = { id: state.nextId++, kind: "no" };
    }
  },

  /** Everything they had goes back in the box. */
  onLeave: (state, player, ctx) => {
    dropUndos(state);
    const { phase } = state;
    const after = state.order[(state.order.indexOf(player) + 1) % state.order.length]!;
    const acting = state.actor === player;
    const wasTurn = state.turn === player;
    move(state.seats[player]!.goods, state.supply, { ...state.seats[player]!.goods });
    for (const [at, { owner }] of Object.entries(state.buildings)) if (owner === player) delete state.buildings[Number(at)];
    for (const [at, owner] of Object.entries(state.roads)) if (owner === player) delete state.roads[Number(at)];
    delete state.seats[player];
    delete state.guesses[player];
    delete state.replies[player];
    state.order = state.order.filter((id) => id !== player);
    const talk = talkOf(state);
    setBusy(state, player, false, ctx);
    for (const each of [talk.ideas, talk.asked, talk.favours, ...Object.values(talk.favours), ...Object.values(talk.ideas).map(({ replies }) => replies)]) delete each[player];
    for (const each of [state.offer, ...Object.values(talk.ideas)]) if (each?.to) each.to = each.to.filter((id) => id !== player);
    if (state.longestRoad === player) state.longestRoad = null;
    if (state.biggestGuard === player) state.biggestGuard = null;
    if (phase.name === "over") return;
    judge(state);
    if (phase.name === "start") {
      phase.rolling = phase.rolling.filter((id) => id !== player);
      delete phase.throws[player];
      // The others in a tie have gone, so this one starts.
      if (phase.rolling.length === 0) phase.rolling = [...state.order];
      state.turn = state.actor = state.order[0]!;
      return findStart(state);
    }
    if (phase.name === "found") {
      if (state.founding[0] === player) state.phase = { name: "found", village: null };
      state.founding = state.founding.filter((id) => id !== player);
      if (wasTurn) state.turn = state.actor = after;
      if (state.founding.length === 0) nextTurn(state, state.order[0]!, ctx);
      return;
    }
    if (wasTurn) return nextTurn(state, after, ctx);
    // A partner was moving, after the turn of someone else.
    if (acting) return nextTurn(state, state.order[(state.order.indexOf(state.turn) + 1) % state.order.length]!, ctx);
    if (phase.name === "discard") {
      delete phase.owes[player];
      afterDiscards(state, ctx);
    }
    checkWin(state);
  },

  view: (state, viewer) => {
    const { seats, deck, news, guesses, founding, hurried: _, nextId: __, undos: ___, talk = noTalk(), ...open } = state;
    const sees = (id: PlayerId) => viewer === null || viewer === id || state.phase.name === "over";
    return {
      ...open,
      founding,
      /** Whether the actor can take back what they built last. */
      canUndo: canUndo(state),
      deck: deck.length,
      /** Who has not answered the offer. */
      waiting: waitingFor(state),
      /** What a good memory would tell about everyone's goods. */
      guesses,
      ...talk,
      news: news.map((item) => (item.kind === "bandit" && viewer !== null && viewer !== item.player && viewer !== item.victim ? { ...item, good: null } : item)),
      seats: Object.fromEntries(
        state.order.map((id) => {
          const { goods: own, cards, guards } = seats[id]!;
          return [
            id,
            {
              count: countGoods(own),
              goods: sees(id) ? own : null,
              cardCount: cards.length,
              cards: sees(id) ? cards.map(({ card, bought }) => ({ card, fresh: bought === state.moment })) : null,
              guards,
              road: roadLength(state, id),
              points: sees(id) ? points(state, id) : openPoints(state, id),
            },
          ];
        }),
      ),
    };
  },

  result: (state) => {
    if (state.winner === null) return null;
    return {
      winners: [state.winner],
      scores: Object.fromEntries(state.order.map((id) => [id, points(state, id)])),
      reason: `The first to reach ${state.goal} points`,
    };
  },
});

export type View = ReturnType<typeof hexholm.view>;
export type Action =
  | { type: "roll" | "buy" | "withdraw" | "undo" | "end" }
  | { type: "build"; what: Piece; at: number; done?: true }
  | { type: "play"; card: "guard" | "crew" }
  | { type: "play"; card: "harvest"; take: Good[] }
  | { type: "play"; card: "collector"; good: Good }
  | { type: "bandit"; tile: number; victim: PlayerId | null }
  | { type: "discard"; goods: Bag }
  | { type: "market"; give: Good; take: Good }
  | { type: "prepare"; busy: boolean }
  | ({ type: "idea" | "offer"; to: PlayerId[] | null } & Deal)
  | { type: "drop" }
  | { type: "reply"; to: PlayerId; idea: number; say: "yes" | "no" | "ask" | Deal }
  | ({ type: "propose" } & Deal)
  | { type: "refuse"; with: PlayerId }
  | { type: "answer"; offer: number; yes: boolean }
  | { type: "trade"; with: PlayerId; reply: number };
export type Config = { goal: number };
