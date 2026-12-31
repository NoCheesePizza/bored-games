import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import { Euler, Quaternion, Vector3, type PerspectiveCamera } from "three";
import type { Face } from "./face.js";
import { handIndex, handLayout, keepOrder, moveTo } from "./layout.js";
import { CARD_HEIGHT, CARD_THICKNESS, Block, CardBody, Label, Slab, useCardWidth } from "./parts.js";
import { FACE_DOWN, type Pose, type Vec3 } from "./pose.js";
import { useTable, useTableState, type Item, type Pointer, type Verdict } from "./store.js";
import { Thing, type ThingProps } from "./Thing.js";

export interface CardThingProps extends Omit<ThingProps, "children"> {
  face?: Face;
  back?: Face;
  shadow?: boolean;
  /** A few letters on a tag at the left edge, for when other cards cover the rest. */
  tag?: { text: string; width: number };
}

/** One card on the table. */
export function CardThing({ face, back, shadow, tag, kind = "card", ...thing }: CardThingProps) {
  const cardWidth = useCardWidth();
  return (
    <Thing kind={kind} sound="card" {...thing}>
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
}

const DISTANCE = 3;

/**
 * The player's cards, fanned along the bottom of the screen. They can be dragged around to sort
 * them, or onto any drop zone that accepts them.
 */
export function Hand({ cards, back, kind = "card", accepts, onDrop }: HandProps) {
  const table = useTable();
  const { active, dragging } = useTableState();
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const cardWidth = useCardWidth();
  const [order, setOrder] = useState<string[]>([]);
  const ids = keepOrder(order, cards.map((c) => c.id));
  const layout = handLayout(size.width, size.height, ids.length, cardWidth / CARD_HEIGHT);

  /** How much of a card the next one leaves in view. */
  const showing = (layout.spacing / layout.cardHeight) * CARD_HEIGHT;

  /** Screen pixels to a pose in front of the camera. */
  const inFront = useMemo(() => {
    return (x: number, y: number, angle: number, depth = 0): Pose => {
      const distance = DISTANCE - depth;
      const unit = (2 * distance * Math.tan((camera.fov * Math.PI) / 360)) / size.height;
      const local = new Vector3((x - size.width / 2) * unit, (size.height / 2 - y) * unit, -distance);
      return {
        position: local.applyQuaternion(camera.quaternion).add(camera.position),
        quaternion: camera.quaternion
          .clone()
          .multiply(new Quaternion().setFromEuler(new Euler(0, 0, angle)))
          .multiply(new Quaternion().setFromEuler(new Euler(Math.PI / 2, 0, 0))),
        scale: (layout.cardHeight * unit) / CARD_HEIGHT,
      };
    };
  }, [camera, size, layout.cardHeight]);

  useEffect(() => {
    table.hand = { height: layout.height, poseAt: ({ x, y }) => inFront(x, y, 0, 0.3) };
    return () => void (table.hand = null);
  }, [table, layout.height, inFront]);
  // The camera keeps the table clear of the hand.
  useEffect(() => table.refit(), [table, layout.height]);

  useEffect(() => {
    if (!accepts || !onDrop) return;
    table.zones.set("hand", {
      id: "hand",
      accepts,
      onDrop,
      reach: (pointer) => (table.inHand(pointer) ? 0 : null),
      restingPose: () => inFront(size.width - layout.spacing, size.height - layout.cardHeight / 2, 0),
    });
    return () => void table.zones.delete("hand");
  });

  const sort = (id: string) => (pointer: Pointer) => {
    if (!table.inHand(pointer)) return;
    const index = handIndex(pointer.x, size.width, ids.length, layout.spacing);
    if (ids.indexOf(id) !== index) setOrder(moveTo(ids, id, index));
  };

  return ids.map((id, i) => {
    const card = cards.find((c) => c.id === id)!;
    const side = i - (ids.length - 1) / 2;
    const picked = active?.id === id && !dragging;
    const lift = picked ? layout.cardHeight * 0.22 : 0;
    const drop = Math.abs(side) ** 1.6 * layout.cardHeight * 0.006;
    return (
      <CardThing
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
        // The hand floats in front of the camera, so its shadow would fall somewhere odd.
        shadow={active?.id === id && dragging}
        grab
        onMove={sort(id)}
        poseKey={[i, ids.length, picked, size.width, size.height].join()}
        pose={() =>
          inFront(
            size.width / 2 + side * layout.spacing,
            size.height - layout.cardHeight * 0.5 + drop - lift,
            -side * 0.018,
            i * 0.02,
          )
        }
      />
    );
  });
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
export function Pile({ count, position: [x, y, z], scale = 1, top, topId = "pile", back, kind = "pile", data, grab = false, toy = false, onTap, from }: PileProps) {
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
