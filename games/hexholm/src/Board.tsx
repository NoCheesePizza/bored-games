import {
  CardThing, Die, Disc, DropZone, Ghost, Hand, HexGlow, Highlight, Label, Nameplate, OtherHand, placeArea, FACE_DOWN, Piece as Token, Pile, Slab, Spot, Table, useWide, CARD_HEIGHT, CARD_WIDTH,
  type CardFinish, type CloseUpProps, type HandCard, type LitArea, type Vec3,
} from "@bored/table";
import { Button, mention, Names, Tray, UndoButton, useColor, useSoundWhen, type BoardProps, type PlayerInfo } from "@bored/ui";
import {
  faBan, faCheck, faComments, faDice, faForwardStep, faHandFist, faPlay, faRightLeft, faRoad, faShieldHalved, faStar, faTrash, faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { useEffect, useRef, useState } from "react";
import { DealDialog, DiscardDialog, PickDialog, swapOf, TalkDialog, giving, type DealStart } from "./dialogs.js";
import {
  banditPlace, cornerPlace, edgePlace, inSeat, islandOf, makeLayout, numberPlace, PLATE_SIZE, PLATES, RADIUS, SEAT, TILE_HEIGHT, type Layout, type Plate,
} from "./layout.js";
import { AWARDS, awardFace, CARD_BACK, CARD_LOOK, cardFace, goodFace, GOODS_BACK, numberFace, PAPER, INK, PLATE_LOOK, plateFace } from "./look.js";
import { GOODS, GRIDS, type Good } from "./map.js";
import { Bandit, BANDIT, Docks, Island, LIGHT, Model, ON_BOARD, seaOf, solidOf } from "./models.js";
import { COSTS, covers, emptyBag, isFor, movers, neighboursOf, piecesLeft, spotsFor, type Action, type Bag, type Card, type Config, type Piece, type View } from "./rules.js";
import { clampBag, dealText, goodsText, hintText, join, newsText } from "./words.js";

type Props = BoardProps<View, Action, Config>;
/** One of the player's own cards, up close. */
type Looking = { id: string } & ({ card: Card } | { good: Good });
/** What the player is about to do. Nothing happens until they confirm it. */
type Draft = { what: Piece; at: number } | { tile: number } | { buying: true };
type Open = { kind: "deal"; start: DealStart } | { kind: "talk" | "discard" } | { kind: "pick"; card: "harvest" | "collector" } | null;
interface Local {
  /** The piece whose places are shown. */
  placing: Piece | null;
  place: (what: Piece | null) => void;
  draft: Draft | null;
  setDraft: (draft: Draft | null) => void;
  setOpen: (open: Open) => void;
  look: (card: Looking | null) => void;
  /** Asks first, because there is no way back after seeing the card. */
  askToBuy: () => void;
}

const NEWS_MS = 5200;
const WOOD = "#3d3a46";
const plus = ([x, y, z]: Vec3, [dx, dy, dz]: Vec3): Vec3 => [x + dx, y + dy, z + dz];

/** Everyone else, clockwise from the player. People watching see everyone. */
const othersOf = ({ view: { order }, me }: Props): string[] => {
  const at = me ? order.indexOf(me) : -1;
  return at < 0 ? order : [...order.slice(at + 1), ...order.slice(0, at)];
};
const layoutOf = (props: Props, wide: boolean) => makeLayout(wide, Math.min(5, othersOf(props).length), props.me !== null || props.view.order.length > 5);
const placeOf = (props: Props, layout: Layout, id: string): Vec3 => {
  const at = othersOf(props).indexOf(id);
  return at < 0 || at > 4 ? layout.own : layout.seat(at);
};

/** What the rules make this player place now. */
const mustPlace = ({ view: { phase }, canAct }: Props): Piece | null =>
  !canAct ? null : phase.name === "found" ? (phase.village === null ? "village" : phase.road === undefined ? "road" : null) : phase.name === "roads" ? "road" : null;
const isBuilding = ({ view, me }: Props) => me !== null && view.actor === me && view.phase.name === "build";
/** Whether the player can pay for this, and has somewhere to put it. */
function canMake(props: Props, what: Plate): boolean {
  const { view, me } = props;
  if (!me || !isBuilding(props) || !covers(view.seats[me]!.goods!, COSTS[what])) return false;
  return what === "card" ? view.deck > 0 : piecesLeft(view, me)[what] > 0 && spotsFor(view, me, what).length > 0;
}
const canPlay = ({ view, me }: Props, card: Card) =>
  card !== "landmark" && view.actor === me && ["roll", "build"].includes(view.phase.name) && !view.played && !!view.seats[me!]!.cards!.some((c) => c.card === card && !c.fresh);

/** Anyone can make offers once the villages are there. */
const mayTalk = ({ view, me, canAct }: Props) => me !== null && canAct && !["start", "found", "over"].includes(view.phase.name);
/** How many deals there are to look at. */
const countDeals = ({ ideas, replies, order }: View, me: string): number =>
  order.filter((id) => id !== me && ideas[id] && isFor(ideas[id], me) && !ideas[id].replies[me]).length +
  Object.values(ideas[me]?.replies ?? {}).filter(({ kind }) => kind !== "no").length +
  Object.values(replies).filter(({ kind }) => kind === "deal" || kind === "yes").length;

export default function Board(everything: Props) {
  const talks = mayTalk(everything);
  // Everyone may talk, but a move is only for some.
  const props = { ...everything, canAct: everything.canAct && (movers(everything.view).includes(everything.me!) || (everything.view.phase.name === "build" && everything.view.actor === everything.view.turn)) };
  const { view, me, act, player, canAct } = props;
  const [mode, setMode] = useState<Piece | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [looking, look] = useState<Looking | null>(null);

  const { phase } = view;
  const owed = phase.name === "discard" && me ? phase.owes[me] : undefined;
  const news = view.news.at(-1);
  const step = `${view.moment} ${phase.name} ${news?.id} ${me && view.seats[me]?.count}`;
  useEffect(() => {
    setMode(null);
    setDraft(null);
  }, [step]);
  useEffect(() => setOpen(owed ? { kind: "discard" } : null), [view.moment, owed]);
  // Bots wait for somebody who is working on a deal, and everyone sees it.
  const working = talks && (open?.kind === "deal" || open?.kind === "talk");
  const worked = useRef(false);
  useEffect(() => {
    if (worked.current !== working) void act({ type: "prepare", busy: working });
    const idea = me && view.ideas[me];
    // Nobody wants it, so it would only be in the way.
    if (worked.current && !working && idea && view.order.every((id) => id === me || !isFor(idea, id) || idea.replies[id]?.kind === "no")) void act({ type: "drop" });
    worked.current = working;
  }, [working]);
  useSoundWhen("pick", me ? countDeals(view, me) : 0);

  useSoundWhen("chime", me ? (view.seats[me]?.points ?? 0) : 0);
  useSoundWhen("rumble", view.news.findLast((n) => n.kind === "bandit")?.id ?? 0);

  const placing = mustPlace(props) ?? mode;
  const place = (what: Piece | null) => {
    setDraft(null);
    setMode(what);
  };
  const askToBuy = () => {
    place(null);
    setDraft({ buying: true });
  };
  const local: Local = { placing, place, draft, setDraft, setOpen, look, askToBuy };
  const close = () => setOpen(null);
  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <Table
        home={(wide) => layoutOf(props, wide).home}
        tilt={(wide) => (wide ? 0.44 : 0.34)}
        color="#4a3323"
        sea={seaOf(view.size, (wide) => layoutOf(props, wide).docks)}
        light={LIGHT}
        finish={props.looks.cards as CardFinish}
        closeUp={looking && closeUpOf(props, looking, local)}
        tray={<Controls {...props} {...local} talks={talks} />}
        {...(me === null && {
          seatOf: (zone: string, _: string, wide: boolean) => zonePlace(props, layoutOf(props, wide), zone),
        })}
      >
        <Everything {...props} {...local} />
      </Table>
      <Notice key={news?.id} text={news && news.kind !== "build" && news.kind !== "buy" && !(news.kind === "undo" && news.player === me) ? newsText(news, me, (id) => mention(player(id))) : null} />
      {working && open.kind === "deal" && (
        <DealDialog
          view={view} me={me!} start={open.start} act={act} onClose={close} onOffered={() => setOpen({ kind: "talk" })}
          others={view.order.filter((id) => id !== me).map(player)}
        />
      )}
      {working && open.kind === "talk" && <TalkDialog view={view} me={me!} player={player} act={act} onClose={close} onEdit={(start) => setOpen({ kind: "deal", start })} />}
      {open?.kind === "discard" && owed && canAct && <DiscardDialog goods={view.seats[me!]!.goods!} count={owed} act={act} onClose={close} />}
      {open?.kind === "pick" && <PickDialog card={open.card} supply={view.supply} act={act} onClose={close} />}
    </div>
  );
}

/** What just happened, for a few seconds. */
function Notice({ text }: { text: string | null }) {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setShown(false), NEWS_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!shown || !text) return null;
  return (
    <div className="bg-notice" role="status" style={{ position: "absolute", top: 8, left: "calc(50% - var(--bg-side) / 2)", translate: "-50% 0", width: "max-content", maxWidth: "min(76%, 30rem)", pointerEvents: "none" }}>
      <Names>{text}</Names>
    </div>
  );
}

function closeUpOf(props: Props, looking: Looking, { look, setOpen }: Local): CloseUpProps {
  const { view, me, act, canAct } = props;
  if ("good" in looking) {
    const { good } = looking;
    const then = (open: Open) => () => {
      look(null);
      setOpen(open);
    };
    return {
      id: looking.id,
      face: goodFace(good),
      back: GOODS_BACK,
      label: good,
      onClose: () => look(null),
      children: canAct && view.phase.name === "discard" ? (
        <Button kind="primary" icon={faTrash} onClick={then({ kind: "discard" })}>
          Choose cards to give up
        </Button>
      ) : mayTalk(props) && (
        <Button kind="primary" icon={faRightLeft} onClick={then({ kind: "deal", start: { swap: giving(good), to: null } })}>
          Trade it
        </Button>
      ),
    };
  }
  const { card } = looking;
  const { name, text } = CARD_LOOK[card];
  const mine = me ? (view.seats[me]!.cards ?? []) : [];
  const fresh = mine.filter((c) => c.card === card).every((c) => c.fresh);
  const why = card === "landmark" ? "It counts by itself" : fresh ? "You can play it from your next turn on" : view.actor !== me ? "Wait for your turn" : view.played ? "You have played a card this turn" : "Not now";
  return {
    id: looking.id,
    face: cardFace(card, card !== "landmark" && fresh),
    back: CARD_BACK,
    label: `${name}. ${text}`,
    onClose: () => look(null),
    children: canPlay(props, card) ? (
      <Button
        kind="primary"
        icon={faPlay}
        onClick={() => {
          look(null);
          if (card === "harvest" || card === "collector") setOpen({ kind: "pick", card });
          else if (card !== "landmark") void act({ type: "play", card });
        }}
      >
        Play {name}
      </Button>
    ) : (
      me && <span className="bg-notice">{why}</span>
    ),
  };
}

// ---- The strip under the table

/** Opens the deals, if there are any to look at, and makes new ones. */
function DealButtons({ view, me, setOpen, primary = false, small = false }: Props & Local & { primary?: boolean; small?: boolean }) {
  const count = countDeals(view, me!);
  const waiting = Object.keys(view.ideas[me!] ?? {}).length > 0;
  return (
    <>
      {(count > 0 || waiting) && (
        <Button {...(primary && count > 0 && { kind: "primary" as const })} icon={faComments} onClick={() => setOpen({ kind: "talk" })}>
          {count === 0 ? "Your offer" : `${count} ${count === 1 ? "deal" : "deals"}`}
        </Button>
      )}
      <Button iconOnly={small} icon={faRightLeft} onClick={() => setOpen({ kind: "deal", start: { swap: emptyBag(), to: null } })}>
        Make a deal
      </Button>
    </>
  );
}

function Controls(props: Props & Local & { talks: boolean }) {
  const { view, me, act, player, canAct, result, draft, setDraft, placing, place, setOpen, askToBuy, talks } = props;
  const { phase, replies } = view;
  /** What is on offer, until everyone has turned it down. */
  const refused = view.offer !== null && view.actor === me && view.order.every((id) => id === me || !isFor(view.offer!, id) || replies[id]?.kind === "no");
  const offer = refused ? null : view.offer;
  const name = (id: string) => mention(player(id));
  const actor = name(view.actor);
  const total = ([a, b]: [number, number]) => a + b;
  if (result) return <Tray title={`${name(result.winners[0]!)} won with ${result.scores![result.winners[0]!]} points`} text={result.reason ?? ""} />;

  if (phase.name === "start") {
    const { rolling, throws } = phase;
    const again = rolling.length < view.order.length;
    const waiting = rolling.filter((id) => !throws[id] && id !== me).map(name);
    const thrown = me && throws[me];
    return canAct ? (
      <Tray title={again ? "The same! Throw again" : "Who goes first?"} text={again ? `You and ${join(rolling.filter((id) => id !== me).map(name))} threw the same.` : "Throw the dice. The highest total starts."}>
        <Button kind="primary" icon={faDice} onClick={() => void act({ type: "roll" })}>
          Throw the dice
        </Button>
      </Tray>
    ) : (
      <Tray title="Who goes first?" text={`${thrown ? `You threw ${total(thrown)}. ` : ""}Waiting for ${join(waiting)}.`} />
    );
  }

  // Still watching, or waiting for somebody.
  if (!canAct || (phase.name === "build" && view.actor !== me)) {
    if (me && canAct && offer && isFor(offer, me) && !replies[me]) {
      const able = covers(view.seats[me]!.goods!, offer.want);
      return (
        <Tray title={`${actor} gives ${dealText(offer.give, offer.want)}`} text={able ? `You have ${goodsText(view.seats[me]!.goods!)}.` : "You do not have that, but you can propose something else."}>
          <Button kind="primary" icon={faCheck} disabled={!able} onClick={() => void act({ type: "answer", offer: offer.id, yes: true })}>
            Yes
          </Button>
          <Button icon={faXmark} onClick={() => void act({ type: "answer", offer: offer.id, yes: false })}>
            No
          </Button>
          <Button icon={faRightLeft} onClick={() => setOpen({ kind: "deal", start: { swap: swapOf(clampBag(offer.want, view.seats[me]!.goods!), offer.give), to: [view.actor] } })}>
            Other deal
          </Button>
        </Tray>
      );
    }
    const waiting = phase.name === "found" ? `${name(view.founding[0]!)} places the first pieces` : phase.name === "discard" ? "Some players have to give up cards" : `${actor}'s ${view.actor === view.turn ? "turn" : "extra turn"}`;
    const mine = me ? replies[me] : undefined;
    const said = mine ? (mine.kind === "deal" ? `You proposed ${dealText(mine.give, mine.want)}.` : mine.kind === "refused" ? `${actor} turned your trade down.` : `You said ${mine.kind}.`) : "";
    const last = view.news.slice(-2).map((news) => newsText(news, me, name)).join(" ");
    return (
      <Tray title={waiting} text={said || last}>
        {talks && <DealButtons {...props} primary />}
      </Tray>
    );
  }

  if (phase.name === "discard") {
    return (
      <Tray title={`Give up ${phase.owes[me!]} cards`} text="A 7 was thrown, and you have more than seven.">
        <Button kind="primary" icon={faTrash} onClick={() => setOpen({ kind: "discard" })}>
          Choose cards
        </Button>
      </Tray>
    );
  }
  if (phase.name === "bandit") {
    const tile = draft && "tile" in draft ? draft.tile : null;
    if (tile === null) return <Tray title="Move Robin" text="Tap a tile, or drag the outlaw there. That tile stops working, and you steal a card from somebody beside it." />;
    const victims = neighboursOf(view, tile).filter((id) => id !== me && view.seats[id]!.count > 0);
    const go = (victim: string | null) => void act({ type: "bandit", tile, victim });
    return (
      <Tray title={victims.length > 0 ? "Steal a card from whom?" : "Nobody to steal from here"} text="Or tap another tile.">
        {victims.map((id) => (
          <Button key={id} kind="primary" icon={faHandFist} onClick={() => go(id)}>
            {name(id)}
          </Button>
        ))}
        {victims.length === 0 && (
          <Button kind="primary" icon={faCheck} onClick={() => go(null)}>
            Move it here
          </Button>
        )}
      </Tray>
    );
  }
  const back = view.canUndo && <UndoButton iconOnly={phase.name === "build"} onClick={() => void act({ type: "undo" })} />;
  if (phase.name === "found" && phase.road !== undefined) {
    return (
      <Tray title="Happy with this place?" text={`Press Done ${view.founding.indexOf(me!, 1) < 0 ? "to get your first goods" : view.founding[1] === me ? "to place your second village" : "to let the next player go"}.`}>
        <Button kind="primary" icon={faForwardStep} onClick={() => void act({ type: "end" })}>
          Done
        </Button>
        {back}
      </Tray>
    );
  }
  if (placing) {
    const free = phase.name !== "build";
    const chosen = draft && "what" in draft ? draft : null;
    const text = phase.name === "found"
      ? placing === "village"
        ? "Look for many dots and different goods. Your second village brings your first cards."
        : "It shows where you want to go next."
      : phase.name === "roads" ? `${phase.left} free ${phase.left === 1 ? "road" : "roads"} left.` : `Costs ${goodsText(COSTS[placing])}.`;
    return (
      <Tray title={chosen ? `Build the ${placing} here?` : `Where does your ${placing} go? Tap a light`} text={text}>
        {chosen && (
          <Button kind="primary" icon={faCheck} onClick={() => void act({ type: "build", ...chosen })}>
            Build it
          </Button>
        )}
        {phase.name === "roads" && !chosen && (
          <Button icon={faBan} onClick={() => void act({ type: "end" })}>
            No more roads
          </Button>
        )}
        {free && !chosen && back}
        {(chosen || !free) && (
          <Button icon={faXmark} onClick={() => (chosen ? setDraft(null) : place(null))}>
            {chosen ? "Somewhere else" : "Put back"}
          </Button>
        )}
      </Tray>
    );
  }
  if (phase.name === "roll") {
    return (
      <Tray title="Your turn" text={`Throw the dice${view.seats[me!]!.cards!.some(({ card }) => canPlay(props, card)) ? ", or play a card first" : ""}.`}>
        <Button kind="primary" icon={faDice} onClick={() => void act({ type: "roll" })}>
          Throw the dice
        </Button>
        {back}
        {talks && <DealButtons {...props} small />}
      </Tray>
    );
  }

  if (draft && "buying" in draft) {
    return (
      <Tray title="Buy a card?" text={`It costs ${goodsText(COSTS.card)}. You cannot undo this${view.canUndo ? ", or what you built before it" : ""}.`}>
        <Button kind="primary" icon={faCheck} onClick={() => void act({ type: "buy" })}>
          Buy it
        </Button>
        <Button icon={faXmark} onClick={() => setDraft(null)}>
          Not now
        </Button>
      </Tray>
    );
  }

  const deals = Object.values(replies).filter(({ kind }) => kind === "deal" || kind === "yes").length;
  const extra = view.actor !== view.turn;
  const title = offer ? `You offer ${dealText(offer.give, offer.want)}` : refused ? "Nobody wants that deal" : extra ? "Your extra turn" : "Your turn";
  const text = offer
    ? view.order.filter((id) => id !== me && isFor(offer, id)).map((id) => `${name(id)}: ${!replies[id] ? "thinking" : replies[id].kind === "deal" ? "another deal" : replies[id].kind}`).join(" · ")
    : deals > 0
      ? "Somebody proposes a trade."
      : extra
        ? "Build and trade with the supply. The next player throws the dice."
        : "Build, trade or play a card, in any order.";
  return (
    <Tray title={title} text={text}>
      {offer && deals > 0 && (
        <Button kind="primary" icon={faComments} onClick={() => setOpen({ kind: "talk" })}>
          {`${deals} ${deals === 1 ? "deal" : "deals"}`}
        </Button>
      )}
      {offer ? (
        <Button icon={faXmark} onClick={() => void act({ type: "withdraw" })}>
          Take it back
        </Button>
      ) : (
        <>
          {PLATES.filter((what) => canMake(props, what)).map((what) => (
            <Button key={what} iconOnly icon={PLATE_LOOK[what].icon} onClick={() => (what === "card" ? askToBuy() : place(what))}>
              {what === "card" ? "Buy a card" : `Build a ${what}`}
            </Button>
          ))}
          {back}
          {talks && <DealButtons {...props} small primary={deals > 0} />}
        </>
      )}
      {!offer && (
        <Button {...(deals === 0 && { kind: "primary" as const })} icon={faForwardStep} onClick={() => void act({ type: "end" })}>
          Done
        </Button>
      )}
    </Tray>
  );
}

// ---- The table

/** Where a drop zone of somebody else is, for people watching. */
function zonePlace(props: Props, layout: Layout, zone: string): Vec3 | null {
  const [kind, what, at] = zone.split("-");
  const { size } = props.view;
  if (kind === "spot") return what === "road" ? edgePlace(size, Number(at)) : cornerPlace(size, Number(at));
  if (kind === "tile") return banditPlace(size, Number(what));
  return zone === "supply" ? layout.supply(2) : null;
}

const flat = (size: number): [number, number] => [size, size];
const goodCards = (owner: string, goods: Bag, from?: (good: Good) => Vec3 | string): HandCard[] =>
  GOODS.flatMap((good) => Array.from({ length: goods[good] }, (_, i) => ({ id: `${owner}:${good}-${i}`, face: goodFace(good), data: good, ...(from && { from: from(good) }) })));
const secretCards = (owner: string, cards: readonly { card: Card; fresh: boolean }[]): HandCard[] =>
  cards.map(({ card, fresh }, i) => ({
    id: `${owner}:secret-${card}-${cards.slice(0, i).filter((c) => c.card === card).length}`,
    face: cardFace(card, fresh && card !== "landmark"),
    data: { card },
    from: "deck",
  }));

function Everything(props: Props & Local) {
  const { view, me, act, player, canAct, draft, setDraft, placing, place, setOpen, look, askToBuy } = props;
  const layout = layoutOf(props, useWide());
  const { size, phase } = view;
  const radius = RADIUS[size];
  const { places } = islandOf(size);
  const others = othersOf(props);
  const must = mustPlace(props);
  const moving = canAct && phase.name === "bandit";
  const mine = me ? view.seats[me]! : null;
  const left = me ? piecesLeft(view, me) : null;
  const buying = !must && canMake(props, "card");
  const trading = isBuilding(props) && mine!.count > 0;

  const spotPlace = (what: Piece, at: number) => (what === "road" ? edgePlace(size, at) : cornerPlace(size, at));
  const turnOf = (what: Piece, at: number): Vec3 => [0, what === "road" ? GRIDS[size].edges[at]!.turn : 0, 0];
  /** The plate a new piece comes from, or the player's place. */
  const homeOf = (owner: string, what: Piece): Vec3 => (owner === me ? plus(layout.plate(PLATES.indexOf(what)), [0, 0.1, 0]) : placeOf(props, layout, owner));
  const makeable = (["road", "village", "town"] as const).filter((what) => must === what || (!must && canMake(props, what)));

  /** Pieces that this player put down by hand are already there. */
  const putDown = useRef(new Set<string>());
  const comesFrom = (key: string, owner: string, what: Piece) => (putDown.current.has(key) ? {} : { from: homeOf(owner, what) });
  const dropBandit = (tile: number): Promise<boolean> | boolean => {
    const victims = neighboursOf(view, tile).filter((id) => id !== me && view.seats[id]!.count > 0);
    if (victims.length <= 1) return act({ type: "bandit", tile, victim: victims[0] ?? null });
    setDraft({ tile });
    return false;
  };
  const banditAt = draft && "tile" in draft ? draft.tile : view.bandit;
  const plates: LitArea[] = (must ? [must] : PLATES.filter((what) => canMake(props, what))).map((what) => ({
    position: plus(layout.plate(PLATES.indexOf(what as Plate)), [0, 0.08, 0]), size: [PLATE_SIZE[0] + 0.06, PLATE_SIZE[1] + 0.06],
  }));

  /** Where a good that the player just got came from. */
  const origin = (good: Good): Vec3 | string => {
    const last = view.news.at(-1);
    if (last?.kind === "roll") {
      const sum = last.dice[0] + last.dice[1];
      const tile = view.tiles.findIndex(({ land, number }, i) => land === good && number === sum && i !== view.bandit && neighboursOf(view, i).includes(me!));
      if (tile >= 0) return plus(places[tile]!, [0, 0.5, 0]);
    }
    const from = last?.kind === "bandit" ? last.victim : last?.kind === "trade" ? (last.player === me ? last.with : last.player) : null;
    return from && from !== me ? placeOf(props, layout, from) : layout.supply(GOODS.indexOf(good));
  };

  return (
    <>
      <Docks docks={layout.docks} />
      <Island size={size} tiles={view.tiles} ports={view.ports} />
      <Rolled view={view} />
      <Highlight areas={canAct && !placing && !view.offer ? plates : must ? plates : null} />

      {Object.entries(view.roads).map(([at, owner]) => (
        <Built key={`road ${at}`} id={`road-${at}`} what="road" owner={player(owner)} scale={radius * ON_BOARD.road} position={edgePlace(size, Number(at))} rotation={turnOf("road", Number(at))} {...comesFrom(`road ${at}`, owner, "road")} />
      ))}
      {Object.entries(view.buildings).map(([at, { owner, town }]) => (
        <Built key={`building ${at} ${town}`} id={`building-${at}`} what={town ? "town" : "village"} owner={player(owner)} scale={radius * ON_BOARD[town ? "town" : "village"]} position={cornerPlace(size, Number(at))} {...comesFrom(`${town ? "town" : "village"} ${at}`, owner, town ? "town" : "village")} />
      ))}

      {view.tiles.map(({ number }, i) => number !== null && (
        // The tile under it has to be easy to tap while the bandit moves.
        <Token key={i} id={`number-${i}`} kind="toy" grab={!moving} position={numberPlace(size, i)} solid={{ radius: 0.27 * radius, height: 0.06 }}>
          <Disc radius={0.3 * radius} height={0.06} color="#d8c69a" face={numberFace(number)} />
        </Token>
      ))}

      {placing && me && spotsFor(view, me, placing).map((at) => (
        <Spot
          key={`${placing} ${at}`}
          position={plus(spotPlace(placing, at), [0, placing === "town" ? 0.55 : 0.02, 0])}
          radius={0.15 * radius}
          reach={0.36 * radius}
          chosen={!!draft && "what" in draft && draft.at === at}
          onTap={() => setDraft({ what: placing, at })}
        />
      ))}
      {me && makeable.flatMap((what) =>
        spotsFor(view, me, what).map((at) => (
          <DropZone
            key={`${what} ${at}`}
            id={`spot-${what}-${at}`}
            position={spotPlace(what, at)}
            size={flat(0.62 * radius)}
            glow={{ position: spotPlace(what, at), size: flat(0.3 * radius) }}
            accepts={(item) => item.kind === "piece" && item.data === what}
            onDrop={() => {
              putDown.current.add(`${what} ${at}`);
              return act({ type: "build", what, at });
            }}
          />
        )),
      )}
      {draft && "what" in draft && me && (
        <Ghost position={plus(spotPlace(draft.what, draft.at), [0, 0.1, 0])} color="#ffd76a">
          <group rotation={turnOf(draft.what, draft.at)}>
            <Coloured what={draft.what} owner={player(me)} scale={radius * ON_BOARD[draft.what]} />
          </group>
        </Ghost>
      )}

      <Token id="bandit" kind={moving ? "bandit" : "toy"} position={banditPlace(size, banditAt)} seconds={0.8} solid={{ radius: BANDIT.radius * BANDIT.scale * radius, height: BANDIT.height * BANDIT.scale * radius }} {...(moving && { onTap: () => {} })}>
        <group scale={radius * BANDIT.scale}>
          <Bandit />
        </group>
      </Token>
      {moving && places.map((at, tile) => tile !== view.bandit && (
        <group key={tile}>
          <HexGlow radius={radius * 0.93} position={plus(at, [0, TILE_HEIGHT, 0])} bright={tile === banditAt} onTap={() => setDraft({ tile })} />
          <DropZone id={`tile-${tile}`} position={plus(at, [0, TILE_HEIGHT, 0])} size={flat(1.55 * radius)} hex={radius * 0.93} accepts={(item) => item.kind === "bandit"} onDrop={() => dropBandit(tile)} />
        </group>
      ))}

      {[0, 1].map((i) => (
        <Die
          key={i}
          id={`die-${i}`}
          value={view.dice?.[i as 0 | 1] ?? [6, 1][i]!}
          roll={view.rolls + (view.openings ?? 0)}
          position={layout.die(i)}
          size={0.52}
          color={i ? "#c9473a" : "#f4e6bd"}
          pips={i ? "#fff3dc" : "#3a2a1c"}
          {...(canAct && (phase.name === "roll" || phase.name === "start") && { onRoll: () => void act({ type: "roll" }), highlight: true })}
        />
      ))}

      {GOODS.map((good, i) => (
        <group key={good}>
          <Pile count={Math.ceil(view.supply[good] / 2)} position={layout.supply(i)} scale={layout.supplyScale} top={{ id: `supply-${good}`, face: goodFace(good) }} back={GOODS_BACK} toy />
          <Label text={`${view.supply[good]}`} width={0.5} height={0.24} color={INK} background={PAPER} position={plus(layout.supply(i), [0, 0.02, (CARD_HEIGHT * layout.supplyScale) / 2 + 0.17])} />
        </group>
      ))}
      <DropZone
        id="supply"
        position={plus(layout.supply(2), [0, 0, 0])}
        size={[CARD_WIDTH * 3.4, CARD_HEIGHT]}
        glow={{ position: plus(layout.supply(1), [0, 0.3, 0]), size: [CARD_WIDTH * layout.supplyScale * 3.4, CARD_HEIGHT * layout.supplyScale + 0.1] }}
        label="Trade"
        accepts={(item) => trading && item.kind === "card" && typeof item.data === "string"}
        onDrop={(item) => {
          setOpen({ kind: "deal", start: { swap: giving(item.data as Good), to: null } });
          return false;
        }}
      />
      <Pile count={view.deck} position={layout.deck} scale={0.6} back={CARD_BACK} topId="deck" {...(buying && { kind: "buy", grab: true })} />
      <Label text={`Cards: ${view.deck}`} note="Buy one for wool, grain and stone. Most are guards, and the others bring roads, goods or a secret point." width={1.3} height={0.26} position={plus(layout.deck, [-0.05, 0.02, 0.68])} />

      {(["road", "guard"] as const).map((award, i) => {
        const holder = award === "road" ? view.longestRoad : view.biggestGuard;
        const small = !!holder && holder !== me;
        const at = !holder ? layout.award(i) : holder === me ? layout.ownAward(i) : plus(placeOf(props, layout, holder), inSeat.award(i));
        return (
          <Token key={`${award} ${small}`} id={`award-${award}`} kind="toy" position={at} seconds={1} sound="chime" solid={{ radius: small ? 0.2 : 0.27, height: 0.06 }}>
            <Disc radius={small ? 0.2 : 0.27} height={0.06} color={AWARDS[award].color} face={awardFace(award)} />
          </Token>
        );
      })}

      {me && mine && <Nameplate player={{ ...player(me), isMe: false }} active={isActing(view, me)} stats={statsOf(view.seats[me]!, view.goal)} {...layout.name} />}
      {me && mine && left && PLATES.map((what, i) => {
        const able = must === what || canMake(props, what);
        const count = what === "card" ? view.deck : left[what];
        const at = layout.plate(i);
        return (
          <group key={what}>
            <Slab size={PLATE_SIZE} thickness={0.05} radius={0.08} color="#c8ae78" face={plateFace(what, count, able)} position={at} solid />
            {what === "card" ? (
              count > 0 && <CardThing id="plate-card" position={plus(at, [0, 0.08, -0.02])} rotation={FACE_DOWN} scale={0.42} back={CARD_BACK} {...(able && { kind: "buy", grab: true })} />
            ) : (
              count > 0 && (
                <Token key={count} id={`plate-${what}`} kind={able ? "piece" : "toy"} data={what} position={plus(at, [0, 0.055, 0.06])} solid={solidOf(what, what === "town" ? 1.3 : 1.55)} {...(able && { onTap: () => place(placing === what ? null : what) })}>
                  <Coloured what={what} owner={player(me)} scale={what === "town" ? 1.3 : 1.55} />
                </Token>
              )
            )}
          </group>
        );
      })}

      {others.map((id) => (
        <Seat key={id} {...props} id={id} info={player(id)} place={placeOf(props, layout, id)} layout={layout} />
      ))}

      {me && mine && (
        <Hand
          back={GOODS_BACK}
          cards={[...goodCards(me, mine.goods!, origin), ...secretCards(me, mine.cards!)]}
          onTap={({ id, data }) => look(typeof data === "string" ? { id, good: data as Good } : { id, ...(data as { card: Card }) })}
          accepts={(item) => buying && item.kind === "buy"}
          onDrop={() => {
            askToBuy();
            return false;
          }}
        />
      )}
    </>
  );
}

/** Lights up the tiles that have just made something. */
function Rolled({ view }: { view: View }) {
  const [on, setOn] = useState(false);
  const { rolls, dice, tiles, size, bandit } = view;
  const [seen] = useState(rolls);
  useEffect(() => {
    setOn(false);
    if (rolls === seen) return;
    // Once the dice lie still.
    const timers = [setTimeout(() => setOn(true), 900), setTimeout(() => setOn(false), 3600)];
    return () => timers.forEach(clearTimeout);
  }, [rolls]);
  if (!on || !dice) return null;
  const { places, radius } = islandOf(size);
  return tiles.map(({ number }, i) => number === dice[0] + dice[1] && i !== bandit && <HexGlow key={i} radius={radius * 0.95} position={plus(places[i]!, [0, TILE_HEIGHT, 0])} />);
}

const Coloured = ({ what, owner, scale }: { what: Piece; owner: PlayerInfo; scale: number }) => <Model what={what} color={useColor(owner.color)} scale={scale} />;

/** A piece on the board. It is only a toy. */
function Built({ id, what, owner, scale, position, rotation = [0, 0, 0], from }: { id: string; what: Piece; owner: PlayerInfo; scale: number; position: Vec3; rotation?: Vec3; from?: Vec3 }) {
  return (
    <Token id={id} kind="toy" position={position} turn={rotation[1]} {...(from && { from })} seconds={0.75} solid={solidOf(what, scale)}>
      <Coloured what={what} owner={owner} scale={scale} />
    </Token>
  );
}

/** Points, guards played and the longest road of somebody. */
const statsOf = ({ points, guards, road }: View["seats"][string], goal?: number) => [
  { icon: faStar, value: goal ? `${points}/${goal}` : points },
  { icon: faShieldHalved, value: guards },
  { icon: faRoad, value: road },
];
const NAME_SIZE: [number, number] = [2.66, 0.34];

/** Whether the game waits for this player. */
const isActing = ({ phase, actor, founding }: View, id: string) =>
  phase.name === "start" ? phase.rolling.includes(id) && !phase.throws[id] : phase.name === "found" ? founding[0] === id : phase.name === "discard" ? id in phase.owes : phase.name !== "over" && actor === id;

/** Another player's place: their cards, points and awards, and what they say to an offer. */
function Seat({ view, id, info, place, layout, me }: Props & { id: string; info: PlayerInfo; place: Vec3; layout: Layout }) {
  const seat = view.seats[id]!;
  const at = (offset: Vec3) => plus(place, offset);
  const { phase } = view;
  const thrown = phase.name === "start" ? phase.throws[id] : undefined;
  const acting = isActing(view, id);
  const idea = view.ideas[id];
  const offering = id === view.actor && id !== me ? view.offer : null;
  // What they say to a trade comes first, then to this player's own offer.
  const reply = view.replies[id] ?? (me && !view.offer ? view.ideas[me]?.replies[id] : undefined);
  const says = reply
    ? { yes: "Yes!", no: "No", ask: "What for?", refused: "Turned down", deal: reply.kind === "deal" ? `${dealText(reply.give, reply.want)}?` : "" }[reply.kind]
    : thrown ? `Threw ${thrown[0] + thrown[1]}`
    : view.busy.includes(id) ? "Thinking of a deal…"
    : idea ? hintText(idea.give, idea.want).replace(/^./, (first) => first.toUpperCase())
    : null;
  const gap = (from: (i: number, count: number) => Vec3, count: number) => from(1, count)[0] - from(0, count)[0];
  const [goods, secrets] = [seat.count, seat.cardCount];
  return (
    <>
      <Slab size={[SEAT.width, SEAT.depth]} thickness={0.025} radius={0.14} color={acting ? "#6a6250" : WOOD} position={place} />
      <Nameplate player={info} active={acting} stats={statsOf(seat)} area={placeArea(place, SEAT)} size={NAME_SIZE} position={at(inSeat.name)} />
      <OtherHand
        player={id}
        count={goods}
        cards={me === null && seat.goods ? goodCards(id, seat.goods) : null}
        back={GOODS_BACK}
        position={at(inSeat.card(0, goods))}
        spacing={gap(inSeat.card, goods)}
        scale={inSeat.cardScale}
        arriving={{ from: layout.supply(2) }}
      />
      <OtherHand
        player={`${id} secret`}
        count={secrets}
        cards={me === null || view.phase.name === "over" ? seat.cards && secretCards(id, seat.cards) : null}
        back={CARD_BACK}
        position={at(inSeat.secret(0, secrets))}
        spacing={gap(inSeat.secret, secrets)}
        scale={inSeat.cardScale}
        arriving={{ from: "deck" }}
      />
      {goods > 0 && <Label text={`${goods}`} width={0.42} height={0.24} color={INK} background={PAPER} position={at([0.32, 0.03, 0.47])} />}
      {says && !offering && (
        <Label text={says} width={Math.min(SEAT.width, 0.6 + says.length * 0.12)} height={0.34} radius={0.17} color={INK} background={reply?.kind === "yes" ? "#bfe8a8" : reply?.kind === "no" ? "#e9b3a8" : "#ffe28a"} position={at([0, 0.3, 0.42])} />
      )}
      {offering && (
        <Label text={`${dealText(offering.give, offering.want)}?`} width={SEAT.width} height={0.36} radius={0.18} color={INK} background="#ffe28a" position={at([0, 0.3, 0.42])} />
      )}
    </>
  );
}
