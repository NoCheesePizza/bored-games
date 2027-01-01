import { Burst, Motes, type Area, type Vec3 } from "@bored/table";
import type { ReactNode } from "react";
import type { Color } from "./rules.js";

/** The space around a city, this far to each side of its middle. */
const around = ([x, , z]: Vec3, across: number, deep = across): Area => ({ left: x - across, right: x + across, far: z - deep, near: z + deep });

/** Barely there, so that it is noticed only now and then. */
const FAINT = { strength: 0.5, pace: 0.45 };

/** What is always in the air around each city, and only there. `more` is 1, or higher once somebody found it. */
const AIR: Record<Color, (city: Vec3, more: number) => ReactNode> = {
  blue: (city, more) => <Motes {...FAINT} area={around(city, 0.45, 0.35)} heights={[0.15, 1.6]} count={9 * more} color="#a9ecff" look="bubble" size={0.065} rise={0.35} wander={0.06} />,
  yellow: (city, more) => (
    <>
      <Motes {...FAINT} area={around(city, 0.7, 0.5)} heights={[0.08, 0.7]} count={22 * more} color="#ffe9b8" look="soft" size={0.035} wind={[0.9, 0.1]} wander={0.08} />
      <Motes {...FAINT} area={around(city, 0.7, 0.45)} heights={[0.1, 0.4]} count={5 * more} color="#ffe0a8" look="soft" size={0.45} wind={[0.55, 0.05]} wander={0.08} />
    </>
  ),
  green: (city, more) => <Motes {...FAINT} strength={0.75} area={around(city, 0.5, 0.45)} heights={[0.2, 1.4]} count={9 * more} color="#e2ff6a" size={0.065} wander={0.25} />,
  white: (city, more) => <Motes {...FAINT} area={around(city, 0.5, 0.35)} heights={[0.08, 1.35]} count={13 * more} color="#ffffff" look="flake" size={0.065} rise={-0.35} wander={0.1} />,
  red: ([x, y, z], more) => {
    const crater: Vec3 = [x, y, z - 0.12];
    return (
      <>
        <Motes {...FAINT} area={around(crater, 0.05)} heights={[y + 1.3, y + 2.1]} count={5} color="#4d4043" look="soft" size={0.23} rise={0.35} wander={0.04} grow={1.2} lean={[0.3, -0.2]} />
        <Motes {...FAINT} area={around(crater, 0.08)} heights={[y + 0.85, y + 1.2]} count={18 * more} color="#ff5a14" size={0.16} rise={0.6} wander={0.03} />
        <Motes {...FAINT} area={around(crater, 0.05)} heights={[y + 0.85, y + 1.1]} count={7 * more} color="#ff8f2e" size={0.11} rise={0.5} wander={0.02} />
        <Motes {...FAINT} area={around(crater, 0.07)} heights={[y + 0.9, y + 1.7]} count={4 * more} color="#ffb03a" size={0.035} rise={0.8} wander={0.12} />
      </>
    );
  },
};

export function CityAir({ color, position, found }: { color: Color; position: Vec3; found: boolean }) {
  return AIR[color](position, found ? 2 : 1);
}

/** Dust, spray or snow thrown up by landing somewhere. */
const DUST: Record<Color, string> = { blue: "#b5ecff", yellow: "#eabf7c", green: "#a9c777", white: "#ffffff", red: "#c98a72" };
const SPARK: Record<Color, string> = { blue: "#8ff0ff", yellow: "#ffd35c", green: "#d8ff70", white: "#dff4ff", red: "#ff8a3a" };

/** Kicked up when an explorer arrives on a stone. */
export function Landing({ position, color, when }: { position: Vec3; color: Color; when: string }) {
  return <Burst position={position} when={when} delay={0.36} count={16} color={DUST[color]} look="soft" size={0.14} out={1.7} up={0.7} fall={0.8} seconds={1.3} strength={0.55} />;
}

/** Water flying up where a flag is planted. */
export function Splash({ position, when }: { position: Vec3; when: boolean }) {
  return <Burst position={position} when={when} delay={0.3} count={34} color="#d4f7ff" look="soft" size={0.085} out={1.5} up={4.6} fall={6} seconds={1.4} strength={0.7} />;
}

/** For the first explorer who finds a city. */
export function Discovery({ color, position: [x, y, z], when }: { color: Color; position: Vec3; when: boolean }) {
  return (
    <>
      <Burst position={[x, y + 0.9, z]} when={when} delay={0.5} count={60} color={SPARK[color]} size={0.085} out={3} up={5.5} fall={2} seconds={3.2} strength={0.8} />
      <Burst position={[x, y + 0.9, z]} when={when} delay={0.8} count={30} color="#fff3c4" size={0.06} out={4} up={3.5} fall={1.4} seconds={2.8} strength={0.8} />
    </>
  );
}

/** Around a card that was just played on a path. */
export function CardMagic({ position, color, when }: { position: Vec3; color: Color; when: number }) {
  return <Burst position={position} when={when} delay={0.3} count={18} color={SPARK[color]} size={0.055} out={2.8} up={1.2} fall={0.3} seconds={1.5} strength={0.7} />;
}

/** Around treasure that was just won. */
export function Sparkle({ position, when }: { position: Vec3; when: number }) {
  return <Burst position={position} when={when} delay={0.4} count={16} color="#ffe07a" size={0.065} out={1.1} up={2.3} fall={1.2} seconds={1.9} strength={0.75} />;
}
