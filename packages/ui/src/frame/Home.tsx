import type { RoomListing } from "@bored/client";
import { faGear, faPlus, faRightToBracket, faTrash } from "@fortawesome/free-solid-svg-icons";
import { useEffect, useRef, useState } from "react";
import { Button, Field, useToast } from "../blocks/basics.js";
import { Icon } from "../blocks/icon.js";
import { playerColor, PlayerTag, PlayerTags } from "../blocks/players.js";
import { getPrefs, setPref } from "../prefs.js";
import { useAttempt, useClient, useClientState, type GameUI } from "./context.js";
import { NameField, PersonalSettingsDialog } from "./PersonalSettings.js";

const WHY_LEFT = {
  none: "The server restarted, but your game is saved. One of you can create a room and load it from Saved games, which brings everyone back.",
  closed: "That room was closed. If you were in a game, the host of a new room can load it from Saved games.",
  kicked: "The host removed you from the room.",
};

const STATUS = { lobby: "Not started", playing: "Playing", finished: "Between games" };

/** Everything outside a room: your name, and the rooms to join. */
export function Home({ games }: { games: GameUI[] }) {
  const client = useClient();
  const attempt = useAttempt();
  const toast = useToast();
  const { status, rooms, leftBecause, games: running } = useClientState();
  // Links to a room have its code in them, so only that room is shown.
  const [linked] = useState(() => (leftBecause ? "" : location.hash.slice(1).toUpperCase()));
  const [wanted, setWanted] = useState(linked);
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState(false);
  const name = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // The address still had the room this player was in, and it is gone.
    if (!linked || !leftBecause || !rooms || rooms.some((room) => room.code === linked)) return;
    setWanted((now) => (now === linked ? "" : now));
  }, [linked, leftBecause, rooms]);

  const available = (running ?? []).filter((info) => games.some((ui) => ui.id === info.id));
  const ready = status === "online" && !busy;
  const iconOf = (gameId: string) => games.find((ui) => ui.id === gameId)?.icon;
  const why = leftBecause && leftBecause !== "left" ? WHY_LEFT[leftBecause] : null;
  const terms = wanted.trim().toLowerCase();
  const found = (rooms ?? []).filter((room) =>
    [room.code, room.gameName, ...room.members].some((text) => text.toLowerCase().includes(terms)),
  );

  const enter = async (request: (name: string) => Promise<unknown>) => {
    const myName = getPrefs().name.trim();
    if (!myName) {
      toast("Enter your name first");
      name.current!.querySelector("input")!.focus();
      return;
    }
    setPref("name", myName);
    setBusy(true);
    await attempt(() => request(myName));
    setBusy(false);
  };
  const lastGame = available.find((info) => info.id === getPrefs().game) ?? available[0];

  return (
    <main className="bg-page bg-page-narrow">
      <div className="bg-row bg-spread">
        <h1>Bored Games</h1>
        <Button icon={faGear} iconOnly onClick={() => setSettings(true)}>
          Your settings
        </Button>
      </div>
      {status === "connecting" && (
        <p className="bg-notice" role="status">
          Waking up the server. This can take about a minute.
        </p>
      )}
      {why && <p className="bg-notice">{why}</p>}

      <section className="bg-panel bg-start">
        <div ref={name}>
          <NameField />
        </div>
        <Button
          kind="primary"
          icon={faPlus}
          disabled={!ready || !lastGame}
          onClick={() => void enter((name) => client.createRoom(lastGame!.id, name))}
        >
          Create room
        </Button>
      </section>

      <section className="bg-panel">
        <h2>Rooms</h2>
        <Field label="Search by code, game or player">
          <input type="search" value={wanted} autoComplete="off" onChange={(e) => setWanted(e.target.value)} />
        </Field>
        {found.length > 0 && (
          <ul className="bg-list">
            {found.map((room) => (
              <RoomRow
                key={room.uid}
                room={room}
                icon={iconOf(room.gameId)}
                ready={ready}
                onJoin={() => void enter((name) => client.joinRoom(room.code, name))}
              />
            ))}
          </ul>
        )}
        {found.length === 0 && (
          <p className="bg-muted">
            {!rooms
              ? "Rooms appear once the server is awake."
              : rooms.length === 0
                ? "There are no rooms yet. Create one, and your friends will see it here."
                : "No room matches your search."}
          </p>
        )}
      </section>

      {settings && <PersonalSettingsDialog onClose={() => setSettings(false)} />}
    </main>
  );
}

interface RoomRowProps {
  room: RoomListing;
  icon: GameUI["icon"];
  ready: boolean;
  onJoin: () => void;
}

function RoomRow({ room, icon, ready, onJoin }: RoomRowProps) {
  const client = useClient();
  const attempt = useAttempt();
  const here = room.connected === 0 ? "nobody here right now" : `${room.connected} of ${room.members.length} here`;
  return (
    <li className="bg-room">
      <Button className="bg-choice" disabled={!ready} onClick={onJoin}>
        <Icon icon={icon ?? faRightToBracket} />
        <span className="bg-lines">
          <span className="bg-row bg-spread">
            <strong><PlayerTag player={{ name: room.host, color: playerColor(room.colors?.[0] ?? 0) }} />'s room</strong>
            <span className="bg-room-code">{room.code}</span>
          </span>
          <span>
            {room.gameName}, {STATUS[room.status].toLowerCase()}
          </span>
          <small>
            <PlayerTags names={room.members} colors={room.colors} /> ({here})
          </small>
        </span>
      </Button>
      <Button
        kind="danger"
        icon={faTrash}
        iconOnly
        disabled={!ready}
        onClick={() => {
          const warning = room.connected > 0 ? ` ${room.connected} still in it will be sent out.` : "";
          if (confirm(`Close ${room.host}'s room?${warning} Games stay saved on the players' devices.`)) {
            void attempt(() => client.closeRoom(room.code));
          }
        }}
      >
        {`Close ${room.host}'s room`}
      </Button>
    </li>
  );
}
