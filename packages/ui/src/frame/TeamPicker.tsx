import type { RoomSnapshot } from "@bored/client";
import { faArrowRight, faPlus } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { Button } from "../blocks/basics.js";
import { PlayerBadge, playerColor, teamName } from "../blocks/players.js";
import { playerInfo, useAttempt, useClient, useClientState } from "./context.js";

/** Where everyone chooses a team. The leader can also pick someone else and move them. */
export function TeamPicker({ room }: { room: RoomSnapshot }) {
  const client = useClient();
  const { playerId } = useClientState();
  const attempt = useAttempt();
  const [picked, setPicked] = useState<string | null>(null);
  const info = playerInfo(room, playerId);
  const isLeader = room.leaderId === playerId;
  const playing = room.members.filter((m) => !m.spectating);
  const moving = playing.find((m) => m.id === picked && isLeader) ?? playing.find((m) => m.id === playerId);
  const teams = [...new Set(playing.map((m) => m.team))].sort((a, b) => a - b);
  const unused = Array.from({ length: teams.length + 1 }, (_, i) => i).find((i) => !teams.includes(i))!;
  const alone = playing.filter((m) => m.team === moving?.team).length === 1;

  const move = (team: number) => {
    setPicked(null);
    void attempt(() => client.setTeam(moving!.id, team));
  };
  const someoneElse = moving && moving.id !== playerId ? moving.name : null;

  return (
    <div className="bg-stack">
      <h2>Teams</h2>
      {isLeader && <p className="bg-muted">Tap a name to move that player.</p>}
      <ul className="bg-list">
        {teams.map((team) => (
          <li key={team} className="bg-team" style={{ borderColor: playerColor(team) }}>
            <span className="bg-row">
              <strong style={{ color: playerColor(team) }}>{teamName(team)}</strong>
              {playing
                .filter((m) => m.team === team)
                .map((m) =>
                  isLeader ? (
                    <Button key={m.id} small aria-pressed={m.id === picked} onClick={() => setPicked(m.id === picked ? null : m.id)}>
                      <PlayerBadge player={info(m.id)} />
                    </Button>
                  ) : (
                    <PlayerBadge key={m.id} player={info(m.id)} />
                  ),
                )}
            </span>
            {moving && moving.team !== team && (
              <Button small icon={faArrowRight} onClick={() => move(team)}>
                {someoneElse ? `Move ${someoneElse} here` : "Join"}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {moving && !alone && (
        <Button icon={faPlus} onClick={() => move(unused)}>
          {someoneElse ? `New team for ${someoneElse}` : "New team"}
        </Button>
      )}
    </div>
  );
}
