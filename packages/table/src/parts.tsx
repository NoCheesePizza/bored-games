import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { CuboidCollider, CylinderCollider, RigidBody } from "@react-three/rapier";
import { createContext, useContext, useMemo } from "react";
import { ExtrudeGeometry, LatheGeometry, Shape, ShapeGeometry, Vector2, type BufferGeometry } from "three";
import { Finish, FinishContext, SURFACES, type Surface } from "./finish.js";
import { LightContext } from "./light.js";
import { printIcon, printText, textWidth, useFace, type Face } from "./face.js";
import { NoteSpot } from "./Note.js";
import type { Vec3 } from "./pose.js";

/** Card size in table units. */
export const CARD_WIDTH = 1.26;
export const CARD_HEIGHT = 1.76;
export const CARD_THICKNESS = 0.024;
export const CARD_RADIUS = 0.1;
export const CardWidthContext = createContext(CARD_WIDTH);
/** How wide this table's cards are. */
export const useCardWidth = () => useContext(CardWidthContext);

const geometries = new Map<string, BufferGeometry>();
function once(key: string, make: () => BufferGeometry): BufferGeometry {
  if (!geometries.has(key)) geometries.set(key, make());
  return geometries.get(key)!;
}

function roundedShape(width: number, height: number, radius: number): Shape {
  const [x, y] = [width / 2, height / 2];
  const r = Math.min(radius, x, y);
  return new Shape()
    .moveTo(-x + r, -y).lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r)
    .lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y)
    .lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r)
    .lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
}

/** A rounded rectangle lying flat, facing up, with its picture stretched over it. */
export const flat = (width: number, height: number, radius: number) =>
  once(`flat ${width} ${height} ${radius}`, () => {
    const geometry = new ShapeGeometry(roundedShape(width, height, radius), 6);
    const [at, uv] = [geometry.attributes.position!, geometry.attributes.uv!];
    for (let i = 0; i < at.count; ++i) uv.setXY(i, at.getX(i) / width + 0.5, at.getY(i) / height + 0.5);
    return geometry.rotateX(-Math.PI / 2);
  });

/** Only the rim of a rounded rectangle, lying flat. `size` is measured on the outside. */
export const rim = ([width, height]: [number, number], radius: number, thickness: number) =>
  once(`rim ${width} ${height} ${radius} ${thickness}`, () => {
    const shape = roundedShape(width, height, radius);
    shape.holes.push(roundedShape(width - thickness * 2, height - thickness * 2, radius - thickness));
    return new ShapeGeometry(shape, 6).rotateX(-Math.PI / 2);
  });

const block = (width: number, height: number, thickness: number, radius: number) =>
  once(`block ${width} ${height} ${thickness} ${radius}`, () =>
    new ExtrudeGeometry(roundedShape(width, height, radius), {
      depth: thickness,
      bevelEnabled: false,
      curveSegments: 6,
    }).rotateX(-Math.PI / 2),
  );

function Printed({ face, width, height, radius, y, down = false, glow, surface }: {
  face: Face; width: number; height: number; radius: number; y: number; down?: boolean; glow?: number | undefined; surface?: Surface | undefined;
}) {
  const map = useFace(face, width / height);
  const { print } = useContext(LightContext);
  const own = glow ?? print;
  return (
    <mesh geometry={flat(width, height, radius)} position={[0, y, 0]} rotation={[0, 0, down ? Math.PI : 0]} receiveShadow>
      {/* A new material, as one that is already in use ignores a new emissiveMap. */}
      <meshStandardMaterial key={`${own > 0}`} map={map} roughness={surface?.roughness ?? 0.75} metalness={surface?.metalness ?? 0} {...(own > 0 && { emissive: "#ffffff", emissiveMap: map, emissiveIntensity: own })} />
    </mesh>
  );
}

export interface SlabProps {
  /** Left to right, and near to far. */
  size: [width: number, height: number];
  thickness?: number;
  radius?: number;
  color?: string;
  /** Printed on top. */
  face?: Face;
  /** Printed underneath. */
  back?: Face;
  position?: Vec3;
  /** Whether it casts a shadow. */
  shadow?: boolean;
  /** Whether pieces bump into it and can land on it. */
  solid?: boolean;
  /** How much its print shines by itself, from 0 to 1. Usually the table's `light` decides. */
  glow?: number;
  /** How its print reflects light. */
  surface?: Surface;
}

/** A flat piece with rounded corners: a tile, a board, a plank, a name plate. */
export function Slab({ size: [w, h], thickness = 0.06, radius = 0.08, color = "#e9dcbe", face, back, position = [0, 0, 0], shadow = true, solid = false, glow, surface }: SlabProps) {
  return (
    <group position={position}>
      {solid && <Block size={[w, h]} height={thickness} />}
      <mesh geometry={block(w, h, thickness, radius)} castShadow={shadow} receiveShadow>
        <meshStandardMaterial color={color} roughness={0.8} />
      </mesh>
      {face && <Printed face={face} width={w} height={h} radius={radius} y={thickness + 0.002} glow={glow} surface={surface} />}
      {back && <Printed face={back} width={w} height={h} radius={radius} y={-0.002} down glow={glow} surface={surface} />}
    </group>
  );
}

/** A thin sheet of any outline, such as a torn map or a cloth. It is see-through where its `face` draws nothing. */
export function Sheet({ size: [width, height], face, position }: { size: [width: number, height: number]; face: Face; position: Vec3 }) {
  const map = useFace(face, width / height);
  const { print } = useContext(LightContext);
  return (
    <mesh geometry={flat(width, height, 0)} position={position} receiveShadow>
      <meshStandardMaterial key={`${print > 0}`} map={map} roughness={0.85} transparent depthWrite={false} {...(print > 0 && { emissive: "#ffffff", emissiveMap: map, emissiveIntensity: print })} />
    </mesh>
  );
}

/** Something unseen that pieces bump into and can land on. */
export function Block({ size: [w, h], height, position: [x, y, z] = [0, 0, 0] }: { size: [number, number]; height: number; position?: Vec3 }) {
  return (
    // A new one for each size, since solid shapes cannot be resized.
    <RigidBody key={[w, h, height, x, y, z].join()} type="fixed" colliders={false} position={[x, y + height / 2, z]}>
      <CuboidCollider args={[w / 2, height / 2, h / 2]} />
    </RigidBody>
  );
}

export const plainBack: Face = {
  key: "plain back",
  draw: (c, w, h) => {
    c.fillStyle = "#1f3a34";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "rgba(232,194,90,.35)";
    c.lineWidth = w * 0.012;
    for (let i = -h; i < w + h; i += w * 0.09) {
      c.beginPath();
      c.moveTo(i, 0);
      c.lineTo(i + h, h);
      c.moveTo(i, 0);
      c.lineTo(i - h, h);
      c.stroke();
    }
    c.strokeStyle = "#c9a227";
    c.lineWidth = w * 0.05;
    c.strokeRect(w * 0.06, w * 0.06, w * 0.88, h - w * 0.12);
  },
};

/** The body of a playing card. Put it in a Thing, or use CardThing. */
export function CardBody({ face = plainBack, back = plainBack, shadow = true }: {
  face?: Face | undefined; back?: Face | undefined; shadow?: boolean | undefined;
}) {
  const { cards } = useContext(LightContext);
  const surface = SURFACES[useContext(FinishContext)];
  const width = useCardWidth();
  const over = { geometry: flat(width, CARD_HEIGHT, CARD_RADIUS), shape: width / CARD_HEIGHT };
  return (
    <>
      <Slab glow={cards} surface={surface} size={[width, CARD_HEIGHT]} thickness={CARD_THICKNESS} radius={CARD_RADIUS} color="#d8c9a4" face={face} back={back} shadow={shadow} />
      <Finish {...over} y={CARD_THICKNESS + 0.0035} />
      <Finish {...over} y={-0.0035} down />
    </>
  );
}

export interface DiscProps {
  radius: number;
  height?: number;
  color: string;
  face?: Face;
  position?: Vec3;
  /** Pieces can stand on it. */
  solid?: boolean;
}

/** Something round and flat: a coin, a stepping stone, a counter. */
export function Disc({ radius, height = 0.08, color, face, position = [0, 0, 0], solid = false }: DiscProps) {
  const body = (
    <group position={solid ? [0, 0, 0] : position}>
      <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[radius * 0.95, radius, height, 28]} />
        <meshStandardMaterial color={color} roughness={0.7} />
      </mesh>
      {face && <Printed face={face} width={radius * 1.8} height={radius * 1.8} radius={radius * 0.9} y={height + 0.002} />}
    </group>
  );
  if (!solid) return body;
  return (
    <RigidBody type="fixed" colliders={false} position={position}>
      <CylinderCollider args={[height / 2, radius]} position={[0, height / 2, 0]} />
      {body}
    </RigidBody>
  );
}

/** A round token with an icon on it, for something that is true or false, such as who is ready. */
export function Badge({ icon, color, size = 0.4, position }: { icon: IconDefinition; color: string; size?: number; position: Vec3 }) {
  const face: Face = {
    key: `badge ${icon.iconName} ${color}`,
    pixels: 128,
    draw: (c, w, h) => {
      c.fillStyle = color;
      c.fillRect(0, 0, w, h);
      printIcon(c, icon, { x: w / 2, y: h / 2, size: w * 0.58, color: "#1d1712" });
    },
  };
  return <Disc radius={size / 2} height={0.09} color={color} face={face} position={position} />;
}

/** How large letters are on a label, and the most room they take. */
const LETTERS = 0.7;
const FILL = 0.92;
const TAG_THICKNESS = 0.08;
/** The question mark after the words, compared to the height of the label. */
const MARK = { gap: 0.52, radius: 0.29 };

/** Words lying on the table. With a `note`, a small question mark after them opens it, for players who do not know what is there. */
export function Label({ text, width, height = width / 4, color = "#ece0bd", position, background, font, radius = 0.06, note, tag }: {
  text: string; radius?: number; width: number; height?: number; color?: string; position: Vec3; background?: string; font?: string; note?: string | undefined;
  /** The colour of a small piece of card or wood that the words are written on. It is only as wide as they are. */
  tag?: string;
}) {
  // The words and the mark are in the middle together, and never need more than the width.
  const tail = note ? height * (MARK.gap + MARK.radius) : 0;
  const maxWidth = width * FILL - tail;
  const face: Face = {
    key: `label ${text} ${color} ${background} ${font} ${!!note}`,
    draw: (c, w, h) => {
      if (background) {
        c.fillStyle = background;
        c.fillRect(0, 0, w, h);
      }
      const middle = w / 2 - ((tail / width) * w) / 2;
      const wide = printText(c, text, { x: middle, y: h / 2, size: h * LETTERS, maxWidth: (maxWidth / width) * w, color, ...(font && { font }) });
      if (!note) return;
      const x = middle + wide / 2 + h * MARK.gap;
      c.globalAlpha = 0.6;
      c.strokeStyle = color;
      c.lineWidth = h * 0.05;
      c.beginPath();
      c.arc(x, h / 2, h * MARK.radius, 0, Math.PI * 2);
      c.stroke();
      printText(c, "?", { x, y: h / 2, size: h * 0.42, maxWidth: h, color, font: "system-ui, sans-serif" });
      c.globalAlpha = 1;
    },
  };
  const map = useFace(face, width / height);
  const words = note || tag ? textWidth(text, { size: height * LETTERS, maxWidth, font }) : 0;
  const lift = tag ? TAG_THICKNESS + 0.004 : 0;
  return (
    <>
      {tag && <Slab size={[words + tail + height * 0.55, height * 1.12]} thickness={TAG_THICKNESS} radius={radius} color={tag} position={[position[0], Math.max(0, position[1] - 0.02), position[2]]} />}
      <mesh geometry={flat(width, height, radius)} position={[position[0], position[1] + lift, position[2]]}>
        <meshBasicMaterial map={map} transparent />
      </mesh>
      {note && (
        <NoteSpot
          // Without the number that may be in it.
          title={text.split(":")[0]!}
          text={note}
          size={[words + tail + height * 0.3, height * 1.5]}
          position={[position[0], position[1] + lift + 0.005, position[2]]}
          mark={words / 2 + height * MARK.gap - tail / 2}
        />
      )}
    </>
  );
}

/** A standing playing piece, about one unit tall. Put it in a Piece. */
export function Pawn({ color, ring }: { color: string; ring?: string }) {
  const geometry = useMemo(
    () =>
      once("pawn", () => {
        const outline: [number, number][] = [
          [0, 0], [0.29, 0], [0.3, 0.07], [0.25, 0.14], [0.17, 0.24], [0.13, 0.42], [0.12, 0.54],
          [0.19, 0.58], [0.14, 0.63], [0.2, 0.74], [0.19, 0.85], [0.11, 0.94], [0, 0.97],
        ];
        return new LatheGeometry(outline.map(([x, y]) => new Vector2(x, y)), 24);
      }),
    [],
  );
  return (
    <group>
      <mesh geometry={geometry} castShadow>
        <meshStandardMaterial color={color} roughness={0.35} metalness={0.05} />
      </mesh>
      {ring && (
        <mesh position={[0, 0.6, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[0.2, 0.055, 10, 28]} />
          <meshStandardMaterial color={ring} roughness={0.25} metalness={0.6} />
        </mesh>
      )}
    </group>
  );
}

