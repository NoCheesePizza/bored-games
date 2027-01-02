import type { Totals } from "@bored/client";
import { PlayerTag, type PlayerInfo } from "./players.js";

export interface ScoreTableProps {
  players: PlayerInfo[];
  /** One line for each thing that scores, whose name can have a `color`. A missing value shows as a dash. */
  rows: { label: string; color?: string; value: (id: string) => number | undefined }[];
  total: (id: string) => number;
}

/** Where everyone's points came from, one column per player. */
export function ScoreTable({ players, rows, total }: ScoreTableProps) {
  return (
    <table className="bg-scores">
      <thead>
        <tr>
          <th />
          {players.map((p) => (
            <th key={p.id} scope="col">
              <PlayerTag player={p} />
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ label, color, value }) => (
          <tr key={label}>
            <th scope="row" style={{ color }}>{label}</th>
            {players.map((p) => (
              <td key={p.id}>{value(p.id) ?? "-"}</td>
            ))}
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">Total</th>
          {players.map((p) => (
            <td key={p.id}>{total(p.id)}</td>
          ))}
        </tr>
      </tfoot>
    </table>
  );
}

/** Points added up over every game since the last reset, best first. */
export function TotalsTable({ totals, player }: { totals: Totals; player: (id: string) => PlayerInfo }) {
  return (
    <table className="bg-scores">
      <thead>
        <tr>
          <th scope="col">Player</th>
          <th scope="col">Last game</th>
          <th scope="col">Won</th>
          <th scope="col">Total</th>
        </tr>
      </thead>
      <tbody>
        {[...totals.players]
          .sort((a, b) => b.points - a.points || b.won - a.won)
          .map(({ id, name, last, won, points }) => (
            <tr key={id}>
              <th scope="row">
                <PlayerTag player={{ name, color: player(id).color }} />
              </th>
              <td>{last === null ? "-" : `+${last}`}</td>
              <td>{won}</td>
              <td>
                <strong>{points}</strong>
              </td>
            </tr>
          ))}
      </tbody>
    </table>
  );
}
