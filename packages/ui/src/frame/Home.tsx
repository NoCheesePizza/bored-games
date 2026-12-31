import { useState } from "react";
import { Button } from "../blocks/basics.js";
import { Icon } from "../blocks/icon.js";
import { useClientState, type GameUI } from "./context.js";
import { JoinPanel, Saves, ServerNotice } from "./Enter.js";
import { NameField } from "./PersonalSettings.js";

const WHY_LEFT = {
  none: "The server restarted. Your game is saved below, so you can pick it up where it stopped.",
  closed: "The room closed because everyone was away. You can still resume it below.",
  kicked: "The leader removed you from the room.",
};

/** The list of games. */
export function Home({ games, onOpen }: { games: GameUI[]; onOpen: (gameId: string) => void }) {
  const { saves, leftBecause, games: running } = useClientState();
  const available = (running ?? []).filter((info) => games.some((ui) => ui.id === info.id));
  const [invited] = useState(() => location.hash.length > 1);
  const why = leftBecause && leftBecause !== "left" ? WHY_LEFT[leftBecause] : null;

  const join = (
    <div className="bg-columns">
      <section className="bg-panel">
        <NameField />
      </section>
      <JoinPanel />
    </div>
  );

  return (
    <main className="bg-page">
      <h1>Bored Games</h1>
      <ServerNotice />
      {why && (leftBecause === "kicked" || saves.length > 0) && <p className="bg-notice">{why}</p>}
      {invited && join}
      {saves.length > 0 && <Saves saves={saves} />}

      <section className="bg-panel">
        <h2>Games</h2>
        <div className="bg-choices">
          {available.map((game) => {
            const icon = games.find((ui) => ui.id === game.id)?.icon;
            return (
              <Button key={game.id} className="bg-choice" onClick={() => onOpen(game.id)}>
                {icon && <Icon icon={icon} />}
                <span>
                  {game.name}
                  <small>{playerCount(game)}</small>
                </span>
              </Button>
            );
          })}
        </div>
        {available.length === 0 && (
          <p className="bg-muted">{running ? "No games are switched on." : "Games appear once the server is awake."}</p>
        )}
      </section>

      {!invited && join}
      {saves.length === 0 && <Saves saves={[]} />}
    </main>
  );
}

export function playerCount({ minPlayers, maxPlayers }: { minPlayers: number; maxPlayers: number }): string {
  if (minPlayers === maxPlayers) return maxPlayers === 1 ? "1 player" : `${maxPlayers} players`;
  return `${minPlayers} to ${maxPlayers} players`;
}
