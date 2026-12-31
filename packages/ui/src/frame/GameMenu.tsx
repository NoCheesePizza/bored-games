import type { GameInfo } from "@bored/client";
import {
  faArrowLeft,
  faBookOpen,
  faGear,
  faPlay,
  faPlus,
  faRankingStar,
  faRightFromBracket,
} from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { Button, Dialog } from "../blocks/basics.js";
import { Icon } from "../blocks/icon.js";
import { themeStyle, useClient, useClientState, type GameUI } from "./context.js";
import { JoinPanel, Saves, ServerNotice, useEnter } from "./Enter.js";
import { playerCount } from "./Home.js";
import { LeaderboardDialog } from "./Leaderboard.js";
import { NameField, PersonalSettingsDialog } from "./PersonalSettings.js";

export interface GameMenuProps {
  ui: GameUI;
  info: GameInfo;
  /** Whether Play has been chosen. */
  playing: boolean;
  onPlay: () => void;
  onBack: () => void;
}

/** The main menu, which is the same for every game apart from its colours. */
export function GameMenu({ ui, info, playing, onPlay, onBack }: GameMenuProps) {
  const [dialog, setDialog] = useState<"leaderboard" | "rules" | "settings" | null>(null);
  const close = () => setDialog(null);
  return (
    <div className="bg-menu" style={themeStyle(ui)}>
      {playing ? (
        <PlayPage info={info} onBack={onBack} />
      ) : (
        <main className="bg-menu-main">
          <header>
            {ui.icon && <Icon icon={ui.icon} />}
            <h1>{info.name}</h1>
            <p className="bg-muted">{playerCount(info)}</p>
          </header>
          <nav>
            <Button kind="primary" icon={faPlay} wide onClick={onPlay}>
              Play
            </Button>
            <Button icon={faRankingStar} wide onClick={() => setDialog("leaderboard")}>
              Leaderboard
            </Button>
            {ui.howToPlay && (
              <Button icon={faBookOpen} wide onClick={() => setDialog("rules")}>
                How to play
              </Button>
            )}
            <Button icon={faGear} wide onClick={() => setDialog("settings")}>
              Settings
            </Button>
            <Button icon={faRightFromBracket} wide onClick={onBack}>
              Quit
            </Button>
          </nav>
        </main>
      )}
      {dialog === "leaderboard" && <LeaderboardDialog gameId={ui.id} onClose={close} />}
      {dialog === "settings" && <PersonalSettingsDialog onClose={close} />}
      {dialog === "rules" && (
        <Dialog title="How to play" onClose={close}>
          {ui.howToPlay}
        </Dialog>
      )}
    </div>
  );
}

function PlayPage({ info, onBack }: { info: GameInfo; onBack: () => void }) {
  const client = useClient();
  const saves = useClientState().saves.filter((save) => save.gameId === info.id);
  const { ready, enter } = useEnter();
  return (
    <main className="bg-page">
      <div className="bg-row bg-spread">
        <h1>{info.name}</h1>
        <Button icon={faArrowLeft} onClick={onBack}>
          Back
        </Button>
      </div>
      <ServerNotice />
      <section className="bg-panel">
        <NameField />
      </section>
      <div className="bg-columns">
        <section className="bg-panel">
          <h2>Start a new room</h2>
          <p>{info.maxPlayers === 1 ? "Play on your own." : "You get a code to share with your friends."}</p>
          <Button
            kind="primary"
            icon={faPlus}
            disabled={!ready}
            onClick={() => void enter((name) => client.createRoom(info.id, name))}
          >
            Create room
          </Button>
        </section>
        <JoinPanel />
      </div>
      <Saves saves={saves} />
    </main>
  );
}
