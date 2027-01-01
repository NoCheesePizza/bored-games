import { DoubleSide, LatheGeometry, Vector2 } from "three";

const turned = (outline: [number, number][]) => new LatheGeometry(outline.map(([x, y]) => new Vector2(x, y)), 24);
const body = turned([[0, 0], [0.25, 0], [0.27, 0.04], [0.26, 0.2], [0.24, 0.38], [0.2, 0.5], [0.12, 0.57], [0, 0.59]]);
const hair = turned([[0.2, 0.7], [0.222, 0.78], [0.2, 0.88], [0.13, 0.96], [0, 0.985]]);
const brim = turned([[0, 0.83], [0.34, 0.82], [0.35, 0.845], [0.235, 0.865], [0.215, 0.97], [0.14, 1.03], [0, 1.045]]);
const cap = turned([[0.235, 0.8], [0.24, 0.87], [0.19, 0.975], [0.1, 1.025], [0, 1.035]]);
/** A little outside the body, so that it lies over it. `phi` is where it starts and how far around it goes. */
const over = (outline: [number, number][], ...phi: [number, number]) => new LatheGeometry(outline.map(([x, y]) => new Vector2(x + 0.012, y)), 24, ...phi);
const trousers = over([[0.25, 0.005], [0.27, 0.04], [0.262, 0.2], [0.252, 0.3]], 0, Math.PI * 2);
const SIDE: [number, number][] = [[0.252, 0.3], [0.24, 0.38], [0.2, 0.5], [0.12, 0.57], [0.08, 0.585]];
const bib = over([[0.252, 0.3], [0.24, 0.38], [0.215, 0.46]], Math.PI - 0.62, 1.24);
const straps = [Math.PI - 0.55, Math.PI + 0.33, -0.55, 0.33].map((start) => over(SIDE, start, 0.22));

export interface PersonProps {
  /** The colour of their clothes. */
  clothes: string;
  skin: string;
  hair: string;
  hat?: { shape: "sun" | "cap"; color: string; band?: string; /** Tipped back, in radians. */ tipped?: number };
  /** Worn over the clothes, with a bib and straps. */
  dungarees?: string;
  /** A pillow around the neck, for a long trip. */
  pillow?: string;
  /** A suitcase at their side. */
  luggage?: string;
}

/** A wooden figure of an ordinary person, about one unit tall. Put it in a Piece with a `solid` shape. */
export function Person({ clothes, skin, hair: color, hat, dungarees, pillow, luggage }: PersonProps) {
  return (
    <group>
      <mesh geometry={body} castShadow receiveShadow>
        <meshStandardMaterial color={clothes} roughness={0.6} />
      </mesh>
      {dungarees &&
        [trousers, bib, ...straps].map((part, i) => (
          <mesh key={i} geometry={part} castShadow receiveShadow>
            <meshStandardMaterial color={dungarees} roughness={0.85} side={DoubleSide} />
          </mesh>
        ))}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 0.235, 0.33, -0.02]} rotation={[0.25, 0, side * 0.22]} castShadow>
          <capsuleGeometry args={[0.06, 0.2, 4, 10]} />
          <meshStandardMaterial color={clothes} roughness={0.6} />
        </mesh>
      ))}
      <mesh position={[0, 0.76, 0]} castShadow>
        <sphereGeometry args={[0.205, 20, 16]} />
        <meshStandardMaterial color={skin} roughness={0.55} />
      </mesh>
      {/* Lower at the back of the head than over the face, which looks across the table. */}
      <mesh geometry={hair} position={[0, 0.034, 0.215]} rotation={[-0.3, 0, 0]} castShadow>
        <meshStandardMaterial color={color} roughness={0.8} />
      </mesh>
      {hat && (
        <group position={[0, 0.76, 0]} rotation={[hat.tipped ?? 0, 0, 0]}>
          <mesh geometry={hat.shape === "sun" ? brim : cap} position={[0, -0.76, 0]} castShadow>
            <meshStandardMaterial color={hat.color} roughness={0.75} />
          </mesh>
          {hat.band && (
            <mesh position={[0, 0.13, 0]}>
              <cylinderGeometry args={[0.228, 0.24, 0.055, 24, 1, true]} />
              <meshStandardMaterial color={hat.band} roughness={0.8} />
            </mesh>
          )}
        </group>
      )}
      {hat?.shape === "cap" && (
        <mesh position={[0, 0.82, 0.2]} scale={[1, 0.16, 1]} castShadow>
          <sphereGeometry args={[0.16, 16, 10]} />
          <meshStandardMaterial color={hat.color} roughness={0.75} />
        </mesh>
      )}
      {pillow && (
        <mesh position={[0, 0.58, 0]} rotation={[Math.PI / 2, 0, Math.PI * 0.64]} castShadow>
          <torusGeometry args={[0.18, 0.075, 10, 24, Math.PI * 1.72]} />
          <meshStandardMaterial color={pillow} roughness={0.9} />
        </mesh>
      )}
      {luggage && (
        <group position={[0.38, 0, 0.04]}>
          <mesh position={[0, 0.19, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.13, 0.34, 0.27]} />
            <meshStandardMaterial color={luggage} roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.37, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.06, 0.014, 6, 14, Math.PI]} />
            <meshStandardMaterial color="#3a3a42" roughness={0.5} />
          </mesh>
        </group>
      )}
    </group>
  );
}
