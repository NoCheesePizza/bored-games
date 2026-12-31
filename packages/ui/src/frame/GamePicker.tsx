import type { GameInfo } from "@bored/client";
import { Button, Dialog } from "../blocks/basics.js";
import { Icon } from "../blocks/icon.js";
import { useClientState, type GameUI } from "./context.js";

export interface GamePickerProps {
  games: GameUI[];
  current: string;
  onPick: (gameId: string) => void;
  onClose: () => void;
}

/** Every game the server runs, with a picture of each. */
export function GamePicker({ games, current, onPick, onClose }: GamePickerProps) {
  const running = useClientState().games ?? [];
  return (
    <Dialog title="Choose a game" size="wide" onClose={onClose}>
      <div className="bg-games">
        {running.map((info) => {
          const ui = games.find((g) => g.id === info.id);
          return (
            ui && (
              <Button key={info.id} className="bg-game" aria-pressed={info.id === current} onClick={() => onPick(info.id)}>
                <GameCard ui={ui} info={info} />
              </Button>
            )
          );
        })}
      </div>
    </Dialog>
  );
}

export function GameCard({ ui, info }: { ui: GameUI | undefined; info: GameInfo }) {
  return (
    <>
      {ui?.cover ? (
        <img className="bg-cover" src={ui.cover} alt="" />
      ) : (
        <span className="bg-cover">{ui?.icon && <Icon icon={ui.icon} />}</span>
      )}
      <span className="bg-lines">
        <strong>{info.name}</strong>
        <small>{playerCount(info)}</small>
      </span>
    </>
  );
}

export function playerCount({ minPlayers, maxPlayers }: { minPlayers: number; maxPlayers: number }): string {
  if (minPlayers === maxPlayers) return maxPlayers === 1 ? "1 player" : `${maxPlayers} players`;
  return `${minPlayers} to ${maxPlayers} players`;
}
