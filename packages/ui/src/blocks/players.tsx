import { faPlugCircleXmark, faRobot } from "@fortawesome/free-solid-svg-icons";
import { Fragment, useLayoutEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "./icon.js";

export interface PlayerInfo {
  id: string;
  name: string;
  /** Any CSS property can use this. A canvas has to look the variable up first. */
  color: string;
  connected: boolean;
  isMe: boolean;
  bot?: boolean;
  /** Null unless the game is being played in teams. Teammates share a colour. */
  team: number | null;
}

const COLOR_COUNT = 8;

/** A CSS colour that works on both light and dark backgrounds. */
export const playerColor = (seat: number): string => `var(--bg-player-${(seat % COLOR_COUNT) + 1})`;

export const teamName = (team: number): string => `Team ${team + 1}`;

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
      <span className="bg-player-name">{player.name}</span>
      {player.isMe && <small>you</small>}
      {player.bot && <Icon icon={faRobot} label="bot" />}
      {!player.connected && <Icon icon={faPlugCircleXmark} label="offline" />}
      {children}
    </span>
  );
}

/** Everyone in a game that has no table to put nameplates on. Teammates stand together. */
export function PlayerList({ players, active = [], children }: {
  players: readonly PlayerInfo[];
  active?: readonly string[];
  /** Shown after each name, such as a score. */
  children?: (player: PlayerInfo) => ReactNode;
}) {
  const sorted = [...players].sort((a, b) => (a.team ?? 0) - (b.team ?? 0));
  return (
    <div className="bg-players">
      {sorted.map((player, i) => (
        <Fragment key={player.id}>
          {player.team !== null && player.team !== sorted[i - 1]?.team && (
            <span className="bg-players-team" style={{ "--player": player.color } as CSSProperties}>
              {teamName(player.team)}
            </span>
          )}
          <PlayerBadge player={player} active={active.includes(player.id)}>
            {children?.(player)}
          </PlayerBadge>
        </Fragment>
      ))}
    </div>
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
