import { Burst, Motes, type Area, type Vec3 } from "@bored/table";
import type { ReactNode } from "react";
import type { Layout } from "./layout.js";
import { COLORS, type Color } from "./rules.js";

/** What drifts over each land and swirls around its city. */
const WEATHER: Record<Color, (land: Area, city: Vec3, wide: boolean) => ReactNode> = {
  blue: (land) => (
    <>
      <Motes area={land} heights={[0.1, 1.7]} count={34} color="#a9ecff" look="bubble" size={0.1} rise={0.32} wander={0.12} />
      <Motes area={land} heights={[0.1, 0.5]} count={16} color="#7fe6ff" size={0.05} />
    </>
  ),
  yellow: (land) => (
    <>
      <Motes area={land} heights={[0.05, 0.55]} count={80} color="#ffe3a6" look="soft" size={0.06} wind={[2.3, 0.25]} wander={0.1} />
      <Motes area={land} heights={[0.05, 0.7]} count={12} color="#ffd592" look="soft" size={0.9} wind={[1.5, 0.15]} wander={0.15} />
    </>
  ),
  green: (land) => (
    <>
      <Motes area={land} heights={[0.15, 1.2]} count={26} color="#d6ff6a" size={0.075} wander={0.6} />
      <Motes area={land} heights={[0.05, 2.2]} count={18} color="#4f9a35" look="soft" size={0.12} rise={-0.28} wander={0.4} />
    </>
  ),
  white: (land) => <Motes area={land} heights={[0.03, 2.6]} count={120} color="#ffffff" look="soft" size={0.085} rise={-0.42} wind={[0.3, 0.08]} wander={0.2} />,
  red: (land, [x, y, z], wide) => (
    <>
      <Motes area={land} heights={[0.05, 1.9]} count={42} color="#ff7a2a" size={0.055} rise={0.5} wander={0.25} />
      <Motes
        area={{ left: x - 0.06, right: x + 0.06, far: z - 0.18, near: z - 0.06 }}
        heights={[y + 0.95, y + 2.9]}
        count={16}
        color="#5b4a4d"
        look="soft"
        size={0.24}
        rise={0.4}
        wander={0.05}
        grow={2.6}
        lean={wide ? [0.8, -0.3] : [0.5, -0.7]}
      />
      <Motes area={{ left: x - 0.05, right: x + 0.05, far: z - 0.17, near: z - 0.07 }} heights={[y + 0.9, y + 1.9]} count={14} color="#ffb03a" size={0.06} rise={0.9} wander={0.12} />
    </>
  ),
};

/** Dust, spray or snow thrown up by landing somewhere. */
const DUST: Record<Color, string> = { blue: "#b5ecff", yellow: "#eabf7c", green: "#a9c777", white: "#ffffff", red: "#c98a72" };
const SPARK: Record<Color, string> = { blue: "#8ff0ff", yellow: "#ffd35c", green: "#d8ff70", white: "#dff4ff", red: "#ff8a3a" };

/** Everything in the air over the map. */
export function Weather({ layout }: { layout: Layout }) {
  const [from, to] = [layout.river(-1), layout.river(1)];
  const across = layout.wide ? 0.2 : 0;
  const along = layout.wide ? 0 : 0.2;
  return (
    <>
      {COLORS.map((color) => (
        <group key={color}>{WEATHER[color](layout.land(color), layout.city(color), layout.wide)}</group>
      ))}
      {/* Light on the water, flowing along the river. */}
      <Motes
        area={{ left: from[0] - across, right: to[0] + across, far: from[2] - along, near: to[2] + along }}
        heights={[0.02, 0.05]}
        count={60}
        color="#a8ecff"
        size={0.055}
        wind={layout.wide ? [0, 0.7] : [0.7, 0]}
        wander={0.04}
      />
      <Motes area={layout.home} count={26} color="#ffd98a" size={0.055} />
    </>
  );
}

/** Kicked up when an explorer arrives on a stone. */
export function Landing({ position, color, when }: { position: Vec3; color: Color; when: string }) {
  return <Burst position={position} when={when} delay={0.36} count={26} color={DUST[color]} look="soft" size={0.2} out={2.6} up={1.1} fall={1.5} seconds={0.9} />;
}

/** Water flying up where a flag is planted. */
export function Splash({ position, when }: { position: Vec3; when: boolean }) {
  return <Burst position={position} when={when} delay={0.3} count={56} color="#d4f7ff" look="soft" size={0.14} out={2} up={6.5} fall={11} seconds={1.1} />;
}

/** For the first explorer who finds a city. */
export function Discovery({ color, position: [x, y, z], when }: { color: Color; position: Vec3; when: boolean }) {
  return (
    <>
      <Burst position={[x, y + 0.9, z]} when={when} delay={0.5} count={110} color={SPARK[color]} size={0.13} out={4.5} up={8} fall={4.5} seconds={2.4} />
      <Burst position={[x, y + 0.9, z]} when={when} delay={0.8} count={60} color="#fff3c4" size={0.09} out={6} up={5} fall={3} seconds={2} />
    </>
  );
}

/** Around a card that was just played on a path. */
export function CardMagic({ position, color, when }: { position: Vec3; color: Color; when: number }) {
  return <Burst position={position} when={when} delay={0.3} count={34} color={SPARK[color]} size={0.085} out={4.2} up={1.8} fall={0.5} seconds={1} />;
}

/** Around treasure that was just won. */
export function Sparkle({ position, when }: { position: Vec3; when: number }) {
  return <Burst position={position} when={when} delay={0.4} count={30} color="#ffe07a" size={0.1} out={1.6} up={3.4} fall={2.5} seconds={1.4} />;
}
