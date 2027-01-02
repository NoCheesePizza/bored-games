import type { RoomSnapshot, SaveSummary } from "@bored/client";
import { faDownload, faPlay, faTrash, faUpload } from "@fortawesome/free-solid-svg-icons";
import { useRef } from "react";
import { Button, Dialog } from "../blocks/basics.js";
import { PlayerTags } from "../blocks/players.js";
import { useAttempt, useClient, useClientState } from "./context.js";

/** Where the host picks a saved game for the room to carry on with. */
export function SavedGames({ room, onClose }: { room: RoomSnapshot; onClose: () => void }) {
  const client = useClient();
  const attempt = useAttempt();
  const input = useRef<HTMLInputElement>(null);
  const saves = useClientState().saves.filter((save) => save.hasGame && save.uid !== room.uid);
  const load = async (getUid: () => string | Promise<string>) => {
    if (await attempt(async () => client.loadSave(await getUid()))) onClose();
  };
  return (
    <Dialog title="Saved games" size="wide" onClose={onClose}>
      <p className="bg-muted">
        Games are saved on this device as you play. Loading one brings its players into this room, and keeps seats for
        those who are not online.
      </p>
      {saves.length === 0 && <p>There are no other saved games on this device.</p>}
      <ul className="bg-list">
        {saves.map((save) => (
          <li key={save.uid}>
            <span className="bg-lines">
              <strong>{save.gameName}</strong>
              <span><PlayerTags names={save.players} colors={save.colors} /></span>
              <small className="bg-muted">
                {new Date(save.savedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
              </small>
            </span>
            <span className="bg-row">
              <Button kind="primary" icon={faPlay} onClick={() => void load(() => save.uid)}>
                Load
              </Button>
              <Button icon={faDownload} iconOnly onClick={() => download(save, client.exportSave(save.uid))}>
                Download as a file
              </Button>
              <Button
                kind="danger"
                icon={faTrash}
                iconOnly
                onClick={() => {
                  if (confirm("Delete this saved game from this device?")) client.deleteSave(save.uid);
                }}
              >
                Delete save
              </Button>
            </span>
          </li>
        ))}
      </ul>
      <Button icon={faUpload} onClick={() => input.current!.click()}>
        Load from a file
      </Button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        aria-label="Saved game file"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void load(async () => client.importSave(await file.text()));
        }}
      />
    </Dialog>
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
