import { faBookOpen, faCrown, faEye, faPlay, faRankingStar, faRightFromBracket, faShareNodes, faUserCheck, faUserXmark } from "@fortawesome/free-solid-svg-icons";
import type { RoomSnapshot } from "@bored/client";
import { useState } from "react";
import { Button, Dialog, Field, useToast } from "../blocks/basics.js";
import { Icon } from "../blocks/icon.js";
import { useSoundWhen } from "../sound.js";
import { PlayerBadge } from "../blocks/players.js";
import { playerInfo, themeStyle, useAttempt, useClient, useClientState, type GameUI } from "./context.js";
import { playerCount } from "./Home.js";
import { LeaderboardDialog } from "./Leaderboard.js";
import { TotalsPanel } from "./TotalsPanel.js";
import { SettingsForm } from "./SettingsForm.js";

export function Lobby({ room, games }: { room: RoomSnapshot; games: GameUI[] }) {
  const client = useClient();
  const { playerId, games: running, status } = useClientState();
  const attempt = useAttempt();
  const [dialog, setDialog] = useState<"rules" | "leaderboard" | null>(null);
  const isLeader = room.leaderId === playerId;
  const ui = games.find((g) => g.id === room.gameInfo.id);
  const leader = playerInfo(room, playerId)(room.leaderId);
  const { minPlayers, maxPlayers } = room.gameInfo;
  const ready = room.members.filter((m) => m.connected && !m.spectating).length;
  const settings = {
    config: room.config as any,
    disabled: !isLeader,
    onChange: (config: unknown) => void attempt(() => client.setConfig(config)),
  };
  useSoundWhen("join", room.members.filter((m) => m.connected).length);
  const problem =
    ready < minPlayers
      ? `Waiting for ${minPlayers - ready} more ${minPlayers - ready === 1 ? "player" : "players"}`
      : ready > maxPlayers
        ? `Too many players. ${ready - maxPlayers} must watch instead.`
        : null;

  return (
    <main className="bg-page" style={themeStyle(ui)}>
      <div className="bg-row bg-spread">
        <h1>{room.gameInfo.name}</h1>
        <LeaveButton room={room} />
      </div>
      {room.notice && (
        <div className="bg-notice bg-row bg-spread">
          {room.notice}
          {room.canContinue && (
            <Button icon={faPlay} onClick={() => void attempt(() => client.continueGame())}>
              Continue last game
            </Button>
          )}
        </div>
      )}
      <div className="bg-columns">
        <section className="bg-panel">
          <Invite code={room.code} />
          <h2>
            Players <small className="bg-muted">{playerCount(room.gameInfo)}</small>
          </h2>
          <MemberList room={room} />
          <SpectateToggle room={room} />
          <TotalsPanel room={room} />
        </section>
        <section className="bg-panel">
          {isLeader && (running?.length ?? 0) > 1 && (
            <Field label="Game">
              <select value={room.gameInfo.id} onChange={(e) => void attempt(() => client.setGame(e.target.value))}>
                {running!
                  .filter((info) => games.some((g) => g.id === info.id))
                  .map((info) => (
                    <option key={info.id} value={info.id}>
                      {info.name}
                    </option>
                  ))}
              </select>
            </Field>
          )}
          {(ui?.settings || ui?.Settings) && (
            <>
              <h2>Settings</h2>
              {!isLeader && <p className="bg-muted">Only the leader can change these.</p>}
              {ui.settings && <SettingsForm settings={ui.settings} {...settings} />}
              {ui.Settings && <ui.Settings {...settings} />}
            </>
          )}
          {ui?.howToPlay && (
            <Button icon={faBookOpen} onClick={() => setDialog("rules")}>
              How to play
            </Button>
          )}
          <Button icon={faRankingStar} onClick={() => setDialog("leaderboard")}>
            Leaderboard
          </Button>
          {isLeader ? (
            <Button
              kind="primary"
              icon={faPlay}
              disabled={problem !== null || status !== "online"}
              onClick={() => void attempt(() => client.start())}
            >
              Start game
            </Button>
          ) : (
            <p>Waiting for {leader.name} to start.</p>
          )}
          {problem && <p className="bg-muted">{problem}</p>}
        </section>
      </div>
      {dialog === "leaderboard" && <LeaderboardDialog gameId={room.gameInfo.id} onClose={() => setDialog(null)} />}
      {dialog === "rules" && (
        <Dialog title="How to play" onClose={() => setDialog(null)}>
          {ui!.howToPlay}
        </Dialog>
      )}
    </main>
  );
}

export function Invite({ code }: { code: string }) {
  const toast = useToast();
  const share = async () => {
    const url = `${location.origin}${location.pathname}#${code}`;
    try {
      if (navigator.share) await navigator.share({ title: "Bored Games", url });
      else {
        await navigator.clipboard.writeText(url);
        toast("Link copied");
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") toast(`Share this code: ${code}`);
    }
  };
  return (
    <div className="bg-row bg-spread">
      <span>
        Room code
        <br />
        <span className="bg-code">{code}</span>
      </span>
      <Button icon={faShareNodes} onClick={() => void share()}>
        Share link
      </Button>
    </div>
  );
}

/** Everyone in the room, with the actions that apply to each. */
export function MemberList({ room }: { room: RoomSnapshot }) {
  const client = useClient();
  const { playerId } = useClientState();
  const attempt = useAttempt();
  const info = playerInfo(room, playerId);
  const isLeader = room.leaderId === playerId;
  const iAmPlaying = room.status === "playing" && room.game!.players.includes(playerId!);

  return (
    <ul className="bg-list">
      {room.members.map((member) => (
        <li key={member.id}>
          <PlayerBadge player={info(member.id)}>
            {member.id === room.leaderId && <Icon icon={faCrown} label="leader" />}
            {member.spectating && <Icon icon={faEye} label="watching" />}
          </PlayerBadge>
          <span className="bg-row">
            {!member.connected && !iAmPlaying && (
              <Button
                icon={faUserCheck}
                onClick={() => {
                  if (confirm(`Take over as ${member.name}?`)) void attempt(() => client.claimSeat(member.id));
                }}
              >
                That's me
              </Button>
            )}
            {isLeader && member.id !== playerId && (
              <>
                {member.connected && (
                  <Button icon={faCrown} onClick={() => void attempt(() => client.makeLeader(member.id))}>
                    Make leader
                  </Button>
                )}
                <Button
                  kind="danger"
                  icon={faUserXmark}
                  onClick={() => {
                    if (confirm(`Remove ${member.name} from the room?`)) void attempt(() => client.kick(member.id));
                  }}
                >
                  Remove
                </Button>
              </>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function SpectateToggle({ room }: { room: RoomSnapshot }) {
  const client = useClient();
  const { playerId } = useClientState();
  const attempt = useAttempt();
  const spectating = room.members.find((m) => m.id === playerId)?.spectating ?? false;
  return (
    <label className="bg-row">
      <input
        type="checkbox"
        checked={spectating}
        disabled={room.status === "playing"}
        onChange={() => void attempt(() => client.setSpectating(!spectating))}
      />
      Just watch, for example on a shared TV
    </label>
  );
}

export function LeaveButton({ room }: { room: RoomSnapshot }) {
  const client = useClient();
  const { playerId } = useClientState();
  const attempt = useAttempt();
  const playing = room.status === "playing" && room.game!.players.includes(playerId!);
  return (
    <Button
      kind="danger"
      icon={faRightFromBracket}
      onClick={() => {
        if (!playing || confirm("Leave this game? It may end for everyone else.")) {
          void attempt(() => client.leaveRoom());
        }
      }}
    >
      Leave room
    </Button>
  );
}
