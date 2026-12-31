import { faDownload, faPlay, faRightToBracket, faTrash, faUpload } from "@fortawesome/free-solid-svg-icons";
import type { SaveSummary } from "@bored/client";
import { useRef, useState } from "react";
import { Button, Field, useToast } from "../blocks/basics.js";
import { Icon } from "../blocks/icon.js";
import { useAttempt, useClient, useClientState, type GameUI } from "./context.js";

const NAME_KEY = "bored-games:name";

function savedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

const WHY_LEFT = {
  none: "The server restarted. Your game is saved below, so you can pick it up where it stopped.",
  closed: "The room closed because everyone was away. You can still resume it below.",
  kicked: "The leader removed you from the room.",
};

export function Home({ games }: { games: GameUI[] }) {
  const client = useClient();
  const { status, saves, leftBecause, games: running } = useClientState();
  const attempt = useAttempt();
  const toast = useToast();
  const [name, setName] = useState(savedName);
  const [code, setCode] = useState(() => location.hash.slice(1).toUpperCase());
  const [busy, setBusy] = useState(false);
  const online = status === "online" && !busy;

  const enter = async (request: (name: string) => Promise<unknown>) => {
    const trimmed = name.trim();
    if (!trimmed) return toast("Enter your name first");
    try {
      localStorage.setItem(NAME_KEY, trimmed);
    } catch {
      // Not remembered, which is fine.
    }
    setBusy(true);
    await attempt(() => request(trimmed));
    setBusy(false);
  };

  const available = (running ?? []).filter((info) => games.some((ui) => ui.id === info.id));
  const why = leftBecause && leftBecause !== "left" ? WHY_LEFT[leftBecause] : null;

  return (
    <main className="bg-page">
      <h1>Bored Games</h1>
      {status === "connecting" && (
        <p className="bg-notice" role="status">
          Waking up the server. This can take about a minute.
        </p>
      )}
      {why && (leftBecause === "kicked" || saves.length > 0) && <p className="bg-notice">{why}</p>}
      {saves.length > 0 && <Saves saves={saves} disabled={!online} />}

      <section className="bg-panel">
        <Field label="Your name">
          <input value={name} maxLength={24} autoComplete="nickname" onChange={(e) => setName(e.target.value)} />
        </Field>
      </section>

      <div className="bg-columns">
        <section className="bg-panel">
          <h2>Join a room</h2>
          <form
            className="bg-stack"
            onSubmit={(event) => {
              event.preventDefault();
              void enter((n) => client.joinRoom(code, n));
            }}
          >
            <Field label="Room code">
              <input
                value={code}
                maxLength={8}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
              />
            </Field>
            <Button type="submit" kind="primary" icon={faRightToBracket} disabled={!online || !code.trim()}>
              Join
            </Button>
          </form>
        </section>

        <section className="bg-panel">
          <h2>Start a new room</h2>
          <div className="bg-choices">
            {available.map((game) => (
              <Button
                key={game.id}
                className="bg-choice"
                disabled={!online}
                onClick={() => void enter((n) => client.createRoom(game.id, n))}
              >
                <GameIcon ui={games.find((ui) => ui.id === game.id)} />
                <span>
                  {game.name}
                  <small>{playerCount(game)}</small>
                </span>
              </Button>
            ))}
          </div>
          {available.length === 0 && (
            <p className="bg-muted">{running ? "No games are switched on." : "Games appear once the server is awake."}</p>
          )}
        </section>
      </div>
      {saves.length === 0 && <LoadSave />}
    </main>
  );
}

const GameIcon = ({ ui }: { ui: GameUI | undefined }) => ui?.icon && <Icon icon={ui.icon} />;

export function playerCount({ minPlayers, maxPlayers }: { minPlayers: number; maxPlayers: number }): string {
  if (minPlayers === maxPlayers) return maxPlayers === 1 ? "1 player" : `${maxPlayers} players`;
  return `${minPlayers} to ${maxPlayers} players`;
}

function Saves({ saves, disabled }: { saves: SaveSummary[]; disabled: boolean }) {
  const client = useClient();
  const attempt = useAttempt();
  return (
    <section className="bg-panel">
      <h2>Saved games</h2>
      <ul className="bg-list">
        {saves.map((save) => (
          <li key={save.uid}>
            <span>
              <strong>{save.gameName}</strong> with {save.players.join(", ")}
              <br />
              <small className="bg-muted">
                {new Date(save.savedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                {save.status !== "playing" && ", not in progress"}
              </small>
            </span>
            <span className="bg-row">
              <Button kind="primary" icon={faPlay} disabled={disabled} onClick={() => void attempt(() => client.restore(save.uid))}>
                Resume
              </Button>
              <Button icon={faDownload} onClick={() => download(save, client.exportSave(save.uid))}>
                Export
              </Button>
              <Button
                kind="danger"
                icon={faTrash}
                onClick={() => {
                  if (confirm("Delete this saved game from this device?")) client.deleteSave(save.uid);
                }}
              >
                Delete
              </Button>
            </span>
          </li>
        ))}
      </ul>
      <LoadSave />
    </section>
  );
}

function download(save: SaveSummary, text: string | null): void {
  if (text === null) return;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  link.download = `${save.gameName}-${save.code}.json`.replace(/[^\w.-]+/g, "-");
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function LoadSave() {
  const client = useClient();
  const attempt = useAttempt();
  const input = useRef<HTMLInputElement>(null);
  return (
    <div>
      <Button icon={faUpload} onClick={() => input.current!.click()}>
        Load an exported game
      </Button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) await attempt(async () => client.importSave(await file.text()));
        }}
      />
    </div>
  );
}
