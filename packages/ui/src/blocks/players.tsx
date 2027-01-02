import { faPlugCircleXmark, faRobot, faUser } from "@fortawesome/free-solid-svg-icons";
import { markName, plainNames, splitNames } from "@bored/engine";
import { Children, Fragment, useLayoutEffect, useState, type CSSProperties, type ReactNode } from "react";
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

/** A player's name on their color, wherever a game or the room mentions them. Tables in 3D have a `Nameplate` instead. */
export const PlayerTag = ({ player: { name, color } }: { player: Pick<PlayerInfo, "name" | "color"> }) => (
  <span className="bg-player-name" style={{ "--player": color } as CSSProperties}>
    {name}
  </span>
);

/** Everyone in a room that this player is not in, where only their names and colors are known. */
export const PlayerTags = ({ names, colors }: { names: readonly string[]; colors: readonly number[] | undefined }) =>
  names.map((name, i) => <Fragment key={i}>{i > 0 && " "}<PlayerTag player={{ name, color: playerColor(colors?.[i] ?? i) }} /></Fragment>);

/** A player's name for use in a sentence. Buttons, titles, trays and such show it as a `PlayerTag`, and `Names` does it anywhere else. */
export const mention = ({ name, color }: Pick<PlayerInfo, "name" | "color">): string => markName(name, color);

const tagged = (text: string): ReactNode =>
  splitNames(text).map((part, i) =>
    typeof part === "string" ? part : <PlayerTag key={i} player={{ name: part.name, color: /^\d+$/.test(part.color) ? playerColor(Number(part.color)) : part.color }} />,
  );

/** Shows the players that were mentioned in a text. Anything that is no text stays as it is. */
export function withNames(content: ReactNode): ReactNode {
  const marked = (part: unknown): part is string => typeof part === "string" && plainNames(part) !== part;
  if (marked(content)) return tagged(content);
  if (!Array.isArray(content) || !content.some(marked)) return content;
  return Children.map(content, (part) => (marked(part) ? <>{tagged(part)}</> : part));
}

export const Names = ({ children }: { children: ReactNode }) => <>{withNames(children)}</>;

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
      <PlayerTag player={player} />
      {player.isMe && <Icon icon={faUser} label="you" />}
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
