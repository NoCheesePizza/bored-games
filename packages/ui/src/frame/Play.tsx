import { faArrowLeft, faBars, faBookOpen, faEye, faGear, faPause, faPlay, faRankingStar, faStop, faVolumeHigh, faVolumeXmark } from "@fortawesome/free-solid-svg-icons";
import type { GameResult, RoomSnapshot } from "@bored/client";
import { Component, useEffect, useState, type ReactNode } from "react";
import { Button, Dialog } from "../blocks/basics.js";
import { setPref, usePrefs } from "../prefs.js";
import { mention, Names, PlayerTag } from "../blocks/players.js";
import { useSoundWhen } from "../sound.js";
import {
  playerInfo,
  themeStyle,
  Timer,
  useAttempt,
  useClient,
  useClientState,
  type BoardProps,
  type GameUI,
  looksOf,
} from "./context.js";
import { Curtain } from "./Curtain.js";
import { EndingScreen } from "./EndingScreen.js";
import { GestureProvider, type GestureLink } from "./gestures.js";
import { PersonalSettingsDialog } from "./PersonalSettings.js";
import { SeatChoice } from "./SeatChoice.js";
import { TotalsPanel } from "./TotalsPanel.js";
import { Invite, LeaveButton, MemberList, SkipButton } from "./Room.js";

export const listNames = (names: string[]) => new Intl.ListFormat("en", { type: "conjunction" }).format(names);

export function Play({ room, ui, onClose }: { room: RoomSnapshot; ui: GameUI; onClose: () => void }) {
  const client = useClient();
  const { playerId } = useClientState();
  const attempt = useAttempt();
  /** Whether this player has done something since their turn began. */
  const [moved, setMoved] = useState(false);
  const [dialog, setDialog] = useState<"menu" | "rules" | "summary" | "settings" | null>(null);
  /** Whether this player has yet to see how the game ended. Someone who comes back later does not need to. */
  const [ending, setEnding] = useState(false);
  const [ended, setEnded] = useState(!!room.game!.result);
  const game = room.game!;
  if (!!game.result !== ended) {
    setEnded(!!game.result);
    setDialog(null);
    setEnding(!!game.result);
  }
  const player = playerInfo(room, playerId);
  const players = game.players.map(player);
  const missing = players.filter((p) => !p.connected);

  /** Holding everyone up while they are gone. */
  const absent = game.paused || game.result ? [] : missing.filter((p) => game.active.includes(p.id));

  const isHost = room.hostId === playerId;
  const board: BoardProps = {
    view: game.view,
    config: room.config,
    me: game.players.includes(playerId!) ? playerId : null,
    players,
    player,
    canAct: game.canAct && !game.paused,
    active: game.active,
    hosts: isHost || !game.players.includes(room.hostId),
    host: player(room.hostId),
    act: async (action) => {
      const worked = await attempt(() => client.act(action));
      if (worked) setMoved(true);
      return worked;
    },
    result: game.result,
    totals: room.totals,
    looks: looksOf(ui, usePrefs()),
  };

  const isWatched = board.me !== null && room.members.some((m) => m.connected && !game.players.includes(m.id));
  const gestures: GestureLink = {
    share: isWatched ? client.shareGesture : null,
    watched: board.me === null ? client.getGestures : null,
    players,
    active: game.result ? [] : game.active,
  };

  /** In some games everyone can do something at any time, such as talk about a trade. */
  const isWaitedFor = board.canAct && (board.active.length === 0 || board.active.includes(board.me!));
  // Their turn starts anew.
  useEffect(() => setMoved(false), [isWaitedFor]);
  useSoundWhen("turn", isWaitedFor, { atStart: true });

  return (
    // Somebody playing alone knows that it is their turn.
    <div className={`bg-play ${ui.edgeToEdge ? "bg-play-edge" : ""} ${isWaitedFor && players.length > 1 ? `bg-my-turn ${moved ? "" : "bg-my-turn-new"}` : ""}`} style={themeStyle(ui)}>
      <header className="bg-bar">
        <div className="bg-bar-status" role="status">
          {ui.Status && !game.result ? <ui.Status {...board} /> : <DefaultStatus {...board} />}
        </div>
        {game.timers
          .filter((timer) => !timer.name.startsWith("_"))
          .map((timer) => (
            <Timer key={timer.name} name={timer.name} />
          ))}
        <MuteButton />
        <Button icon={faBars} onClick={() => setDialog("menu")}>
          <span className="bg-bar-word">Menu</span>
        </Button>
      </header>

      <div className="bg-alerts">
        <SeatChoice room={room} />
        {game.paused && (
          <div className="bg-notice">
            <span><Names>{missing.length > 0 ? `Paused. Waiting for ${listNames(missing.map(mention))}.` : "Paused."}</Names></span>
            <Button icon={faPlay} onClick={() => void attempt(() => client.setPaused(false))}>
              {missing.length > 0 ? "Carry on without waiting" : "Carry on"}
            </Button>
          </div>
        )}
        {isHost && room.gameInfo.canSkip && absent.map((p) => (
          <div key={p.id} className="bg-notice">
            <span><PlayerTag player={p} /> is disconnected, and it is their turn.</span>
            <SkipButton player={p} />
          </div>
        ))}
        {game.result && !ending && (
          <div className="bg-panel">
            <span>{game.result.reason ?? "The game is over."}</span>
            <span className="bg-row">
              <Button icon={faRankingStar} onClick={() => setDialog("summary")}>
                Scores
              </Button>
              <Button kind="primary" icon={faArrowLeft} onClick={onClose}>
                Back to room
              </Button>
            </span>
          </div>
        )}
      </div>

      <main className="bg-stage">
        <BoardGuard>
          <Curtain heavy={ui.edgeToEdge} icon={ui.icon} title={room.gameInfo.name}>
            <GestureProvider value={gestures}>
              <ui.Board {...board} />
            </GestureProvider>
          </Curtain>
        </BoardGuard>
      </main>

      {ending && (
        <EndingScreen
          ui={ui}
          board={board}
          onTable={() => setEnding(false)}
          onScores={
            ui.Summary
              ? () => {
                  setEnding(false);
                  setDialog("summary");
                }
              : null
          }
          onLeave={onClose}
        />
      )}
      {dialog === "menu" && (
        <Dialog title={room.gameInfo.name} onClose={() => setDialog(null)}>
          <Invite code={room.code} />
          <MemberList room={room} />
          <div className="bg-row">
            {ui.howToPlay && (
              <Button icon={faBookOpen} onClick={() => setDialog("rules")}>
                How to play
              </Button>
            )}
            <Button icon={faGear} onClick={() => setDialog("settings")}>
              Settings
            </Button>
            {!game.result && !game.paused && (
              <Button
                icon={faPause}
                onClick={() => {
                  setDialog(null);
                  void attempt(() => client.setPaused(true));
                }}
              >
                Pause
              </Button>
            )}
            {isHost && !game.result && (
              <Button
                icon={faStop}
                onClick={() => {
                  if (confirm("End this game for everyone?")) void attempt(() => client.backToLobby());
                }}
              >
                End game
              </Button>
            )}
            <LeaveButton room={room} />
          </div>
        </Dialog>
      )}
      {dialog === "summary" && game.result && (
        <Dialog title="Scores" onClose={() => setDialog(null)}>
          {ui.Summary && <ui.Summary {...board} />}
          <TotalsPanel room={room} />
          <div className="bg-row bg-wide-buttons">
            <Button icon={faEye} onClick={() => setDialog(null)}>
              See the table
            </Button>
            <Button kind="primary" icon={faArrowLeft} onClick={onClose}>
              Back to room
            </Button>
          </div>
          {!ui.Summary && !room.totals && <p className="bg-muted">The total is back to 0.</p>}
        </Dialog>
      )}
      {dialog === "settings" && <PersonalSettingsDialog ui={ui} onClose={() => setDialog(null)} />}
      {dialog === "rules" && (
        <Dialog title="How to play" onClose={() => setDialog(null)}>
          {ui.howToPlay}
        </Dialog>
      )}
    </div>
  );
}

export function MuteButton() {
  const { muted } = usePrefs();
  return (
    <Button icon={muted ? faVolumeXmark : faVolumeHigh} iconOnly onClick={() => setPref("muted", !muted)}>
      {muted ? "Turn sound on" : "Turn sound off"}
    </Button>
  );
}

export function resultText({ winners }: GameResult, player: BoardProps["player"], me: string | null): string {
  if (winners.length === 0) return "Nobody won";
  if (me && winners.includes(me)) return winners.length > 1 ? "You won together!" : "You won!";
  return `${listNames(winners.map((id) => mention(player(id))))} won`;
}

function DefaultStatus({ result, player, canAct, active, me }: BoardProps) {
  if (result) return <Names>{resultText(result, player, me)}</Names>;
  if (canAct) return "Your turn";
  if (active.length === 0) return "Waiting";
  if (active.length > 3) return `Waiting for ${active.length} players`;
  return <Names>{`Waiting for ${listNames(active.map((id) => mention(player(id))))}`}</Names>;
}

/** A bug in one game's board should not take away the menu. */
export class BoardGuard extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  override render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div className="bg-stack">
        <p>This game hit a problem showing its board. The game itself is still running.</p>
        <Button onClick={() => this.setState({ broken: false })}>Try again</Button>
      </div>
    );
  }
}
