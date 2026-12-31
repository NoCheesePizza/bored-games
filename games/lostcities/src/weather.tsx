import { Burst, Motes, type Area, type Vec3 } from "@bored/table";
import type { ReactNode } from "react";
import type { Color } from "./rules.js";

/** The space around a city, this far to each side of its middle. */
const around = ([x, , z]: Vec3, across: number, deep = across): Area => ({ left: x - across, right: x + across, far: z - deep, near: z + deep });

/** What is always in the air around each city, and only there. `more` is 1, or higher once somebody found it. */
const AIR: Record<Color, (city: Vec3, more: number) => ReactNode> = {
  blue: (city, more) => <Motes area={around(city, 0.5, 0.4)} heights={[0.15, 1.9]} count={15 * more} color="#a9ecff" look="bubble" size={0.1} rise={0.35} wander={0.08} />,
  yellow: (city, more) => (
    <>
      <Motes area={around(city, 0.75, 0.55)} heights={[0.08, 0.8]} count={40 * more} color="#ffe9b8" look="soft" size={0.06} wind={[0.9, 0.1]} wander={0.08} />
      <Motes area={around(city, 0.75, 0.5)} heights={[0.1, 0.45]} count={9 * more} color="#ffe0a8" look="soft" size={0.6} wind={[0.55, 0.05]} wander={0.08} />
    </>
  ),
  green: (city, more) => <Motes area={around(city, 0.55, 0.5)} heights={[0.2, 1.5]} count={15 * more} color="#e2ff6a" size={0.1} wander={0.25} />,
  white: (city, more) => <Motes area={around(city, 0.55, 0.4)} heights={[0.08, 1.45]} count={24 * more} color="#ffffff" look="flake" size={0.1} rise={-0.35} wander={0.12} />,
  red: ([x, y, z], more) => {
    const crater: Vec3 = [x, y, z - 0.12];
    return (
      <>
        <Motes area={around(crater, 0.05)} heights={[y + 1.5, y + 2.6]} count={8} color="#4d4043" look="soft" size={0.24} rise={0.35} wander={0.04} grow={1.6} lean={[0.35, -0.2]} />
        <Motes area={around(crater, 0.09)} heights={[y + 0.85, y + 1.4]} count={26 * more} color="#ff5a14" size={0.22} rise={0.75} wander={0.03} />
        <Motes area={around(crater, 0.05)} heights={[y + 0.85, y + 1.25]} count={10 * more} color="#ff8f2e" size={0.15} rise={0.65} wander={0.02} />
        <Motes area={around(crater, 0.08)} heights={[y + 0.9, y + 2]} count={8 * more} color="#ffb03a" size={0.05} rise={0.9} wander={0.14} />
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
