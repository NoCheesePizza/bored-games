import type { GameClient } from "@bored/client";
import { useEffect } from "react";
import { Button, ToastProvider } from "../blocks/basics.js";
import { ClientProvider, useClient, useClientState, type GameUI } from "./context.js";
import { Home } from "./Home.js";
import { Play } from "./Play.js";
import { LeaveButton, Lobby } from "./Room.js";

export interface GameAppProps {
  client: GameClient<any, any, any>;
  games: GameUI[];
}

/** The whole site: home, room lobby, the game being played, and everything about the connection. */
export function GameApp({ client, games }: GameAppProps) {
  return (
    <ClientProvider value={client}>
      <div className="bg-app">
        <ToastProvider>
          <Screen games={games} />
          <ConnectionStatus />
        </ToastProvider>
      </div>
    </ClientProvider>
  );
}

function Screen({ games }: { games: GameUI[] }) {
  const { room } = useClientState();
  const code = room?.code;
  // Keeps the address shareable, and rejoins by link if this device ever forgets who it is.
  useEffect(() => {
    if (code) history.replaceState(null, "", `#${code}`);
  }, [code]);

  if (!room) return <Home games={games} />;
  if (!room.game) return <Lobby room={room} games={games} />;
  const ui = games.find((g) => g.id === room.gameInfo.id);
  if (!ui) {
    return (
      <main className="bg-page">
        <p>This page does not know the game {room.gameInfo.name} yet. Refresh to get the latest version.</p>
        <LeaveButton room={room} />
      </main>
    );
  }
  return <Play room={room} ui={ui} />;
}

/** Shown on top of whatever is on screen, so nothing jumps when the connection drops. */
function ConnectionStatus() {
  const client = useClient();
  const { status } = useClientState();
  if (status === "reconnecting") {
    return (
      <div className="bg-connection bg-notice" role="status">
        Connection lost, reconnecting...
      </div>
    );
  }
  if (status === "replaced") {
    return (
      <div className="bg-connection bg-notice" role="alert">
        You are playing in another tab or device.
        <Button onClick={client.takeOver}>Play here instead</Button>
      </div>
    );
  }
  return null;
}
