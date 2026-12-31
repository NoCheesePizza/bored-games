import type { GameRecord } from "@bored/client";
import { faCrown } from "@fortawesome/free-solid-svg-icons";
import { Dialog } from "../blocks/basics.js";
import { Icon } from "../blocks/icon.js";
import { useClientState } from "./context.js";

const RECENT = 10;

interface Standing {
  name: string;
  played: number;
  won: number;
  best: number | null;
}

/** Adds up results by name, so someone who switches between a phone and a computer has one line. */
export function standings(records: readonly GameRecord[]): Standing[] {
  const found = new Map<string, Standing>();
  // Newest first, so the latest spelling of a name is the one shown.
  for (const { players } of records) {
    for (const { name, won, score } of players) {
      const key = name.trim().toLowerCase();
      const line = found.get(key) ?? { name, played: 0, won: 0, best: null };
      ++line.played;
      if (won) ++line.won;
      if (score !== undefined) line.best = Math.max(line.best ?? -Infinity, score);
      found.set(key, line);
    }
  }
  return [...found.values()].sort(
    (a, b) => b.won - a.won || b.won / b.played - a.won / a.played || (b.best ?? 0) - (a.best ?? 0),
  );
}

export function LeaderboardDialog({ gameId, onClose }: { gameId: string; onClose: () => void }) {
  const records = useClientState().records.filter((r) => r.gameId === gameId);
  const lines = standings(records);
  const scored = lines.some((line) => line.best !== null);
  return (
    <Dialog title="Leaderboard" onClose={onClose}>
      {lines.length === 0 ? (
        <p>No finished games yet.</p>
      ) : (
        <>
          <table className="bg-scores">
            <thead>
              <tr>
                <th scope="col">Player</th>
                <th scope="col">Won</th>
                <th scope="col">Played</th>
                {scored && <th scope="col">Best score</th>}
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.name}>
                  <th scope="row">{line.name}</th>
                  <td>{line.won}</td>
                  <td>{line.played}</td>
                  {scored && <td>{line.best ?? "-"}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Latest games</h3>
          <ul className="bg-list">
            {records.slice(0, RECENT).map((record) => (
              <li key={record.id}>
                <span className="bg-row">
                  {[...record.players]
                    .sort((a, b) => Number(b.won) - Number(a.won) || (b.score ?? 0) - (a.score ?? 0))
                    .map((p) => (
                      <span key={p.id}>
                        {p.won && <Icon icon={faCrown} label="winner" />} {p.name}
                        {p.score !== undefined && <strong> {p.score}</strong>}
                      </span>
                    ))}
                </span>
                <small className="bg-muted">
                  {new Date(record.finishedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                </small>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="bg-muted">Results are kept on this device, and shared with friends whenever you are in a room together.</p>
    </Dialog>
  );
}
