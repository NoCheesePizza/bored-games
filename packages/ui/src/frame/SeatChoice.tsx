import type { RoomSnapshot } from "@bored/client";
import { faChair, faEye } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { Button, Dialog } from "../blocks/basics.js";
import { mention, PlayerBadge } from "../blocks/players.js";
import { playerInfo, useAttempt, useClient, useClientState } from "./context.js";

/** For someone without a seat in the game being played: take over from a player who is gone, or watch. */
export function SeatChoice({ room }: { room: RoomSnapshot }) {
  const client = useClient();
  const { playerId } = useClientState();
  const attempt = useAttempt();
  const game = room.game!;
  const seated = game.players.includes(playerId!);
  const seats = game.players.map(playerInfo(room, playerId));
  const gone = seats.filter((p) => !p.connected);
  const free = seats.filter((p) => room.members.find((m) => m.id === p.id)?.seatOpen);
  const [wasSeated, setWasSeated] = useState(seated);
  const [choosing, setChoosing] = useState(!seated && free.length > 0);
  if (seated !== wasSeated) {
    setWasSeated(seated);
    // Someone else took their seat while they were gone.
    setChoosing(!seated);
  }
  const justWatching = room.members.find((m) => m.id === playerId)?.spectating;
  if (seated || justWatching || game.result) return null;

  return (
    <>
      <div className="bg-notice">
        You are watching until the next game.
        {free.length === 0 && gone.length > 0 && " Someone just lost connection. You can take their seat if they are not back in a minute."}
        {free.length > 0 && (
          <Button small icon={faChair} onClick={() => setChoosing(true)}>
            Take a seat
          </Button>
        )}
      </div>
      {choosing && (
        <Dialog title="This game has already started" onClose={() => setChoosing(false)}>
          <p>
            {free.length > 0
              ? "You can take over from a bot, or from someone who is disconnected, with everything they have. They cannot get their seat back while you have it."
              : "Every seat is taken, so you can only watch for now."}
          </p>
          <ul className="bg-list">
            {free.map((player) => (
              <li key={player.id}>
                <PlayerBadge player={player} />
                <Button
                  kind="primary"
                  icon={faChair}
                  onClick={() => void attempt(() => client.takeSeat(player.id))}
                >
                  {`Take over from ${mention(player)}`}
                </Button>
              </li>
            ))}
          </ul>
          <Button icon={faEye} onClick={() => setChoosing(false)}>
            Watch
          </Button>
        </Dialog>
      )}
    </>
  );
}
