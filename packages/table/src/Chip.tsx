import { printText, useFace, type Face } from "./face.js";

/** The size of a `Chip` that is not scaled, such as for the `solid` shape of its `Piece`. */
export const CHIP = { radius: 0.42, height: 0.13 };
const SPOTS = 8;

export interface ChipProps {
  color: string;
  /** The spots around the edge. */
  spots?: string;
  /** The number on top. */
  value: string | number;
  /** The disc that the number is on. */
  middle?: string;
  /** The colour of the number. */
  ink?: string;
  /** Small signs around the number, as many as it is worth. */
  stars?: number;
}

/** A heavy poker chip with its value on top. Put it in a `Piece` or a `Thing`. */
export function Chip({ color, spots = "#e9e2d0", value, middle = "#e9e2d0", ink = "#1d1a16", stars = 0 }: ChipProps) {
  const key = `${color} ${spots}`;
  const side = useFace({
    key: `chip side ${key}`,
    draw: (c, w, h) => {
      c.fillStyle = color;
      c.fillRect(0, 0, w, h);
      c.fillStyle = spots;
      for (let i = 0; i < SPOTS; ++i) c.fillRect(((i + 0.25) * w) / SPOTS, 0, (w / SPOTS) * 0.5, h);
      c.fillStyle = "rgba(0, 0, 0, .22)";
      c.fillRect(0, h * 0.44, w, h * 0.12);
    },
  }, 20);
  const top = useFace(topFace({ color, spots, value, middle, ink, stars }));
  return (
    <mesh position={[0, CHIP.height / 2, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[CHIP.radius, CHIP.radius, CHIP.height, 40]} />
      <meshStandardMaterial attach="material-0" map={side} roughness={0.45} metalness={0.15} />
      <meshStandardMaterial attach="material-1" map={top} roughness={0.42} metalness={0.15} emissive="#ffffff" emissiveMap={top} emissiveIntensity={0.05} />
      <meshStandardMaterial attach="material-2" color={color} roughness={0.5} />
    </mesh>
  );
}

const topFace = ({ color, spots, value, middle, ink, stars }: Required<ChipProps>): Face => ({
  key: `chip top ${color} ${spots} ${value} ${middle} ${ink} ${stars}`,
  pixels: 256,
  draw: (c, w) => {
    const r = w / 2;
    c.translate(r, r);
    // The top of a cylinder is printed a quarter turn round.
    c.rotate(-Math.PI / 2);
    c.fillStyle = color;
    c.fillRect(-r, -r, w, w);
    c.fillStyle = spots;
    for (let i = 0; i < SPOTS; ++i) {
      const at = ((i + 0.5) / SPOTS) * Math.PI * 2;
      const half = Math.PI / SPOTS / 2;
      c.beginPath();
      c.arc(0, 0, r, at - half, at + half);
      c.arc(0, 0, r * 0.8, at + half, at - half, true);
      c.fill();
    }
    c.fillStyle = middle;
    c.beginPath();
    c.arc(0, 0, r * 0.68, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = color;
    c.lineWidth = r * 0.05;
    c.beginPath();
    c.arc(0, 0, r * 0.62, 0, Math.PI * 2);
    c.stroke();
    printText(c, `${value}`, { x: 0, y: stars ? -r * 0.1 : 0, size: r * 0.78, maxWidth: r * 0.9, color: ink });
    c.fillStyle = ink;
    for (let i = 0; i < stars; ++i) star(c, (i - (stars - 1) / 2) * r * 0.155, r * 0.4, r * 0.078);
  },
});

function star(c: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  c.beginPath();
  for (let i = 0; i < 10; ++i) {
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const far = i % 2 ? size * 0.45 : size;
    c.lineTo(x + Math.cos(angle) * far, y + Math.sin(angle) * far);
  }
  c.fill();
}
