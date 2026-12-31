import type { SaveSummary } from "@bored/client";
import { faDownload, faUpload } from "@fortawesome/free-solid-svg-icons";
import { useRef } from "react";
import { Button } from "../blocks/basics.js";
import { useAttempt, useClient, useClientState } from "./context.js";

/** Moves saved games between devices as files. */
export function SaveFiles() {
  const client = useClient();
  const attempt = useAttempt();
  const input = useRef<HTMLInputElement>(null);
  const saves = useClientState().saves.filter((save) => save.status !== "lobby");
  return (
    <>
      <h3>Saved games</h3>
      <p className="bg-muted">Games are saved on this device as you play. Use a file to move one to another device.</p>
      <ul className="bg-list">
        {saves.map((save) => (
          <li key={save.uid}>
            <span className="bg-lines">
              <strong>{save.gameName}</strong>
              <small className="bg-muted">{save.players.join(", ")}</small>
            </span>
            <Button small icon={faDownload} onClick={() => download(save, client.exportSave(save.uid))}>
              Export
            </Button>
          </li>
        ))}
      </ul>
      <Button icon={faUpload} onClick={() => input.current!.click()}>
        Load a saved game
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
    </>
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
