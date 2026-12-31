import type { RoomSnapshot } from "@bored/client";
import { Component, useState, type ReactNode } from "react";
import { Button, Dialog } from "../blocks/basics.js";
import { PlayerBadge } from "../blocks/players.js";
import {
  playerInfo,
  themeStyle,
  Timer,
  useAttempt,
  useClient,
  useClientState,
  type BoardProps,
  type GameUI,
} from "./context.js";
import { Invite, LeaveButton, MemberList, SpectateToggle } from "./Room.js";

const listNames = (names: string[]) => new Intl.ListFormat("en", { type: "conjunction" }).format(names);

export function Play({ room, ui }: { room: RoomSnapshot; ui: GameUI }) {
  const client = useClient();
  const { playerId } = useClientState();
  const attempt = useAttempt();
  const [dialog, setDialog] = useState<"menu" | "rules" | null>(null);
  const game = room.game!;
  const player = playerInfo(room, playerId);
  const players = game.players.map(player);
  const isLeader = room.leaderId === playerId;
  const missing = players.filter((p) => !p.connected);

  const board: BoardProps = {
    view: game.view,
    config: room.config,
    me: game.players.includes(playerId!) ? playerId : null,
    players,
    player,
    canAct: game.canAct && !game.paused,
    active: game.active,
    act: (action) => attempt(() => client.act(action)),
    result: game.result,
  };

  return (
    <div className={`bg-play ${ui.fullscreen ? "bg-play-minimal" : ""}`} style={themeStyle(ui)}>
      <header className="bg-bar">
        <div className="bg-bar-status" role="status">
          {ui.Status && !game.result ? <ui.Status {...board} /> : <DefaultStatus {...board} />}
        </div>
        {game.timers.map((timer) => (
          <Timer key={timer.name} name={timer.name} />
        ))}
        <Button onClick={() => setDialog("menu")}>Menu</Button>
      </header>

      <div className="bg-strip">
        {players.map((p) => (
          <PlayerBadge key={p.id} player={p} active={game.active.includes(p.id)}>
            {game.result?.scores?.[p.id] !== undefined && <strong>{game.result.scores[p.id]}</strong>}
          </PlayerBadge>
        ))}
      </div>

      <div className="bg-alerts">
        {game.paused && (
          <div className="bg-notice">
            {missing.length > 0 ? `Paused. Waiting for ${listNames(missing.map((p) => p.name))}.` : "Paused."}
            <Button onClick={() => void attempt(() => client.setPaused(false))}>
              {missing.length > 0 ? "Carry on without waiting" : "Carry on"}
            </Button>
          </div>
        )}
        {game.result && (
          <div className="bg-panel">
            <span>
              {game.result.reason && `${game.result.reason}. `}
              {isLeader ? "Play again?" : `Waiting for ${player(room.leaderId).name} to choose what is next.`}
            </span>
            {isLeader && (
              <span className="bg-row">
                <Button kind="primary" onClick={() => void attempt(() => client.start())}>
                  Play again
                </Button>
                <Button onClick={() => void attempt(() => client.backToLobby())}>Back to lobby</Button>
              </span>
            )}
          </div>
        )}
      </div>

      <main className="bg-stage">
        <BoardGuard>
          <ui.Board {...board} />
        </BoardGuard>
      </main>

      {dialog === "menu" && (
        <Dialog title={room.gameInfo.name} onClose={() => setDialog(null)}>
          <Invite code={room.code} />
          <MemberList room={room} />
          {room.status === "finished" && <SpectateToggle room={room} />}
          <div className="bg-row">
            {ui.howToPlay && <Button onClick={() => setDialog("rules")}>How to play</Button>}
            {!game.result && !game.paused && (
              <Button
                onClick={() => {
                  setDialog(null);
                  void attempt(() => client.setPaused(true));
                }}
              >
                Pause
              </Button>
            )}
            {isLeader && !game.result && (
              <Button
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
      {dialog === "rules" && (
        <Dialog title="How to play" onClose={() => setDialog(null)}>
          {ui.howToPlay}
        </Dialog>
      )}
    </div>
  );
}

function DefaultStatus({ result, player, canAct, active, me }: BoardProps) {
  if (result) {
    if (result.winners.length === 0) return "Nobody won";
    if (me && result.winners.includes(me)) return result.winners.length > 1 ? "You won together!" : "You won!";
    return `${listNames(result.winners.map((id) => player(id).name))} won`;
  }
  if (canAct) return "Your turn";
  if (active.length === 0) return "Waiting";
  if (active.length > 3) return `Waiting for ${active.length} players`;
  return `Waiting for ${listNames(active.map((id) => player(id).name))}`;
}

/** A bug in one game's board should not take away the menu. */
class BoardGuard extends Component<{ children: ReactNode }, { broken: boolean }> {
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
