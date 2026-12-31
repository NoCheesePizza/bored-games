import { useLayoutEffect, useState, type CSSProperties, type ReactNode } from "react";

export interface PlayerInfo {
  id: string;
  name: string;
  /** Any CSS property can use this. A canvas has to look the variable up first. */
  color: string;
  connected: boolean;
  isMe: boolean;
}

const COLOR_COUNT = 8;

/** A CSS colour that works on both light and dark backgrounds. Text on top of it uses --bg-on-player. */
export const playerColor = (seat: number): string => `var(--bg-player-${(seat % COLOR_COUNT) + 1})`;

export interface PlayerBadgeProps {
  player: PlayerInfo;
  active?: boolean;
  /** Shown after the name, such as a score. */
  children?: ReactNode;
}

export function PlayerBadge({ player, active, children }: PlayerBadgeProps) {
  const classes = ["bg-player", active && "bg-player-active", !player.connected && "bg-player-offline"];
  return (
    <span className={classes.filter(Boolean).join(" ")} style={{ "--player": player.color } as CSSProperties}>
      <span className="bg-player-dot" aria-hidden="true">
        {[...player.name][0]?.toUpperCase()}
      </span>
      <span className="bg-player-name">{player.name}</span>
      {player.isMe && <small>you</small>}
      {!player.connected && <small className="bg-muted">offline</small>}
      {children}
    </span>
  );
}

/**
 * Turns a colour such as `player.color` into one that a canvas or 3D scene understands. Looks it up
 * inside the running game, so it follows the game's theme.
 */
export function useColor(color: string): string {
  const [real, setReal] = useState("#888888");
  useLayoutEffect(() => {
    const probe = document.createElement("span");
    probe.style.color = color;
    (document.querySelector(".bg-play") ?? document.body).append(probe);
    setReal(getComputedStyle(probe).color);
    probe.remove();
  }, [color]);
  return real;
}
