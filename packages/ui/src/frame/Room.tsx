import { faBookOpen, faChair, faCrown, faEye, faForwardStep, faFloppyDisk, faGear, faGraduationCap, faPlay, faRightFromBracket, faRobot, faShareNodes, faTableCellsLarge, faUserXmark } from "@fortawesome/free-solid-svg-icons";
import type { RoomMember, RoomSnapshot } from "@bored/client";
import { useState } from "react";
import { Button, Dialog, Panel, useToast } from "../blocks/basics.js";
import { Icon } from "../blocks/icon.js";
import { useSoundWhen } from "../sound.js";
import { mention, Names, PlayerBadge, PlayerTag } from "../blocks/players.js";
import { playerInfo, survivesLeaving, themeStyle, useAttempt, useClient, useClientState, type GameUI } from "./context.js";
import { GameCard, GamePicker, playerCount } from "./GamePicker.js";
import { PersonalSettingsDialog } from "./PersonalSettings.js";
import { listNames, resultText } from "./Play.js";
import { setPref } from "../prefs.js";
import { SavedGames } from "./SavedGames.js";
import { TeamPicker } from "./TeamPicker.js";
import { TotalsPanel } from "./TotalsPanel.js";
import { SettingsForm } from "./SettingsForm.js";

export function Lobby({ room, games }: { room: RoomSnapshot; games: GameUI[] }) {
  const client = useClient();
  const { playerId, status } = useClientState();
  const attempt = useAttempt();
  const [dialog, setDialog] = useState<"rules" | "games" | "saves" | "settings" | null>(null);
  /** Shown while the server has not answered yet, so that several quick changes add up. */
  const [changed, setChanged] = useState<unknown>(null);
  const isHost = room.hostId === playerId;
  const ui = games.find((g) => g.id === room.gameInfo.id);
  const result = room.game?.result;
  const host = playerInfo(room, playerId)(room.hostId);
  const { minPlayers, maxPlayers } = room.gameInfo;
  const ready = room.members.filter((m) => m.connected && !m.spectating).length;
  const settings = {
    config: (isHost && changed) || (room.config as any),
    disabled: !isHost,
    onChange: async (config: unknown) => {
      setChanged(config);
      await attempt(() => client.setConfig(config));
      setChanged((latest: unknown) => (latest === config ? null : latest));
    },
  };
  useSoundWhen("join", room.members.filter((m) => m.connected).length);
  const teams = new Set(room.members.filter((m) => m.connected && !m.spectating).map((m) => m.team)).size;
  const missing = room.members.filter((m) => !m.connected && !m.spectating).map((m) => m.name);
  const learning = room.members.filter((m) => m.connected && !m.bot && !room.walkthrough?.skipped.includes(m.id)).map((m) => mention(playerInfo(room, playerId)(m.id)));
  const start = () => {
    const names = listNames(missing);
    const sure = `${names} ${missing.length === 1 ? "is" : "are"} disconnected and would miss this game. Start without them?`;
    if (room.walkthrough && !confirm("This ends the walkthrough for everyone. Start the game?")) return;
    if (missing.length === 0 || confirm(sure)) void attempt(() => client.start());
  };
  const problem =
    ready < minPlayers
      ? `Waiting for ${minPlayers - ready} more ${minPlayers - ready === 1 ? "player" : "players"}`
      : ready > maxPlayers
        ? `Too many players. ${ready - maxPlayers} must watch instead.`
        : room.teams && teams < 2
          ? "Everyone is on the same team. Make at least two."
          : null;

  return (
    <main className="bg-page" style={themeStyle(ui)}>
      <div className="bg-row bg-spread">
        <h1>{room.hostId === playerId ? "Your room" : <><PlayerTag player={playerInfo(room, playerId)(host.id)} />'s room</>}</h1>
        <span className="bg-row">
          <Button icon={faGear} iconOnly onClick={() => setDialog("settings")}>
            Your settings
          </Button>
          <LeaveButton room={room} />
        </span>
      </div>
      {result && <p className="bg-notice"><Names>{resultText(result, playerInfo(room, playerId), playerId)}</Names></p>}
      {room.notice && (
        <div className="bg-notice bg-row bg-spread">
          <span><Names>{room.notice}</Names></span>
          {room.canContinue && (
            <Button icon={faPlay} onClick={() => void attempt(() => client.continueGame())}>
              Continue last game
            </Button>
          )}
        </div>
      )}
      {ui?.walkthrough && room.walkthrough && (
        <div className="bg-notice bg-row bg-spread">
          <span><Names>{learning.length > 0 ? `${listNames(learning)} ${learning.length === 1 ? "is" : "are"} in the walkthrough.` : "The walkthrough is still open."}</Names></span>
          <Button icon={faGraduationCap} onClick={() => void attempt(() => client.skipWalkthrough(false))}>
            Join in
          </Button>
        </div>
      )}
      <div className="bg-columns">
        <div className="bg-page-column">
          <section className="bg-panel">
            <Invite code={room.code} />
          </section>
          <Panel title="Players" note={playerCount(room.gameInfo)}>
            <MemberList room={room} />
            {isHost && room.gameInfo.bots.length > 0 && (
              <AddBotButton room={room} full={room.members.filter((m) => !m.spectating).length >= maxPlayers} />
            )}
            <SpectateToggle room={room} />
          </Panel>
          {room.teams && <TeamPicker room={room} />}
          <TotalsPanel room={room} />
        </div>
        <div className="bg-page-column">
          <Panel title="Game">
            <div className="bg-current-game">
              <GameCard ui={ui} info={room.gameInfo} />
            </div>
            <div className="bg-row">
              {isHost && (
                <Button icon={faTableCellsLarge} onClick={() => setDialog("games")}>
                  Change game
                </Button>
              )}
              {isHost && (
                <Button icon={faFloppyDisk} onClick={() => setDialog("saves")}>
                  Saved games
                </Button>
              )}
              {ui?.howToPlay && (
                <Button icon={faBookOpen} onClick={() => setDialog("rules")}>
                  How to play
                </Button>
              )}
              {isHost && ui?.walkthrough && !room.walkthrough && (
                <Button icon={faGraduationCap} disabled={status !== "online"} onClick={() => void attempt(() => client.startWalkthrough())}>
                  Learn by playing
                </Button>
              )}
            </div>
          </Panel>
          {(ui?.settings || ui?.Settings) && (
            <Panel title="Settings" note={!isHost && "Only the host can change these"}>
              {ui.settings && <SettingsForm settings={ui.settings} players={Math.min(maxPlayers, Math.max(minPlayers, ready))} {...settings} />}
              {ui.Settings && <ui.Settings {...settings} />}
            </Panel>
          )}
          {isHost ? (
            <Button
              kind="primary"
              className="bg-button-start"
              icon={faPlay}
              disabled={problem !== null || status !== "online"}
              onClick={start}
            >
              Start game
            </Button>
          ) : (
            <p className="bg-centred">Waiting for <PlayerTag player={playerInfo(room, playerId)(host.id)} /> to start.</p>
          )}
          {problem && <p className="bg-muted bg-centred">{problem}</p>}
        </div>
      </div>
      {dialog === "settings" && <PersonalSettingsDialog ui={ui} onClose={() => setDialog(null)} />}
      {dialog === "saves" && isHost && <SavedGames room={room} onClose={() => setDialog(null)} />}
      {dialog === "games" && (
        <GamePicker
          games={games}
          current={room.gameInfo.id}
          onPick={(id) => {
            setDialog(null);
            setPref("game", id);
            if (id !== room.gameInfo.id) void attempt(() => client.setGame(id));
          }}
          onClose={() => setDialog(null)}
        />
      )}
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

/** For the host, to move on without someone. */
export function SkipButton({ player }: { player: { id: string; name: string } }) {
  const client = useClient();
  const attempt = useAttempt();
  return (
    <Button
      icon={faForwardStep}
      onClick={() => {
        if (confirm(`Skip ${player.name}'s turn?`)) void attempt(() => client.skipTurn(player.id));
      }}
    >
      Skip turn
    </Button>
  );
}

function AddBotButton({ room, full }: { room: RoomSnapshot; full: boolean }) {
  const client = useClient();
  const attempt = useAttempt();
  const levels = room.gameInfo.bots;
  /** Like the last one, or else not too hard and not too easy. */
  const level = room.members.findLast((m) => m.bot)?.bot ?? levels[(levels.length - 1) >> 1]!.id;
  return (
    <Button icon={faRobot} disabled={full} onClick={() => void attempt(() => client.addBot(level))}>
      Add bot
    </Button>
  );
}

/** Everyone in the room, with the actions that apply to each. */
export function MemberList({ room }: { room: RoomSnapshot }) {
  const client = useClient();
  const { playerId } = useClientState();
  const attempt = useAttempt();
  const info = playerInfo(room, playerId);
  const isHost = room.hostId === playerId;
  /** While playing, only people without a seat can take one, and only a seat in the game. */
  const playing = room.status === "playing" ? room.game!.players : null;
  const canTake = ({ id, bot }: RoomMember) => (playing ? playing.includes(id) && !playing.includes(playerId!) : !bot);
  const levels = room.gameInfo.bots;

  const canSkip = (id: string) => room.gameInfo.canSkip && !room.game?.paused && !!room.game?.active.includes(id);

  return (
    <ul className="bg-list bg-members">
      {room.members.map((member) => (
        <li key={member.id} style={{ borderColor: info(member.id).color }}>
          <PlayerBadge player={info(member.id)}>
            {member.id === room.hostId && <Icon icon={faCrown} label="host" />}
            {member.spectating && <Icon icon={faEye} label="watching" />}
          </PlayerBadge>
          <span className="bg-row">
            {member.bot && (!isHost || levels.length === 1) && <small>{levels.find((l) => l.id === member.bot)?.name}</small>}
            {member.bot && isHost && levels.length > 1 && (
              <select
                aria-label={`How good ${member.name} is`}
                value={member.bot}
                onChange={(event) => void attempt(() => client.setBotLevel(member.id, event.target.value))}
              >
                {levels.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            )}
            {member.seatOpen && canTake(member) && (
              <Button
                icon={faChair}
                onClick={() => {
                  if (member.bot || confirm(`Take over from ${member.name}? They cannot get their place back while you have it.`)) {
                    void attempt(() => client.takeSeat(member.id));
                  }
                }}
              >
                Take over
              </Button>
            )}
            {isHost && canSkip(member.id) && <SkipButton player={member} />}
            {isHost && member.id !== playerId && (
              <>
                {member.connected && !member.bot && (
                  <Button icon={faCrown} onClick={() => void attempt(() => client.makeHost(member.id))}>
                    Make host
                  </Button>
                )}
                <Button
                  kind="danger"
                  iconOnly
                  icon={faUserXmark}
                  onClick={() => {
                    const ends = playing?.includes(member.id) && !survivesLeaving(room);
                    if ((member.bot && !ends) || confirm(`Remove ${member.name} from the room?${ends ? " This ends the game." : ""}`)) void attempt(() => client.kick(member.id));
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
    <label className="bg-setting">
      <span className="bg-setting-text">
        Just watch
        <small>For example on a shared TV</small>
      </span>
      <input
        type="checkbox"
        checked={spectating}
        disabled={room.status === "playing"}
        onChange={() => void attempt(() => client.setSpectating(!spectating))}
      />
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
        if (!playing || confirm(survivesLeaving(room) ? "Leave this game? The others carry on without you." : "Leave this game? This ends it for everyone.")) {
          void attempt(() => client.leaveRoom());
        }
      }}
    >
      Leave room
    </Button>
  );
}
