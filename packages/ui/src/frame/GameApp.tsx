import type { GameClient } from "@bored/client";
import { useEffect, useLayoutEffect, useState } from "react";
import { Button, ToastProvider } from "../blocks/basics.js";
import { ClientProvider, useClient, useClientState, type GameUI } from "./context.js";
import { Home } from "./Home.js";
import { Play } from "./Play.js";
import { Walkthrough } from "./Walkthrough.js";
import { LeaveButton, Lobby } from "./Room.js";
import { useSoundWhen } from "../sound.js";

export interface GameAppProps {
  client: GameClient<any, any, any>;
  games: GameUI[];
}

/** The whole site: the list of rooms, a room, the game being played, and everything about the connection. */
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
  const { room, playerId, leftBecause } = useClientState();
  /** Whether this player is done looking at the finished game. */
  const [closed, setClosed] = useState(false);
  const code = room?.code;
  const ui = games.find((g) => g.id === room?.gameInfo.id);
  useEffect(() => {
    // Keeps the address shareable, and finds the room again if this device ever forgets who it is.
    if (code && location.hash !== `#${code}`) history.replaceState(null, "", `#${code}`);
    else if (!code && leftBecause) history.replaceState(null, "", location.pathname + location.search);
  }, [code, leftBecause]);
  useRootTheme(ui);

  const result = room?.game?.result;
  useEffect(() => {
    if (!result) setClosed(false);
  }, [!result]);
  const won = !!playerId && !!result?.winners.includes(playerId);
  // Other games have a whole screen for their ending, with a sound of its own.
  useSoundWhen("win", won && !!ui?.endsInRoom);
  useSoundWhen("end", !!result && !won && !!ui?.endsInRoom);

  if (!room) return <Home games={games} />;
  const learning = room.walkthrough && ui?.walkthrough && !room.walkthrough.skipped.includes(playerId!);
  if (learning) return <Walkthrough room={room} ui={ui} />;
  if (!room.game || (result && (ui?.endsInRoom || closed))) return <Lobby room={room} games={games} />;
  if (!ui) {
    return (
      <main className="bg-page">
        <p>This page does not know the game {room.gameInfo.name} yet. Refresh to get the latest version.</p>
        <LeaveButton room={room} />
      </main>
    );
  }
  return <Play room={room} ui={ui} onClose={() => setClosed(true)} />;
}

/** Colours the page itself as well, such as its scroll bar and what shows when scrolling past the end. */
function useRootTheme(ui: GameUI | undefined) {
  useLayoutEffect(() => {
    const { colorScheme, ...variables } = ui?.theme ?? {};
    const { style } = document.documentElement;
    style.colorScheme = colorScheme ?? "";
    for (const [name, value] of Object.entries(variables)) style.setProperty(name, value!);
    return () => {
      style.colorScheme = "";
      for (const name of Object.keys(variables)) style.removeProperty(name);
    };
  }, [ui]);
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
  if (status === "updating") {
    return (
      <div className="bg-connection bg-notice" role="status">
        The games are being updated. This page carries on by itself once that is done.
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
