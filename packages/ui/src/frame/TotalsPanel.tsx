import type { RoomSnapshot } from "@bored/client";
import { faRotateLeft } from "@fortawesome/free-solid-svg-icons";
import { Button, Panel } from "../blocks/basics.js";
import { TotalsTable } from "../blocks/tables.js";
import { playerInfo, useAttempt, useClient, useClientState } from "./context.js";

/** Everyone's points added up over every game in this room, which the host can reset. */
export function TotalsPanel({ room }: { room: RoomSnapshot }) {
  const client = useClient();
  const { playerId } = useClientState();
  const attempt = useAttempt();
  const { totals } = room;
  if (!totals) return null;
  return (
    <Panel
      title="Scoreboard"
      note={`After ${totals.games} ${totals.games === 1 ? "game" : "games"}`}
      action={
        room.hostId === playerId && room.status !== "playing" && (
          <Button
            small
            icon={faRotateLeft}
            onClick={() => {
              if (confirm("Set everyone's total back to 0?")) void attempt(() => client.resetTotals());
            }}
          >
            Reset
          </Button>
        )
      }
    >
      <TotalsTable totals={totals} player={playerInfo(room, playerId)} />
    </Panel>
  );
}
