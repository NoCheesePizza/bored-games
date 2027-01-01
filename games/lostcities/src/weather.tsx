import { Motes, type Area, type Vec3 } from "@bored/table";
import type { ReactNode } from "react";
import type { Color } from "./rules.js";

/** The space around a city, this far to each side of its middle. */
const around = ([x, , z]: Vec3, across: number, deep = across): Area => ({ left: x - across, right: x + across, far: z - deep, near: z + deep });

/** Easy to see when you look at a city, without drawing the eye away from the game. */
const CALM = { strength: 0.8, pace: 0.45 };

/** What is always in the air around each city, and only there. `more` is 1, or higher once somebody found it. */
const AIR: Record<Color, (city: Vec3, more: number) => ReactNode> = {
  blue: (city, more) => <Motes {...CALM} area={around(city, 0.45, 0.35)} heights={[0.15, 1.6]} count={9 * more} color="#a9ecff" look="bubble" size={0.08} rise={0.35} wander={0.06} />,
  yellow: (city, more) => (
    <>
      <Motes {...CALM} area={around(city, 0.7, 0.5)} heights={[0.08, 0.7]} count={22 * more} color="#ffe9b8" look="soft" size={0.045} wind={[0.9, 0.1]} wander={0.08} />
      <Motes {...CALM} area={around(city, 0.7, 0.45)} heights={[0.1, 0.4]} count={5 * more} color="#ffe0a8" look="soft" size={0.45} wind={[0.55, 0.05]} wander={0.08} />
    </>
  ),
  green: (city, more) => <Motes {...CALM} strength={1} area={around(city, 0.5, 0.45)} heights={[0.2, 1.4]} count={9 * more} color="#e2ff6a" size={0.08} wander={0.25} />,
  white: (city, more) => <Motes {...CALM} area={around(city, 0.5, 0.35)} heights={[0.08, 1.35]} count={13 * more} color="#ffffff" look="flake" size={0.08} rise={-0.35} wander={0.1} />,
  red: ([x, y, z], more) => {
    const crater: Vec3 = [x, y, z - 0.12];
    return (
      <>
        <Motes {...CALM} area={around(crater, 0.05)} heights={[y + 1.3, y + 2.1]} count={5} color="#4d4043" look="soft" size={0.23} rise={0.35} wander={0.04} grow={1.2} lean={[0.3, -0.2]} />
        <Motes {...CALM} area={around(crater, 0.08)} heights={[y + 0.85, y + 1.2]} count={18 * more} color="#ff5a14" size={0.16} rise={0.6} wander={0.03} />
        <Motes {...CALM} area={around(crater, 0.05)} heights={[y + 0.85, y + 1.1]} count={7 * more} color="#ff8f2e" size={0.11} rise={0.5} wander={0.02} />
        <Motes {...CALM} area={around(crater, 0.07)} heights={[y + 0.9, y + 1.7]} count={4 * more} color="#ffb03a" size={0.045} rise={0.8} wander={0.12} />
      </>
    );
  },
};

export function CityAir({ color, position, found }: { color: Color; position: Vec3; found: boolean }) {
  return AIR[color](position, found ? 2 : 1);
}
