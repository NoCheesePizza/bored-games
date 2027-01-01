import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import type { GameClient, GameResult, PlayerId, RoomSnapshot, Totals } from "@bored/client";
import type { Walkthrough } from "@bored/engine";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { Looks, Prefs } from "../prefs.js";
import { playSound, type Sound } from "../sound.js";
import type { FlurryProps } from "../blocks/effects.js";
import { useToast } from "../blocks/basics.js";
import { playerColor, type PlayerInfo } from "../blocks/players.js";

/** Everything a game's board is given. It never needs to talk to the connection itself. */
export interface BoardProps<View = any, Action = any, Config = any> {
  /** What the game's `view` returned for this player. */
  view: View;
  config: Config;
  /** Null when watching. */
  me: PlayerId | null;
  /** In the game's seat order. */
  players: PlayerInfo[];
  /** Finds a player by id, including ones who have left. */
  player: (id: PlayerId) => PlayerInfo;
  /** Whether this player may make a move right now. */
  canAct: boolean;
  active: PlayerId[];
  /** Whether this player decides when to move on: the host, or anyone if the host is only watching. */
  hosts: boolean;
  /** Who that is for everyone else. */
  host: PlayerInfo;
  /** Make a move. If the rules refuse it, the player is told why and this resolves to false. */
  act: (action: Action) => Promise<boolean>;
  result: GameResult | null;
  /** Points added up since the host last reset them. Includes this game once it is over. */
  totals: Totals | null;
  /** What this player chose from the game's `looks`. */
  looks: Looks;
}

export interface SettingsProps<Config = any> {
  config: Config;
  /** Only the host can change settings. Everyone else sees them disabled. */
  disabled: boolean;
  onChange: (config: Config) => void;
}

/** One thing the host can change about a game. The lobby draws it, and everyone can see it. */
export interface Setting<Config = any> {
  /** The name of a value in the game's config. It is yes or no, unless there are `options` or a `range`. */
  key: keyof Config & string;
  label: string;
  help?: string;
  /** The values to choose from. */
  options?: { value: string | number; label: string }[];
  /** For a whole number: the lowest and highest, which can depend on how many are playing. */
  range?: (players: number) => [lowest: number, highest: number];
  /** Any number of the options can be on. The value is a list of them. */
  many?: boolean;
}

/** Something cosmetic that every player chooses for themselves, in their own settings. */
export interface Look {
  key: string;
  label: string;
  help?: string;
  options: { value: string; label: string }[];
}

/** What a player sees: their choices, or else the first option of each. */
export function looksOf(ui: GameUI, prefs: Prefs): Looks {
  const chosen = prefs.looks[ui.id];
  return Object.fromEntries((ui.looks ?? []).map(({ key, options }) => [key, (options.find((o) => o.value === chosen?.[key]) ?? options[0]!).value]));
}

/** How the last moment of a game is shown. */
export interface Ending {
  icon: IconDefinition;
  title: string;
  /** One more line, below the `reason` from the rules. */
  text?: string;
  sound: Sound;
  /** What flies around behind it, or null for nothing. */
  flurry: FlurryProps | null;
  /** Two colours that light the screen in turn, such as those of a police car. */
  lights?: [string, string];
}

/** The browser half of a game. Only `id` and `Board` are required. */
export interface GameUI<View = any, Action = any, Config = any> {
  /** The same id as in the game's rules. */
  id: string;
  /** Shown next to the game's name in the list of games. */
  icon?: IconDefinition;
  /** A picture of the game being played, 16 by 10. */
  cover?: string;
  Board: ComponentType<BoardProps<View, Action, Config>>;
  /** Yes or no choices and drop-down lists, drawn by the library. */
  settings?: Setting<Config>[];
  /** Choices that change only what one player sees, such as the texture of cards. Each starts with its first option. */
  looks?: Look[];
  /** Your own form, shown below `settings`, for anything the library cannot draw. */
  Settings?: ComponentType<SettingsProps<Config>>;
  /** How to play, shown from the menu. */
  howToPlay?: ReactNode;
  /** Teaches the game by playing it, before a real game. Loaded when it is needed. */
  walkthrough?: () => Promise<Walkthrough>;
  /** Replaces the status text in the bar, such as "Round 2 of 5". */
  Status?: ComponentType<BoardProps<View, Action, Config>>;
  /** Shown next to each player's name during the game, such as their score. */
  PlayerStatus?: ComponentType<BoardProps<View, Action, Config> & { id: PlayerId }>;
  /** Details for the end of the game, such as a ScoreTable. Opens by itself when the game ends. */
  Summary?: ComponentType<BoardProps<View, Action, Config>>;
  /** What to change about the screen that says how the game ended. `won` is how this player did, or for people watching, whether anyone won. */
  ending?: (props: BoardProps<View, Action, Config>, won: boolean) => Partial<Ending>;
  /** Go straight back to the room when the game ends, for games with nothing left to look at. */
  endsInRoom?: boolean;
  /** Override the shared look, for example `{ "--bg-accent": "#b3261e" }`. */
  theme?: Record<`--${string}`, string> & { colorScheme?: "light" | "dark" };
  /** Let the board touch the edges, for a table that is looked around rather than scrolled. */
  edgeToEdge?: boolean;
  /** Give the board the whole screen below the bar. */
  fullscreen?: boolean;
}

export function defineGameUI<View, Action, Config>(ui: GameUI<View, Action, Config>): GameUI<View, Action, Config> {
  return ui;
}

const ClientContext = createContext<GameClient<any, any, any> | null>(null);
export const ClientProvider = ClientContext.Provider;

export function useClient(): GameClient<any, any, any> {
  const client = useContext(ClientContext);
  if (!client) throw new Error("This has to be inside <GameApp>");
  return client;
}

export function useClientState() {
  const client = useClient();
  return useSyncExternalStore(client.subscribe, client.getState);
}

/** Runs a request and shows the reason if it fails. Resolves to whether it worked. */
export function useAttempt(): (request: () => Promise<unknown>) => Promise<boolean> {
  const toast = useToast();
  return async (request) => {
    try {
      await request();
      return true;
    } catch (error) {
      playSound("refuse");
      toast(error instanceof Error ? error.message : "Something went wrong");
      return false;
    }
  };
}

export function playerInfo(room: RoomSnapshot, me: PlayerId | null) {
  return (id: PlayerId): PlayerInfo => {
    const member = room.members.find((m) => m.id === id);
    return {
      id,
      name: member?.name ?? "Someone who left",
      color: member ? playerColor(room.teams ? member.team : member.color) : "var(--bg-muted)",
      connected: member?.connected ?? false,
      isMe: id === me,
      bot: !!member?.bot,
      team: room.teams && member ? member.team : null,
    };
  };
}

/** Whether the game goes on without one of its players. */
export const survivesLeaving = ({ gameInfo, game }: RoomSnapshot) =>
  gameInfo.canLeave && game!.players.length > gameInfo.minPlayers;

/** Time left on one of the game's timers. Stands still while the game is paused. */
export function Timer({ name }: { name: string }) {
  const client = useClient();
  useClientState();
  const [, tick] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(interval);
  }, []);
  const left = client.timeLeft(name);
  if (left === null) return null;
  const seconds = Math.ceil(left / 1000);
  return (
    <span className={`bg-timer ${seconds <= 10 ? "bg-timer-low" : ""}`} role="timer">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}

export const themeStyle = (ui: GameUI | undefined) => ui?.theme as CSSProperties | undefined;
