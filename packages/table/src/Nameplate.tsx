import { faBinoculars, faPlugCircleXmark, faRobot, faUser, type IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { useColor, type PlayerInfo } from "@bored/ui";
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
  /** Their part of the table. Tapping the name looks at it, which the binoculars on it show. */
  area?: Area;
  size?: [width: number, height: number];
  position: Vec3;
}

const FONT = "ui-rounded, 'Segoe UI', system-ui, sans-serif";
const INK = "#1d1712";
const RADIUS = 0.08;
const RIM = 0.055;
const [BASE, INLAY] = [0.05, 0.03];
const [DARK_WOOD, BRASS] = ["#3a2618", "#e9c15c"];

/** A player's name on a painted wooden plaque on the table, framed in brass while it is their turn, with whether they are a bot or offline. */
export function Nameplate({ player, stats = [], active = false, area, size: [width, height] = [2.6, 0.5], position }: NameplateProps) {
  const table = useTable();
  const color = useColor(player.color);
  const marks = [...(player.isMe ? [faUser] : []), ...(player.bot ? [faRobot] : []), ...(player.connected ? [] : [faPlugCircleXmark]), ...(area ? [faBinoculars] : [])];
  const { name } = player;
  const face: Face = {
    key: ["nameplate", name, color, player.isMe, player.bot, player.connected, !!area, ...stats.flatMap(({ icon, value }) => [icon.iconName, value])].join(" "),
    pixels: Math.round(width * 150),
    draw: (c, w, h) => {
      c.fillStyle = color;
      c.fillRect(0, 0, w, h);
      paintWood(c, w, h);
      c.textBaseline = "middle";
      c.textAlign = "left";
      c.fillStyle = INK;
      // If there is not enough room, everything gets smaller, and not just the name.
      c.font = `800 ${h * 0.66}px ${FONT}`;
      const wanted = h * 0.16 * (6 + marks.length + stats.length * 3) + h * 0.58 * (marks.length + stats.length)
        + c.measureText([name, ...stats.map(({ value }) => value)].join("")).width;
      const scale = h * Math.min(1, Math.max(0.7, w / wanted));
      const [text, icon, gap] = [scale * 0.66, scale * 0.58, scale * 0.16];
      // From the right: the numbers, and then whatever room is left is for the name.
      let right = w - gap * 1.6;
      for (const stat of stats.toReversed()) {
        c.font = `800 ${text}px ${FONT}`;
        right -= c.measureText(`${stat.value}`).width;
        c.fillText(`${stat.value}`, right, h * 0.54);
        right -= icon / 2 + gap;
        printIcon(c, stat.icon, { x: right, y: h / 2, size: icon, color: INK });
        right -= icon / 2 + gap * 2;
      }
      const room = right - gap * 2 - marks.length * (icon + gap);
      c.font = `800 ${text}px ${FONT}`;
      const fitted = Math.min(text, (text * room) / c.measureText(name).width);
      c.font = `800 ${fitted}px ${FONT}`;
      c.fillText(name, gap * 2, h * 0.54);
      let x = gap * 3 + c.measureText(name).width + icon / 2;
      for (const mark of marks) {
        printIcon(c, mark, { x, y: h / 2, size: icon, color: INK });
        x += icon + gap;
      }
    },
  };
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
      <Slab size={[width, height]} thickness={BASE} radius={RADIUS} color={active ? BRASS : DARK_WOOD} />
      <Slab size={[width - RIM * 2, height - RIM * 2]} thickness={INLAY} radius={RADIUS * 0.7} color={color} face={face} glow={player.connected ? 0.42 : 0.1} position={[0, BASE, 0]} shadow={false} />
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
