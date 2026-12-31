import type { SaveSummary } from "@bored/client";
import { faDownload, faPlay, faRightToBracket, faTrash, faUpload } from "@fortawesome/free-solid-svg-icons";
import { useRef, useState } from "react";
import { Button, Field, useToast } from "../blocks/basics.js";
import { getPrefs, setPref } from "../prefs.js";
import { useAttempt, useClient, useClientState } from "./context.js";

/** The ways into a room, shared by the list of games and each game's menu. */
export function useEnter() {
  const attempt = useAttempt();
  const toast = useToast();
  const { status } = useClientState();
  const [busy, setBusy] = useState(false);
  return {
    ready: status === "online" && !busy,
    enter: async (request: (name: string) => Promise<unknown>) => {
      const name = getPrefs().name.trim();
      if (!name) return toast("Enter your name first");
      setPref("name", name);
      setBusy(true);
      await attempt(() => request(name));
      setBusy(false);
    },
  };
}

export function ServerNotice() {
  const { status } = useClientState();
  if (status !== "connecting") return null;
  return (
    <p className="bg-notice" role="status">
      Waking up the server. This can take about a minute.
    </p>
  );
}

export function JoinPanel() {
  const client = useClient();
  const { ready, enter } = useEnter();
  const [code, setCode] = useState(() => location.hash.slice(1).toUpperCase());
  return (
    <section className="bg-panel">
      <h2>Join a room</h2>
      <form
        className="bg-stack"
        onSubmit={(event) => {
          event.preventDefault();
          void enter((name) => client.joinRoom(code, name));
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
        <Button type="submit" kind="primary" icon={faRightToBracket} disabled={!ready || !code.trim()}>
          Join
        </Button>
      </form>
    </section>
  );
}

export function Saves({ saves }: { saves: SaveSummary[] }) {
  const client = useClient();
  const attempt = useAttempt();
  const { status } = useClientState();
  if (saves.length === 0) return <LoadSave />;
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
              <Button
                kind="primary"
                icon={faPlay}
                disabled={status !== "online"}
                onClick={() => void attempt(() => client.restore(save.uid))}
              >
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
