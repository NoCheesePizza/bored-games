import { faEye, faPlugCircleXmark, faRobot, type IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { useColor, type PlayerInfo } from "@bored/ui";
import { printIcon, useFace, type Face } from "./face.js";
import type { Area } from "./layout.js";
import { flat, rim } from "./parts.js";
import type { Vec3 } from "./pose.js";
import { useTable } from "./store.js";

export interface NameplateProps {
  player: PlayerInfo;
  /** Only what the table does not show already, such as the points so far. */
  stats?: { icon: IconDefinition; value: string | number }[];
  /** It is their turn. */
  active?: boolean;
  /** Their part of the table. Tapping the name looks at it, which an eye on it shows. */
  area?: Area;
  size?: [width: number, height: number];
  position: Vec3;
}

const FONT = "ui-rounded, 'Segoe UI', system-ui, sans-serif";
const INK = "#1d1712";
const RADIUS = 0.1;
const RIM = 0.06;

/** A player's name on the table, in their colour, with whether they are a bot or offline. */
export function Nameplate({ player, stats = [], active = false, area, size: [width, height] = [2.6, 0.5], position }: NameplateProps) {
  const table = useTable();
  const color = useColor(player.color);
  const marks = [...(player.bot ? [faRobot] : []), ...(player.connected ? [] : [faPlugCircleXmark]), ...(area ? [faEye] : [])];
  const name = player.isMe ? `${player.name} (you)` : player.name;
  const face: Face = {
    key: ["nameplate", name, color, player.bot, player.connected, !!area, ...stats.flatMap(({ icon, value }) => [icon.iconName, value])].join(" "),
    pixels: Math.round(width * 150),
    draw: (c, w, h) => {
      c.fillStyle = color;
      c.fillRect(0, 0, w, h);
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
  const map = useFace(face, width / height);
  const [x, y, z] = position;
  return (
    <>
      {active && (
        <mesh geometry={rim([width + RIM * 3, height + RIM * 3], RADIUS + RIM * 1.5, RIM)} position={[x, y + 0.002, z]}>
          <meshBasicMaterial color="#fff3cf" />
        </mesh>
      )}
      <mesh
        geometry={flat(width, height, RADIUS)}
        position={position}
        {...(area && {
          onClick: (event) => {
            // Dragging the table around is no tap.
            if (event.delta > 8) return;
            event.stopPropagation();
            table.focus(area);
          },
        })}
      >
        <meshBasicMaterial map={map} transparent opacity={player.connected ? 1 : 0.6} />
      </mesh>
    </>
  );
}
