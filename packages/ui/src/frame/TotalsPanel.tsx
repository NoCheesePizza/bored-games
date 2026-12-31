import type { RoomSnapshot } from "@bored/client";
import { faRotateLeft } from "@fortawesome/free-solid-svg-icons";
import { Button } from "../blocks/basics.js";
import { TotalsTable } from "../blocks/tables.js";
import { playerInfo, useAttempt, useClient, useClientState } from "./context.js";

/** Everyone's points added up over every game in this room, which the leader can reset. */
export function TotalsPanel({ room }: { room: RoomSnapshot }) {
  const client = useClient();
  const { playerId } = useClientState();
  const attempt = useAttempt();
  const { totals } = room;
  if (!totals) return null;
  return (
    <div className="bg-stack">
      <div className="bg-row bg-spread">
        <h2>
          Total after {totals.games} {totals.games === 1 ? "game" : "games"}
        </h2>
        {room.leaderId === playerId && room.status !== "playing" && (
          <Button
            small
            icon={faRotateLeft}
            onClick={() => {
              if (confirm("Set everyone's total back to 0?")) void attempt(() => client.resetTotals());
            }}
          >
            Reset
          </Button>
        )}
      </div>
      <TotalsTable totals={totals} player={playerInfo(room, playerId)} />
    </div>
  );
}
