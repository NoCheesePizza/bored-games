import {
  CardThing, cluster, Disc, DropZone, Hand, Label, Lamp, OtherHand, Piece, Pile, Sheet, Slab, Table, Thing, useWide,
  around, CARD_HEIGHT, CARD_THICKNESS, CARD_WIDTH, Highlight, Nameplate, type CardFinish, type CloseUpProps, type LitArea, type Face, type Item, type TableLight, type Vec3,
} from "@bored/table";
import { faBan, faHatCowboy, faPersonHiking, faPlay, faStar, faTrash } from "@fortawesome/free-solid-svg-icons";
import { Button, mention, Tray, useColor, useSoundWhen, type BoardProps, type PlayerInfo } from "@bored/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { makeLayout, type Layout } from "./layout.js";
import { BRASS, cardFace, coinFace, INK, PAINT, PARCHMENT, slotFace, stoneFace, tileFace } from "./look.js";
import { mapFace, planksFace } from "./map.js";
import { City, EXPLORER, ExplorerBody, Flag, LANTERN, Lantern, RopeBridge } from "./models.js";
import {
  COLORS, LAST_STONE, refusal, STONES,
  type Action, type Card, type Color, type Config, type Explorer, type View,
} from "./rules.js";

type Props = BoardProps<View, Action, Config>;

/** A clear night around the table. The lamps do the rest. */
const NIGHT: Partial<TableLight> = {
  above: "#9db2e6",
  below: "#3a2a1c",
  ambient: 0.65,
  sun: { color: "#a9c0ff", intensity: 0.7, from: [-7, 13, 5] },
  background: "#05070c",
  cards: 0.55,
  print: 0.1,
  corners: 0.5,
};
const STONE_TOP = 0.13;
const COLUMN_SCALE = 0.96;
/** Discard piles are smaller than the cards on your paths. */
const DISCARD_SCALE = 0.74;

export default function Board(props: Props) {
  const { view, canAct, act, me, players } = props;
  const others = players.filter((p) => p.id !== me);
  const watching = me === null;
  const [looking, setLooking] = useState<Card | null>(null);
  // Crossing a bridge brings the end closer, and an arrow is a bonus.
  useSoundWhen("chime", view.crossings.length);
  useSoundWhen("chime", canAct && (view.phase.name === "arrow" || view.phase.name === "city"));
  return (
    <Table
      home={(wide) => makeLayout(wide, players.length, watching).home}
      field={(wide) => {
        const layout = makeLayout(wide, players.length, watching);
        return around([layout.home, ...others.map((_, i) => layout.area(i, others.length))], 0.7);
      }}
      tilt={(wide) => (wide ? 0.55 : 0.4)}
      light={NIGHT}
      finish={props.looks.cards as CardFinish}
      color="#2b1b10"
      surface={planksFace}
      {...(watching && { seatOf: (zone: string, player: string, wide: boolean) => {
        const layout = makeLayout(wide, players.length);
        const [kind, color, stone] = zone.split("-") as [string, Color, string?];
        if (kind === "stone") return layout.stone(color, Number(stone));
        if (kind === "discard") return layout.discard(color);
        const seat = view.seats[player];
        if (kind !== "lane" || !seat) return null;
        const count = seat.columns[color].length;
        return columnPlace(layout.areaCentre(others.findIndex((p) => p.id === player), others.length), color, count, count + 1);
      } })}
      tray={<Instructions {...props} />}
      closeUp={looking && closeUpOf({ ...props, card: looking, onClose: () => setLooking(null) })}
    >
      <Everything {...props} others={others} look={setLooking} />
    </Table>
  );
}

/** A card from the hand up close, with buttons to use it. */
function closeUpOf({ view, me, canAct, act, card, onClose }: Props & { card: Card; onClose: () => void }): CloseUpProps {
  const mine = canAct && view.phase.name === "play" && !!me && view.hand.some((c) => c.id === card.id);
  const playable = mine && !refusal(view.seats[me]!.columns[card.color], card, view.descending);
  const use = (type: "play" | "discard") => () => {
    onClose();
    void act({ type, card: card.id });
  };
  return {
    id: card.id,
    face: cardFace(card),
    label: `${card.color} ${card.value}`,
    onClose,
    children: mine && (
      <>
        {playable && (
          <Button kind="primary" icon={faPlay} onClick={use("play")}>
            Play
          </Button>
        )}
        <Button icon={faTrash} onClick={use("discard")}>
          Discard
        </Button>
      </>
    ),
  };
}

/** What somebody did last, in a sentence. */
function lastMove({ view, me, player }: Props): string {
  if (!view.last) return "";
  const { card, played, drew } = view.last;
  const who = view.last.player === me ? "You" : mention(player(view.last.player));
  // Most draw from the deck, which needs no mention.
  const then = !drew || drew === "deck" ? "" : ` and took the top ${drew} discard`;
  return `${who} ${played ? "played" : "discarded"} ${card.color} ${card.value}${then}.`;
}

/** What to do now, or what the others are doing. */
function Instructions(props: Props) {
  const { view, me, act, canAct, result } = props;
  const { phase } = view;
  if (result) return <Tray title="The expeditions are over" text={`${result.reason}.`} />;
  if (!canAct) return <Tray text={lastMove(props)} />;
  switch (phase.name) {
    case "play":
      return <Tray title="Play or discard a card" text={lastMove(props) || "Drag it to its path or a discard pile, or tap it."} />;
    case "start": {
      const waiting = view.explorers.filter((e) => e.owner === me && !e.color);
      const researcher = waiting.find((e) => e.researcher)!;
      const adventurers = waiting.filter((e) => !e.researcher);
      const send = (e: Explorer) => void act({ type: "move", explorer: e.id });
      return (
        <Tray title={`Who goes down the ${phase.color} path?`} text="The researcher counts double, for better or worse.">
          <Button icon={faHatCowboy} onClick={() => send(researcher)}>
            Researcher
          </Button>
          <Button icon={faPersonHiking} onClick={() => send(adventurers[0]!)}>
            {`Adventurer (${adventurers.length} left)`}
          </Button>
        </Tray>
      );
    }
    case "arrow":
    case "city":
      return (
        <Tray
          title={phase.name === "arrow" ? "You found an arrow!" : "You are already in this city"}
          text={`Tap ${phase.name === "arrow" ? "one of your explorers" : "another explorer"} to move it a step.`}
        >
          <Button icon={faBan} onClick={() => void act({ type: "stay" })}>
            Move nobody
          </Button>
        </Tray>
      );
    case "draw":
      return <Tray title="Now draw a card" text={`Tap the deck${COLORS.some((c) => view.discards[c].top) ? " or a discard pile" : ""}.`} />;
  }
}

function Everything(props: Props & { others: PlayerInfo[]; look: (card: Card) => void }) {
  const { view, me, canAct, act, others } = props;
  const layout = makeLayout(useWide(), props.players.length, me === null);
  const { phase } = view;
  const drawing = canAct && phase.name === "draw";
  const turn = view.order[view.turn % view.order.length]!;
  const area = others.findIndex((p) => p.id === turn);
  const [ax, , az] = layout.areaCentre(Math.max(0, area), others.length);
  const seatOf = (id: string): Vec3 => {
    const index = others.findIndex((p) => p.id === id);
    const [x, , z] = layout.areaCentre(Math.max(0, index), others.length);
    return [x, 0.4, z - 1];
  };
  /** Where a card that appears on a discard pile came from: whoever is or was just playing. */
  const lastActor = phase.name === "play" ? view.order.at((view.turn - 1) % view.order.length)! : turn;
  const isDraw = (item: Item) => item.kind === "draw";

  /** Where the player can draw from. Explorers that can move glow by themselves. */
  const lit = (): LitArea[] => {
    if (!canAct || phase.name !== "draw") return [];
    const onTop = ([x, y, z]: Vec3, count: number, scale = 1): LitArea => ({
      position: [x, y + count * CARD_THICKNESS * scale, z],
      size: [CARD_WIDTH * scale + 0.1, CARD_HEIGHT * scale + 0.1],
    });
    return [onTop(layout.deck, view.deck), ...COLORS.filter((c) => view.discards[c].top).map((c) => onTop(layout.discard(c), view.discards[c].count, DISCARD_SCALE))];
  };

  return (
    <>
      <Scenery layout={layout} lastCrossing={view.lastCrossing} playing={me !== null} found={new Set(view.explorers.flatMap((e) => (e.color && e.stone === LAST_STONE ? [e.color] : [])))} />
      <Highlight areas={lit()} />

      {view.tiles.map(({ id, color, stone, tile }) => (
        <Thing key={id} id={id} position={layout.tile(color, stone, 0.11)}>
          <Slab size={[0.56, 0.56]} thickness={0.05} color={PARCHMENT} face={tileFace(tile)} />
        </Thing>
      ))}
      {view.crossings.map((id, i) => (
        <Crossing key={i} position={layout.peg(i, view.lastCrossing)} player={props.player(id)} />
      ))}

      <Explorers {...props} layout={layout} />
      {props.players.map((p, i) => (
        <Nameplate
          key={p.id}
          player={p}
          active={false}
          stats={[{ icon: faStar, value: `${props.result ? view.seats[p.id]!.score.total : view.seats[p.id]!.score.standing}`.replace("-", "\u2212") }]}
          {...(others.includes(p) && { area: layout.area(others.indexOf(p), others.length) })}
          size={layout.points.size}
          position={layout.points.at(i)}
        />
      ))}

      {me && (
        <>
          {COLORS.map((color) => (
            <Lane key={color} color={color} layout={layout} {...props} me={me} />
          ))}
          <Treasure layout={layout} seat={view.seats[me]!} place={layout.treasure} />
        </>
      )}
      {others.map((p, i) => (
        <OtherPlayer key={p.id} player={p} view={view} look={props.look} layout={layout} centre={layout.areaCentre(i, others.length)} />
      ))}

      <Label
        text={`Crossings: ${view.crossings.length}/${view.lastCrossing}`}
        note="An explorer crosses the bridge by stepping onto the 30. Everyone's crossings count. The last one ends the game at once, without picking up what lies there."
        width={2.9}
        height={0.36}
        color={INK}
        tag={PARCHMENT}
        position={layout.crossingsLabel}
      />
      {me && (
        <Label
          text={`Artifacts: ${view.seats[me]!.artifacts.length}`}
          note="The statues you have found. At the end, none costs you 20 points and one costs 15. Two are worth 10, three 15, four 30, and five or more 50."
          width={2.5}
          height={0.36}
          color={INK}
        tag={PARCHMENT}
        position={layout.artifactsLabel}
        />
      )}
      <Label
        text={`Deck: ${view.deck}`}
        note="Draw a card from here, or from a discard pile, to finish your turn. The game ends when the deck runs out."
        width={1.6}
        height={0.36}
        color={INK}
        tag={PARCHMENT}
        position={[layout.deck[0], 0.02, layout.deck[2] + 1.16]}
      />
      <Pile
        count={view.deck}
        position={layout.deck}
        topId="deck"
        kind="draw"
        data={{ from: "deck" }}
        grab={drawing}
        onTap={() => void act({ type: "draw", from: "deck" })}
      />
      {COLORS.map((color) => {
        const { top, count } = view.discards[color];
        return (
          <Pile
            key={color}
            count={count}
            position={layout.discard(color)}
            scale={DISCARD_SCALE}
            top={top && { id: top.id, face: cardFace(top) }}
            kind="draw"
            data={{ from: color }}
            grab={drawing}
            onTap={() => void act({ type: "draw", from: color })}
            {...(lastActor !== me && { from: seatOf(lastActor) })}
          />
        );
      })}

      <Piece id="lantern" kind="lantern" position={turn === me ? layout.lantern : [ax - 2.8, 0.02, az + 0.6]} solid={LANTERN}>
        <Lantern />
      </Piece>

      {me && (
        <Hand
          onTap={(card) => props.look(card.data as Card)}
          cards={view.hand.map((card) => ({ id: card.id, face: cardFace(card), data: card, from: "deck" }))}
          accepts={(item) => drawing && isDraw(item)}
          onDrop={(item) => act({ type: "draw", from: item.data.from })}
        />
      )}
    </>
  );
}

/** Everything that never changes during a game. */
function Scenery({ layout, playing, found, lastCrossing }: { layout: Layout; playing: boolean; lastCrossing: number; found: Set<Color> }) {
  const map = useMemo(() => mapFace(layout), [layout.wide]);
  return (
    <>
      <Sheet size={layout.map.size} position={layout.map.position} face={map} />
      {/* A lamp swinging over the map, out of sight. It throws all the long shadows. */}
      <Lamp position={[layout.map.position[0] - 2, 4.6, layout.map.position[2] - 2]} color="#ffdcb0" intensity={34} distance={19} flicker={0.06} swing={0.7} shadow />
      {COLORS.map((color) => {
        const [dx, , dz] = layout.discard(color);
        return (
          <group key={color}>
            <City color={color} position={layout.city(color)} found={found.has(color)} />
            <RopeBridge position={layout.bridge(color)} across={layout.wide} />
            {STONES.map((points, i) => (
              <Disc
                key={i}
                solid
                radius={i + 1 === LAST_STONE ? 0.56 : 0.49}
                height={STONE_TOP}
                color="#a4977a"
                position={layout.stone(color, i + 1)}
                face={stoneFace(points, color)}
              />
            ))}
            {playing && (
              <Slab
                size={[CARD_WIDTH, CARD_HEIGHT]}
                thickness={0.006}
                radius={0.1}
                color={PAINT[color]}
                position={layout.column(color, 0, 1)}
                face={slotFace(color, "PLAY")}
              />
            )}
            <Slab
              size={[CARD_WIDTH * DISCARD_SCALE + 0.06, CARD_HEIGHT * DISCARD_SCALE + 0.06]}
              thickness={0.006}
              radius={0.1}
              color="#17110d"
              position={[dx, 0, dz]}
              face={slotFace(color, "DISCARD")}
            />
          </group>
        );
      })}
      <Label text="Discard piles" note="Shared by everyone. Put a card here if you do not want to play one. Anyone can draw the top card of a pile." width={2.7} height={0.36} color={INK} tag={PARCHMENT} position={layout.discardLabel} />
      {Array.from({ length: lastCrossing }, (_, i) => (
        <Disc key={i} radius={lastCrossing > 5 ? 0.12 : 0.17} height={0.05} color="#8b8f88" position={layout.peg(i, lastCrossing)} />
      ))}
    </>
  );
}

/** One path from this player's side: the cards they played, and where to put more. */
function Lane({ color, layout, view, me, canAct, act }: Props & { color: Color; layout: Layout; me: string }) {
  const column = view.seats[me]!.columns[color];
  const next = layout.column(color, column.length, column.length + 1);
  const [dx, dy, dz] = layout.discard(color);
  const wrongTime = (): string | null => {
    if (!canAct) return "Wait for your turn";
    if (view.phase.name === "draw") return "Draw a card to finish your turn";
    return view.phase.name === "play" ? null : "Move an explorer first";
  };
  return (
    <>
      {column.map((card, i) => (
        <CardThing
          key={card.id}
          id={card.id}
          face={cardFace(card)}
          position={layout.column(color, i, column.length)}
          scale={COLUMN_SCALE}
        />
      ))}
      <DropZone
        id={`lane-${color}`}
        {...layout.lane(color)}
        label="Play"
        glow={{ position: next, size: [CARD_WIDTH, CARD_HEIGHT] }}
        accepts={(item) => {
          if (item.kind !== "card") return false;
          const card = item.data as Card;
          if (card.color !== color) return `That is a ${card.color} card`;
          return wrongTime() ?? refusal(column, card, view.descending) ?? true;
        }}
        onDrop={(item) => act({ type: "play", card: item.id })}
      />
      <DropZone
        id={`discard-${color}`}
        position={[dx, dy + view.discards[color].count * 0.024, dz]}
        size={[1.6, 1.9]}
        label="Discard"
        glow={{
          position: [dx, dy + view.discards[color].count * 0.024, dz],
          size: [CARD_WIDTH * DISCARD_SCALE + 0.1, CARD_HEIGHT * DISCARD_SCALE + 0.1],
        }}
        accepts={(item) => {
          if (item.kind !== "card") return false;
          if ((item.data as Card).color !== color) return `Only ${color} cards go here`;
          return wrongTime() ?? true;
        }}
        onDrop={(item) => act({ type: "discard", card: item.id })}
      />
    </>
  );
}

const sizeOf = (e: Explorer) => (e.researcher ? 1.02 : 0.78);

function PlayerExplorer({ player, researcher }: { player: PlayerInfo; researcher: boolean }) {
  return <ExplorerBody color={useColor(player.color)} researcher={researcher} />;
}

function Crossing({ position, player }: { position: Vec3; player: PlayerInfo }) {
  return <Flag position={position} color={useColor(player.color)} />;
}

function Explorers({ view, me, canAct, act, player, layout, others }: Props & { layout: Layout; others: PlayerInfo[] }) {
  const { phase } = view;
  /** The stone this explorer could be moved to right now. */
  const goal = (e: Explorer): { color: Color; stone: number } | null => {
    if (!canAct || e.owner !== me) return null;
    if (phase.name === "start") return e.color ? null : { color: phase.color, stone: 1 };
    if (phase.name !== "arrow" && phase.name !== "city") return null;
    return e.color && e.stone < LAST_STONE ? { color: e.color, stone: e.stone + 1 } : null;
  };
  const goals = new Map(view.explorers.flatMap((e) => (goal(e) ? [[JSON.stringify(goal(e)), goal(e)!] as const] : [])));

  const place = (e: Explorer): Vec3 => {
    if (e.color) {
      const here = view.explorers.filter((x) => x.color === e.color && x.stone === e.stone);
      const [dx, dz] = cluster(here.length, here.indexOf(e), here.length > 2 ? 0.36 : 0.27);
      const [x, , z] = layout.stone(e.color, e.stone);
      return [x + dx, STONE_TOP, z + dz];
    }
    const index = view.explorers.filter((x) => x.owner === e.owner).indexOf(e);
    if (e.owner === me) return layout.reserve(index);
    const [x, , z] = layout.areaCentre(others.findIndex((p) => p.id === e.owner), others.length);
    return [x - 2.2 + index * 0.7, 0, z + 1.75];
  };

  return (
    <>
      {[...goals].map(([key, { color, stone }]) => (
        <DropZone
          key={key}
          id={`stone-${color}-${stone}`}
          position={layout.stone(color, stone, STONE_TOP)}
          size={[1.7, 1.7]}
          glow={{ position: layout.stone(color, stone, STONE_TOP), size: [1.15, 1.15] }}
          accepts={(item) => item.kind === "explorer" && JSON.stringify(goal(item.data as Explorer)) === key}
          onDrop={(item) => act({ type: "move", explorer: item.id })}
        />
      ))}
      {view.explorers.map((e) => (
        <Piece
          key={e.id}
          id={e.id}
          kind="explorer"
          data={e}
          position={place(e)}
          highlight={goal(e) !== null}
          solid={{ radius: EXPLORER.radius * sizeOf(e), height: EXPLORER.height * sizeOf(e) }}
          sound="steps"
          {...(goal(e) && { onTap: () => void act({ type: "move", explorer: e.id }) })}
        >
          <group scale={sizeOf(e)}>
            <PlayerExplorer player={player(e.owner)} researcher={e.researcher} />
          </group>
        </Piece>
      ))}
    </>
  );
}

/** Coins and artifacts, in the order they were won. */
function Treasure({ seat, place }: { layout?: Layout; seat: View["seats"][string]; place: (index: number) => Vec3 }) {
  return (
    <>
      {seat.artifacts.map((id, i) => (
        <Thing key={id} id={id} sound="chime" position={place(i)}>
          <Slab size={[0.56, 0.56]} thickness={0.05} color={PARCHMENT} face={tileFace({ kind: "artifact" })} />
        </Thing>
      ))}
      {seat.points.map(({ tile, value }, i) => (
        <Thing sound="coin" key={`${tile} ${i}`} id={`coin ${tile} ${i}`} from={tile} position={place(seat.artifacts.length + i)}>
          <Disc radius={0.32} color={BRASS} face={coinFace(value)} />
        </Thing>
      ))}
    </>
  );
}

/** The pile somebody just took a card from, and the card if it lay face up. */
function drawnFrom(before: View, now: View): { from: string; face?: Face } {
  const pile = COLORS.find((c) => now.discards[c].count < before.discards[c].count);
  const card = pile && before.discards[pile].top;
  return card ? { from: card.id, face: cardFace(card) } : { from: "deck" };
}

/** Where a card lies on another player's side of the table. */
const columnPlace = ([x, , z]: Vec3, color: Color, index: number, count: number): Vec3 => [
  x - 2.3 + COLORS.indexOf(color) * 1.0,
  0.04 + index * 0.02,
  z - 0.6 + index * Math.min(0.3, 1 / Math.max(1, count - 1)),
];

/** Another player's side of the table: their cards, explorers waiting to set off, and treasure. */
function OtherPlayer({ player, view, centre, look, layout }: { player: PlayerInfo; view: View; centre: Vec3; look: (card: Card) => void; layout: Layout }) {
  const [x, , z] = centre;
  const seat = view.seats[player.id]!;
  const color = useColor(player.color);
  const before = useRef(view);
  useEffect(() => void (before.current = view), [view]);
  return (
    <>
      <Slab {...layout.side(centre)} thickness={0.02} radius={0.3} color="#3a2418" />
      <Nameplate player={player} size={[2.4, 0.5]} position={[x - 1.7, 0.04, z - 1.8]} />
      <OtherHand
        {...(seat.hand ? { scale: 0.72, spacing: Math.min(0.9, 5 / Math.max(1, seat.cards - 1)), position: [x - 2.5, 0.03, z - 2.95] as Vec3 } : { position: [x + 0.2, 0.03, z - 1.75] as Vec3 })}
        player={player.id} count={seat.cards} cards={seat.hand?.map((card) => ({ id: card.id, face: cardFace(card), data: card })) ?? null} onTap={(card) => look(card.data as Card)}
        arriving={drawnFrom(before.current, view)} />
      {COLORS.flatMap((path) =>
        seat.columns[path].map((card, i, all) => (
          <CardThing
            key={card.id}
            id={card.id}
            face={cardFace(card)}
            from={[x + 1.5, 0.4, z - 1.75]}
            scale={0.72}
            position={columnPlace(centre, path, i, all.length)}
          />
        )),
      )}
      <Treasure seat={seat} place={(i) => [x + 1.4 + (i % 3) * 0.6, 0.03 + Math.floor(i / 6) * 0.08, z + 1.2 + (Math.floor(i / 3) % 2) * 0.6]} />
    </>
  );
}
