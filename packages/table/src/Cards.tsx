import { useLessonFocus, usePrefs, type DrawSpeed } from "@bored/ui";
import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { Vector3, type PerspectiveCamera } from "three";
import type { Face } from "./face.js";
import { cardUnder, handIndex, handLayout, keepInside, keepOrder, moveTo, readingHeight } from "./layout.js";
import { CARD_HEIGHT, CARD_THICKNESS, Block, CardBody, Label, Slab, useCardWidth } from "./parts.js";
import { FACE_DOWN, facing, makePose, type Pose, type Vec3 } from "./pose.js";
import { useHovered, useTable, useTableState, type Item, type Pointer, type Verdict } from "./store.js";
import { Thing, type ThingProps } from "./Thing.js";

/** How long a card takes from the deck to where it goes, slow enough to be exciting. Each player can change the speed in their settings. */
export const DRAW_SECONDS = 0.7;
const PACE: Record<DrawSpeed, number> = { slow: 1.8, normal: 1, fast: 0.45 };
/** Cards that are drawn together come one by one, this far apart, but all within the longest time. */
const ONE_BY_ONE = 0.35;
const LONGEST_DEAL = 1.6;
/** How long the card with this place among `count` new ones waits before it sets off. */
export const drawWait = (index: number, count: number): number => index * Math.min(ONE_BY_ONE, LONGEST_DEAL / Math.max(1, count - 1));

/** New cards, and how long each has to wait for the ones before it. */
function useDealt(ids: readonly string[]): (id: string) => number {
  const waits = useRef(new Map<string, number>());
  const fresh = ids.filter((id) => !waits.current.has(id));
  fresh.forEach((id, i) => waits.current.set(id, drawWait(i, fresh.length)));
  // So that a card that comes back later counts as new again.
  for (const id of waits.current.keys()) if (!ids.includes(id)) waits.current.delete(id);
  return (id) => waits.current.get(id) ?? 0;
}

export interface CardThingProps extends Omit<ThingProps, "children" | "spring" | "shake" | "arrival" | "floats"> {
  /** With `from`: how long it waits there, for cards that are dealt one by one. See `drawWait`. */
  wait?: number;
  face?: Face;
  back?: Face;
  shadow?: boolean;
  /** A few letters on a tag at the left edge, for when other cards cover the rest. */
  tag?: { text: string; width: number };
}

const HOP = 0.22;
const SHAKE = 0.09;

/** The card itself, which does not react to the mouse. */
function PlainCard({ face, back, shadow, tag, wait = 0, kind = "card", ...thing }: CardThingProps & Pick<ThingProps, "spring" | "shake">) {
  const cardWidth = useCardWidth();
  const pace = PACE[usePrefs().drawSpeed];
  return (
    <Thing kind={kind} sound="card" floats arrival={{ seconds: Math.max(DRAW_SECONDS, thing.seconds ?? 0) * pace, wait: wait * pace }} {...thing}>
      <CardBody face={face} back={back} shadow={shadow} />
      {tag && (
        <Label
          text={tag.text}
          width={tag.width}
          height={0.36}
          color="#fff"
          background="#3a3f42"
          font="ui-rounded, 'Segoe UI', system-ui, sans-serif"
          position={[(tag.width - cardWidth) / 2 + 0.02, CARD_THICKNESS + 0.01, 0]}
        />
      )}
    </Thing>
  );
}

/**
 * One card on the table. It hops a little under the mouse. A tap shows a card that lies face up from close by, and
 * twirls one that is face down. `onTap` does something else instead.
 */
export function CardThing(card: CardThingProps) {
  const { id, position = [0, 0, 0], rotation = [0, 0, 0], scale = 1 } = card;
  const table = useTable();
  const cardWidth = useCardWidth();
  const hovered = useHovered(id);
  const before = useRef(hovered);
  useEffect(() => void (before.current = hovered), [hovered]);
  const [x, y, z] = position;

  // Its place is what counts, wherever the card has moved to. Otherwise it would slip away from the mouse.
  const place = useRef({ position, rotation, scale, cardWidth });
  place.current = { position, rotation, scale, cardWidth };
  useEffect(() => {
    table.hoverable.set(id, (pointer) => {
      const { position: at, rotation: turned, scale: large, cardWidth: wide } = place.current;
      const point = table.project(pointer, at[1]).sub(new Vector3(...at)).applyQuaternion(makePose(at, turned).quaternion.invert());
      return Math.abs(point.x) <= (wide * large) / 2 && Math.abs(point.z) <= (CARD_HEIGHT * large) / 2 ? at[1] : null;
    });
    return () => void table.hoverable.delete(id);
  }, [table, id]);

  const moving = {
    spring: hovered || before.current,
    shake: { key: hovered ? id : null, strength: SHAKE },
    // It has a sound of its own.
    ...((hovered || before.current) && { sound: undefined }),
  };
  const hidden = !card.face || Math.abs(rotation[2]) > Math.PI / 2;
  const taps = {
    // Any card can be played with.
    toy: card.toy ?? !card.grab,
    ...(hidden && !card.onTap ? { twirls: true } : !card.onTap && (card.toy || !card.grab) && { onTap: () => table.set({ inspected: { id, face: card.face!, ...(card.back && { back: card.back }) } }) }),
  };
  if (!hovered) return <PlainCard {...taps} {...card} {...moving} toy={taps.toy} />;
  return <PlainCard {...taps} {...card} {...moving} toy={taps.toy} position={[x, y + HOP * scale, z]} scale={scale * 1.08} />;
}

/** Tips a card as if the mouse pressed on it. */
function leanTo(mouse: Pointer | null, middle: Pointer, width: number, height: number): [number, number] {
  if (!mouse) return [0, 0];
  const limit = (v: number) => Math.min(1, Math.max(-1, v)) * 0.14;
  return [limit((mouse.y - middle.y) / (height / 2)), limit((mouse.x - middle.x) / (width / 2))];
}

export interface HandCard {
  id: string;
  face: Face;
  data?: unknown;
  /** Shown at the edge of the card while others cover it, for cards with their value in the middle. */
  tag?: string;
  /** Where a new card comes from: a place, or the id of something on the table such as the deck. */
  from?: Vec3 | string;
}

export interface HandProps {
  cards: HandCard[];
  back?: Face;
  kind?: string;
  /** Lets things be dropped into the hand, such as a card being drawn. */
  accepts?: (item: Item) => Verdict;
  onDrop?: (item: Item) => Promise<boolean> | boolean | void;
  /** Shows a card up close with the table's `closeUp`, and buttons to use it. Without it, a tap shows only the card. */
  onTap?: (card: HandCard) => void;
}

/** How far the cards beside the one under the mouse make way, as a share of their width. */
const MAKE_WAY = 0.3;

/**
 * The player's cards, fanned along the bottom of the screen. They can be dragged around to sort
 * them, or onto any drop zone that accepts them. The one under the mouse grows until it can be read.
 */
export function Hand({ cards, back, kind = "card", accepts, onDrop, onTap }: HandProps) {
  const table = useTable();
  const { active, dragging, hovered, inset } = useTableState();
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const cardWidth = useCardWidth();
  const [order, setOrder] = useState<string[]>([]);
  const ids = keepOrder(order, cards.map((c) => c.id));
  const focus = useLessonFocus();
  const waitOf = useDealt(cards.map((c) => c.id));
  const layout = handLayout(size.width, size.height, ids.length, cardWidth / CARD_HEIGHT);
  const bottom = size.height - inset;

  /** How much of a card the next one leaves in view. */
  const showing = (layout.spacing / layout.cardHeight) * CARD_HEIGHT;

  /** Screen pixels to a pose in front of the camera. */
  const inFront = useMemo(() => {
    return (x: number, y: number, angle: number, depth = 0): Pose =>
      facing(camera, size, { x, y, angle, depth, height: layout.cardHeight, unitHeight: CARD_HEIGHT });
  }, [camera, size, layout.cardHeight]);

  useEffect(() => {
    table.hand = {
      height: layout.height,
      poseAt: ({ x, y }) => inFront(x, y, 0, 0.3),
      cardAt: ({ x }) => {
        const index = cardUnder(x, size.width, ids.length, layout.spacing, (layout.cardHeight * cardWidth) / CARD_HEIGHT);
        return index === null ? null : ids[index]!;
      },
      has: (id) => ids.includes(id),
    };
    return () => void (table.hand = null);
  }, [table, layout.height, layout.spacing, inFront, ids.join()]);
  // The camera keeps the table clear of the hand.
  useEffect(() => table.refit(), [table, layout.height]);

  useEffect(() => {
    if (!accepts || !onDrop) return;
    table.zones.set("hand", {
      id: "hand",
      accepts,
      onDrop,
      reach: (pointer) => (table.inHand(pointer) ? 0 : null),
      restingPose: () => inFront(size.width - layout.spacing, bottom - layout.cardHeight / 2, 0),
    });
    return () => void table.zones.delete("hand");
  });

  const sort = (id: string) => (pointer: Pointer) => {
    if (!table.inHand(pointer)) return;
    const index = handIndex(pointer.x, size.width, ids.length, layout.spacing);
    if (ids.indexOf(id) !== index) setOrder(moveTo(ids, id, index));
  };

  const lifted = hovered === null ? -1 : ids.indexOf(hovered);
  const before = useRef(lifted);
  useEffect(() => void (before.current = lifted), [lifted]);
  const flicked = lifted !== before.current;
  const wide = (layout.cardHeight * cardWidth) / CARD_HEIGHT;

  /** The card under the mouse, standing on the tray. */
  const reading = (x: number) => (): Pose => {
    const height = Math.max(readingHeight(bottom), layout.cardHeight * 1.1);
    const width = (height * cardWidth) / CARD_HEIGHT;
    const middle = { x: keepInside(x, width, 6, size.width - 6), y: bottom - height / 2 - 4 };
    return facing(camera, size, { ...middle, height, unitHeight: CARD_HEIGHT, depth: 0.6, lean: leanTo(table.mouse, middle, width, height) });
  };

  return ids.map((id, i) => {
    const card = cards.find((c) => c.id === id)!;
    const side = i - (ids.length - 1) / 2;
    const picked = active?.id === id && !dragging;
    const lift = picked || focus?.includes(id) ? layout.cardHeight * 0.22 : 0;
    const apart = i - lifted;
    const aside = lifted < 0 || apart === 0 ? 0 : (Math.sign(apart) * wide * MAKE_WAY) / Math.abs(apart) ** 1.4;
    const x = size.width / 2 + side * layout.spacing;
    const drop = Math.abs(side) ** 1.6 * layout.cardHeight * 0.006;
    return (
      <PlainCard
        key={id}
        id={id}
        kind={kind}
        data={card.data}
        face={card.face}
        {...(back && { back })}
        {...(card.tag && showing < cardWidth * 0.65 && i < ids.length - 1 && {
          tag: { text: card.tag, width: Math.min(0.36, showing * 0.9) },
        })}
        {...(card.from !== undefined && { from: card.from })}
        wait={waitOf(id)}
        // The hand floats in front of the camera, so its shadow would fall somewhere odd.
        shadow={active?.id === id && dragging}
        grab
        onMove={sort(id)}
        onTap={() => (onTap ? onTap(card) : table.set({ inspected: { id, face: card.face, ...(back && { back }) } }))}
        spring={flicked}
        // Runs along the hand like a riffle.
        shake={{ key: lifted >= 0 && Math.abs(apart) <= 3 ? ids[lifted]! : null, strength: SHAKE / (1 + Math.abs(apart)), delay: Math.abs(apart) * 0.035 }}
        poseKey={[i, ids.length, picked, size.width, bottom, i === lifted ? "read" : aside.toFixed(), lift > 0].join()}
        pose={i === lifted ? reading(x) : () =>
          inFront(
            x + aside,
            bottom - layout.cardHeight * 0.5 + drop - lift,
            -side * 0.018,
            i * 0.02,
          )
        }
      />
    );
  });
}

export interface OtherHandProps {
  /** Whose hand it is, so that every card has an id of its own. */
  player: string;
  /** How many cards they hold. */
  count: number;
  /** The cards themselves, if this player may see them because they are only watching. */
  cards?: HandCard[] | null;
  onTap?: (card: HandCard) => void;
  /** The first card. The others lie to its right. */
  position: Vec3;
  scale?: number;
  /** From one card to the next. */
  spacing?: number;
  back?: Face;
  /** Where a card that they just took comes from, and what is on it if everyone saw it. */
  arriving?: Pick<HandCard, "from"> & { face?: Face };
}

/** Slow enough to see where a card goes. */
const TAKE_SECONDS = 0.9;
const NONE: HandCard[] = [];

/** Another player's cards in a row, face down unless `cards` shows them. New ones slide in, and they stir under the mouse. */
export function OtherHand(props: OtherHandProps) {
  const { cards, onTap, back, arriving, position: [x, y, z], scale = 0.42, spacing = 0.32 } = props;
  const waitOf = useDealt((cards ?? NONE).map((card) => card.id));
  if (!cards) return <HiddenHand {...props} />;
  return cards.map((card, i) => (
    <CardThing
      key={card.id}
      id={card.id}
      data={card.data}
      face={card.face}
      {...(arriving?.from !== undefined && { from: arriving.from })}
      kind="look"
      grab={!!onTap}
      {...(onTap && { onTap: () => onTap(card) })}
      wait={waitOf(card.id)}
      seconds={TAKE_SECONDS}
      position={[x + i * spacing, y + Math.max(0.014, CARD_THICKNESS * scale * 1.2) * i, z]}
      scale={scale}
      {...(back && { back })}
    />
  ));
}

function HiddenHand({ player, count, position: [x, y, z], scale = 0.42, spacing = 0.32, back, arriving }: OtherHandProps) {
  const held = useRef<{ made: number; cards: { id: string; from?: Vec3 | string; face?: Face }[] }>({ made: 0, cards: [] });
  const { cards } = held.current;
  // Nobody knows which one was played, so the last one goes.
  cards.length = Math.min(cards.length, count);
  while (cards.length < count) cards.push({ id: `hand of ${player} ${held.current.made++}`, ...arriving });
  const waitOf = useDealt(cards.map((card) => card.id));
  return cards.map((card, i) => (
    <CardThing
      key={card.id}
      {...card}
      wait={waitOf(card.id)}
      seconds={TAKE_SECONDS}
      position={[x + i * spacing, y + CARD_THICKNESS * scale * (i + 1), z]}
      rotation={FACE_DOWN}
      scale={scale}
      {...(back && { back })}
    />
  ));
}

export interface PileProps {
  /** How many cards are in it, including the top one. */
  count: number;
  position: Vec3;
  scale?: number;
  /** The visible card. Without one, the pile is face down and its top card has the id `topId`. */
  top?: { id: string; face: Face } | null;
  topId?: string;
  back?: Face;
  kind?: string;
  data?: unknown;
  /** Whether the top card can be taken. */
  grab?: boolean;
  /** Lets players fiddle with the top card when it cannot be taken. It goes back by itself. */
  toy?: boolean;
  onTap?: () => void;
  /** Where a newly placed top card comes from, if it was not on the table already. */
  from?: Vec3 | string;
}

/** A stack of cards that gets thinner as it runs out. The top card can be dragged off. */
export function Pile({ count, position: [x, y, z], scale = 1, top, topId = "pile", back, kind = "pile", data, grab = false, toy = !grab, onTap, from }: PileProps) {
  const cardWidth = useCardWidth();
  if (count === 0) return null;
  const under = count - 1;
  const height = under * CARD_THICKNESS * scale;
  const shared = { scale, kind, data, grab, toy, position: [x, y + height, z] as Vec3, ...(back && { back }), ...(grab && onTap && { onTap }) };
  return (
    <>
      <Block size={[cardWidth * scale, CARD_HEIGHT * scale]} height={height + CARD_THICKNESS * scale} position={[x, y, z]} />
      {under > 0 && (
        <Slab
          size={[cardWidth * scale, CARD_HEIGHT * scale]}
          thickness={height}
          radius={0.1}
          color="#cfc09a"
          position={[x, y, z]}
          {...(!top && back && { face: back })}
        />
      )}
      {top ? (
        <CardThing key={top.id} id={top.id} face={top.face} {...(from !== undefined && { from })} {...shared} />
      ) : (
        <CardThing key={topId} id={topId} {...shared} position={[x, y + height + CARD_THICKNESS * scale, z]} rotation={FACE_DOWN} />
      )}
    </>
  );
}
