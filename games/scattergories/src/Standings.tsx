import type { BoardProps } from "@bored/ui";
import type { Action, Config, View } from "./rules.js";

/** Everyone's points in each round, best first. */
export function Standings({ view, players }: BoardProps<View, Action, Config>) {
  const total = (id: string) => view.totals[id] ?? 0;
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="bg-scores">
        <thead>
          <tr>
            <th scope="col">Player</th>
            {view.points.map((_, round) => (
              <th key={round} scope="col">
                Round {round + 1}
              </th>
            ))}
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {[...players]
            .sort((a, b) => total(b.id) - total(a.id))
            .map((p) => (
              <tr key={p.id}>
                <th scope="row" style={{ color: p.color }}>
                  {p.name}
                </th>
                {view.points.map((round, index) => (
                  <td key={index}>{round[p.id] ?? 0}</td>
                ))}
                <td>
                  <strong>{total(p.id)}</strong>
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}
