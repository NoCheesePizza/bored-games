import type { GameClient } from "@bored/client";
import { useEffect, useState } from "react";
import { Button, ToastProvider } from "../blocks/basics.js";
import { ClientProvider, useClient, useClientState, type GameUI } from "./context.js";
import { GameMenu } from "./GameMenu.js";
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

/** Where someone is outside a room. Kept in the browser's history, so its back button works. */
interface Place {
  /** The game whose menu is open, or nothing for the list of games. */
  game?: string;
  playing?: boolean;
}

function usePlace() {
  const [place, setPlace] = useState<Place>(() => history.state ?? {});
  useEffect(() => {
    const update = () => setPlace(history.state ?? {});
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  return {
    place,
    open: (next: Place) => {
      history.pushState(next, "");
      setPlace(next);
    },
    /** Changes where the back button leads without adding a step. */
    replace: (next: Place, url?: string) => {
      history.replaceState(next, "", url);
      setPlace(next);
    },
  };
}

function Screen({ games }: { games: GameUI[] }) {
  const { room, games: running, leftBecause } = useClientState();
  const { place, open, replace } = usePlace();
  const code = room?.code;
  useEffect(() => {
    // Keeps the address shareable, and rejoins by link if this device ever forgets who it is.
    if (code && (location.hash !== `#${code}` || place.playing)) {
      replace(place.game ? { game: place.game } : {}, `#${code}`);
    }
  }, [code, place]);
  useEffect(() => {
    if (code) return;
    if (leftBecause === "left") replace(place, location.pathname + location.search);
    // The list of games explains what happened and offers to resume.
    else if (leftBecause) replace({});
  }, [code, leftBecause]);

  if (!room) {
    const info = running?.find((g) => g.id === place.game);
    const menu = info && games.find((g) => g.id === info.id);
    if (!menu) return <Home games={games} onOpen={(game) => open({ game })} />;
    return (
      <GameMenu
        key={info.id}
        ui={menu}
        info={info}
        playing={place.playing ?? false}
        onPlay={() => open({ ...place, playing: true })}
        onBack={() => open(place.playing ? { game: info.id } : {})}
      />
    );
  }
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
