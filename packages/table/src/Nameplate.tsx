import { faPlugCircleXmark, faRobot, faUser, type IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { useColor, type PlayerInfo } from "@bored/ui";
import { useEffect, useMemo } from "react";
import { ExtrudeGeometry, Shape, Vector2 } from "three";
import { printIcon, type Face } from "./face.js";
import type { Area } from "./layout.js";
import { Slab } from "./parts.js";
import type { Vec3 } from "./pose.js";
import { useTable } from "./store.js";

export interface NameplateProps {
  player: PlayerInfo;
  /** Only what the table does not show already, such as the points so far. */
  stats?: { icon: IconDefinition; value: string | number }[];
  /** It is their turn. */
  active?: boolean;
  /** Their part of the table. Tapping the name looks at it. */
  area?: Area;
  size?: [width: number, height: number];
  position: Vec3;
}

const FONT = "ui-rounded, 'Segoe UI', system-ui, sans-serif";
const INK = "#1d1712";
const [WOOD, BRASS, BONE] = ["#6b4527", "#d9aa45", "#f3e8cd"];
/** How far the tiles lean back, and what holds them. */
const LEAN = 0.55;
const FOOT = 0.03;
const LIP = { thickness: 0.06, height: 0.1 };
const TILE = { thickness: 0.07, radius: 0.05, gap: 0.03 };

/** Letters as high as they fit in a row of things, smaller if they are too wide together. */
function printRow(c: CanvasRenderingContext2D, w: number, h: number, parts: (string | IconDefinition)[], from: "left" | "middle") {
  const gap = h * 0.13;
  const icon = h * 0.56;
  const font = (size: number) => `800 ${size}px ${FONT}`;
  c.font = font(h * 0.66);
  const widths = parts.map((part) => (typeof part === "string" ? c.measureText(part).width : icon));
  const wanted = widths.reduce((a, b) => a + b, 0) + gap * (parts.length + 1);
  const scale = Math.min(1, w / wanted);
  c.font = font(h * 0.66 * scale);
  c.fillStyle = INK;
  c.textAlign = "left";
  c.textBaseline = "middle";
  let x = gap * scale + (from === "middle" ? (w - wanted * scale) / 2 : 0);
  parts.forEach((part, i) => {
    const wide = widths[i]! * scale;
    if (typeof part === "string") c.fillText(part, x, h * 0.54);
    else printIcon(c, part, { x: x + wide / 2, y: h / 2, size: icon * scale, color: INK });
    x += wide + gap * scale;
  });
}

/** A rack of wood with a slope for tiles to lean on, and an edge that stops them from sliding off. */
function Rack({ width, slope, color }: { width: number; slope: number; color: string }) {
  const geometry = useMemo(() => {
    const [run, rise] = [slope * Math.cos(LEAN), slope * Math.sin(LEAN)];
    const side = new Shape([
      [LIP.thickness, 0], [LIP.thickness, LIP.height], [0, LIP.height], [0, FOOT], [-run, FOOT + rise], [-run - 0.05, FOOT + rise], [-run - 0.05, 0],
    ].map(([z, y]) => new Vector2(z, y)));
    return new ExtrudeGeometry(side, { depth: width, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 })
      .rotateY(-Math.PI / 2)
      .translate(width / 2, 0, 0);
  }, [width, slope]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial color={color} roughness={color === BRASS ? 0.35 : 0.7} metalness={color === BRASS ? 0.55 : 0} />
    </mesh>
  );
}

/**
 * A wooden rack with tiles leaning on it: one painted in a player's colour with their name, and whether they are a bot
 * or offline, and one of bone for each of their numbers. The rack is brass while it is their turn.
 */
export function Nameplate({ player, stats = [], active = false, area, size: [width, height] = [2.6, 0.5], position }: NameplateProps) {
  const table = useTable();
  const color = useColor(player.color);
  const marks = [...(player.isMe ? [faUser] : []), ...(player.bot ? [faRobot] : []), ...(player.connected ? [] : [faPlugCircleXmark])];
  const { name } = player;
  const plate = JSON.stringify([stats.map(({ icon, value }) => [icon.iconName, value]), area]);
  useEffect(() => {
    table.set({ plates: { ...table.getState().plates, [player.id]: { stats, area } } });
    return () => {
      const { [player.id]: _, ...others } = table.getState().plates;
      table.set({ plates: others });
    };
  }, [table, player.id, plate]);
  const inside = width - 0.06;
  // As wide as what is on them, but the name keeps at least two fifths.
  const wanted = stats.map(({ value }) => height * (1.05 + `${value}`.length * 0.38));
  const total = wanted.reduce((a, b) => a + b + TILE.gap, 0);
  const squeeze = Math.min(1, (inside * 0.6) / Math.max(total, 0.01));
  const nameWidth = inside - total * squeeze;
  const glow = player.connected ? 0.42 : 0.1;
  const nameFace: Face = {
    key: ["nameplate", name, color, player.isMe, player.bot, player.connected].join(" "),
    pixels: Math.round(nameWidth * 170),
    draw: (c, w, h) => {
      c.fillStyle = color;
      c.fillRect(0, 0, w, h);
      paintWood(c, w, h);
      printRow(c, w, h, [name, ...marks], "left");
    },
  };
  let left = -inside / 2 + nameWidth;
  const [x, y, z] = position;
  return (
    <group
      position={[x, Math.max(0, y - 0.03), z]}
      {...(area && {
        onClick: (event) => {
          // Dragging the table around is no tap.
          if (event.delta > 8) return;
          event.stopPropagation();
          table.focus(area);
        },
      })}
    >
      <group position={[0, 0, (height * Math.cos(LEAN)) / 2]}>
        <Rack width={width} slope={height} color={active ? BRASS : WOOD} />
        <group position={[0, FOOT, 0]} rotation={[LEAN, 0, 0]}>
          <Slab size={[nameWidth, height]} thickness={TILE.thickness} radius={TILE.radius} color={color} face={nameFace} glow={glow} position={[(nameWidth - inside) / 2, 0, -height / 2]} />
          {stats.map(({ icon, value }, i) => {
            const wide = wanted[i]! * squeeze;
            const middle = left + TILE.gap * squeeze + wide / 2;
            left = middle + wide / 2;
            const face: Face = {
              key: `score ${icon.iconName} ${value} ${wide.toFixed(2)}`,
              pixels: Math.round(wide * 200),
              draw: (c, w, h) => {
                c.fillStyle = BONE;
                c.fillRect(0, 0, w, h);
                printRow(c, w, h, [icon, `${value}`], "middle");
              },
            };
            return <Slab key={icon.iconName} size={[wide, height]} thickness={TILE.thickness} radius={TILE.radius} color="#cdbb90" face={face} glow={glow * 0.7} position={[middle, 0, -height / 2]} />;
          })}
        </group>
      </group>
    </group>
  );
}

/** Long strokes of a brush along the grain, and light on the far edge. */
function paintWood(c: CanvasRenderingContext2D, w: number, h: number) {
  for (let i = 0; i < 16; ++i) {
    const y = ((i * 0.618) % 1) * h;
    c.fillStyle = i % 2 ? "rgba(255,255,255,.09)" : "rgba(40,20,0,.08)";
    c.fillRect(((i * 0.37) % 1) * w * 0.5 - w * 0.1, y, w * (0.45 + ((i * 0.23) % 0.5)), h * 0.035);
  }
  c.fillStyle = "rgba(255,255,255,.28)";
  c.fillRect(0, 0, w, h * 0.05);
  c.fillStyle = "rgba(40,20,0,.25)";
  c.fillRect(0, h * 0.94, w, h * 0.06);
}
