import type { PlayerInfo } from "./players.js";

export interface ScoreTableProps {
  players: PlayerInfo[];
  /** One line for each thing that scores. A missing value shows as a dash. */
  rows: { label: string; value: (id: string) => number | undefined }[];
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
            <th key={p.id} scope="col" style={{ color: p.color }}>
              {p.name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ label, value }) => (
          <tr key={label}>
            <th scope="row">{label}</th>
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
