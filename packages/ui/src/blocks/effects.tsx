import { useEffect, useRef, useState, type CSSProperties, type LiHTMLAttributes, type ReactNode } from "react";
import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { playSound } from "../sound.js";
import { Icon } from "./icon.js";
import { withNames } from "./players.js";

/** Whether to keep everything still: the player asked for it, or nobody is looking. */
const still = () => typeof matchMedia === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches;

const FLAPS = 9;
const FLAP_MS = 85;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** One large letter that rattles through others before it stops, like a board at an old airport. */
export function SplitFlap({ letter }: { letter: string }) {
  const [flap, setFlap] = useState(() => ({ now: letter, before: letter, count: 0 }));
  useEffect(() => {
    if (still()) return setFlap({ now: letter, before: letter, count: 0 });
    let left = FLAPS;
    const turn = () => {
      --left;
      // The letters just before it, as on a real board, which only turns one way.
      const at = ALPHABET.indexOf(letter) - left + ALPHABET.length;
      const next = left === 0 ? letter : ALPHABET[at % ALPHABET.length]!;
      setFlap(({ now, count }) => ({ now: next, before: now, count: count + 1 }));
      playSound("flick", left === 0 ? 1 : 0.5);
      if (left === 0) clearInterval(interval);
    };
    const interval = setInterval(turn, FLAP_MS);
    return () => clearInterval(interval);
  }, [letter]);
  const { now, before, count } = flap;
  return (
    <strong className="bg-flap" role="img" aria-label={letter}>
      <span className="bg-flap-top">{now}</span>
      <span className="bg-flap-bottom">{before}</span>
      <span key={`falls ${count}`} className="bg-flap-top bg-flap-falls">{before}</span>
      <span key={`lands ${count}`} className="bg-flap-bottom bg-flap-lands">{now}</span>
    </strong>
  );
}

export interface HeadingProps {
  /** Something square before the title, such as a `SplitFlap`. */
  badge?: ReactNode;
  title: string;
  /** A quieter line under it. */
  children?: ReactNode;
}

/** What this part of the game is about, which stays in view while the rest scrolls. Keep one for the whole game, so that it does not start again. */
export function Heading({ badge, title, children }: HeadingProps) {
  return (
    <header className="bg-heading">
      {badge}
      <span className="bg-lines">
        <h1>{withNames(title)}</h1>
        {children && <span className="bg-muted">{withNames(children)}</span>}
      </span>
    </header>
  );
}

export interface TurnOverProps extends LiHTMLAttributes<HTMLLIElement> {
  /** The first one is 0. Each waits for the ones before it. */
  order: number;
  /** Seconds between one and the next. */
  pace?: number;
}

/** An item of a list that lies face down at first and turns over, one after another. Give it a new key to do it again. */
export function TurnOver({ order, pace = 0.2, className = "", style, ...item }: TurnOverProps) {
  const delay = order * pace;
  useEffect(() => {
    if (still()) return;
    const timeout = setTimeout(() => playSound("card", 0.7), delay * 1000 + 100);
    return () => clearTimeout(timeout);
  }, []);
  return <li {...item} className={`bg-turn-over ${className}`} style={{ "--delay": `${delay}s`, ...style } as CSSProperties} />;
}

export interface StampsProps {
  /** Read out by screen readers, such as "Votes". */
  label: string;
  stamps: { text: string; color: string }[];
  /** One more, much larger, such as when everyone agrees. */
  verdict?: { text: string; color: string } | null;
  /** This player's own stamp, or null. Only the player who changes theirs hears it land. */
  own?: string | number | null;
}

/** Small marks that land on something one by one, such as votes. They keep their place when they change. */
export function Stamps({ label, stamps, verdict, own = null }: StampsProps) {
  const before = useRef({ own, agreed: !!verdict });
  useEffect(() => {
    if (own !== before.current.own) {
      playSound("stamp", 0.6);
      if (verdict && !before.current.agreed) playSound("verdict");
    }
    before.current = { own, agreed: !!verdict };
  }, [own, !!verdict]);
  return (
    <span className="bg-stamps" role="group" aria-label={label}>
      {stamps.map(({ text, color }, i) => (
        <span key={`${i} ${text}`} className="bg-stamp" style={{ "--stamp": color, "--turn": `${((i * 47) % 23) - 11}deg` } as CSSProperties}>
          {text}
        </span>
      ))}
      {verdict && (
        <strong key={verdict.text} className="bg-stamp bg-stamp-large" style={{ "--stamp": verdict.color, "--turn": "-5deg" } as CSSProperties}>
          {verdict.text}
        </strong>
      )}
    </span>
  );
}

/** A score that hops whenever it goes up, as the new points land on it. */
export function Points({ value }: { value: number }) {
  const before = useRef(value);
  const [won, setWon] = useState({ points: 0, times: 0 });
  useEffect(() => {
    const points = value - before.current;
    before.current = value;
    if (points > 0) setWon(({ times }) => ({ points, times: times + 1 }));
  }, [value]);
  return (
    <span className="bg-points">
      <strong key={won.times} className={won.times > 0 ? "bg-points-hop" : ""}>
        {value}
      </strong>
      {won.times > 0 && (
        <span key={`won ${won.times}`} className="bg-points-won" aria-hidden>
          +{won.points}
        </span>
      )}
    </span>
  );
}

export interface ProgressProps {
  /** What has been done so far, one for each step. */
  done: boolean[];
}

/** A small ring that fills up, with how many steps are done. */
export function ProgressRing({ done }: ProgressProps) {
  const count = done.filter(Boolean).length;
  return (
    <span className="bg-progress" role="img" aria-label={`${count} of ${done.length} done`}>
      <span className="bg-progress-ring" style={{ "--done": done.length ? count / done.length : 0 } as CSSProperties} />
      {count}/{done.length}
    </span>
  );
}

/** One dot for each step, which shows exactly which ones are done. Put it next to a `ProgressRing`, which reads it out. */
export function ProgressDots({ done }: ProgressProps) {
  return (
    <span className="bg-dots" aria-hidden>
      {done.map((yes, i) => (
        <span key={i} className={yes ? "bg-dot-done" : ""} />
      ))}
    </span>
  );
}

/** Evenly spread numbers from 0 to 1 that look random and are the same every time. */
const scatter = (i: number, salt: number) => ((i + 1) * [0.618, 0.755, 0.57, 0.437, 0.283][salt]! + salt * 0.37) % 1;

export interface FlurryProps {
  /** "burst" throws them up from the middle, "fall" drops them from above, and "fly" sends them across the screen. */
  motion: "burst" | "fall" | "fly";
  colors: string[];
  /** Pictures to use instead of bits of paper. */
  icons?: IconDefinition[];
  count?: number;
}

/** Lots of small things flying about behind something else, such as confetti. Fills its container, and ends by itself. */
export function Flurry({ motion, colors, icons = [], count = 48 }: FlurryProps) {
  if (still()) return null;
  return (
    <div className={`bg-flurry bg-flurry-${motion}`} aria-hidden>
      {Array.from({ length: count }, (_, i) => {
        const style = {
          "--x": scatter(i, 0),
          "--y": scatter(i, 1),
          "--size": 0.6 + scatter(i, 2),
          "--wait": scatter(i, 3),
          "--turn": scatter(i, 4) - 0.5,
          color: colors[i % colors.length],
        } as CSSProperties;
        const icon = icons[i % icons.length];
        return (
          <span key={i} style={style}>
            {icon ? <Icon icon={icon} /> : <i />}
          </span>
        );
      })}
    </div>
  );
}
