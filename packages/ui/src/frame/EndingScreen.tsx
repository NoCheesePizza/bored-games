import { faArrowLeft, faEye, faFlagCheckered, faRankingStar, faTrophy } from "@fortawesome/free-solid-svg-icons";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { Button } from "../blocks/basics.js";
import { Flurry } from "../blocks/effects.js";
import { Icon } from "../blocks/icon.js";
import { Names } from "../blocks/players.js";
import { playSound } from "../sound.js";
import type { BoardProps, Ending, GameUI } from "./context.js";
import { resultText } from "./Play.js";

/** Long enough to see the last move land on the table. */
const LAST_LOOK_MS = 1500;

export interface EndingScreenProps {
  ui: GameUI;
  board: BoardProps;
  /** Look at the table as it was left. */
  onTable: () => void;
  /** Null if the game has no score details. */
  onScores: (() => void) | null;
  onLeave: () => void;
}

/** Says how and why the game ended, and stays until this player presses a button. */
export function EndingScreen({ ui, board, onTable, onScores, onLeave }: EndingScreenProps) {
  const result = board.result!;
  const won = board.me ? result.winners.includes(board.me) : result.winners.length > 0;
  const ending: Ending = {
    icon: won ? faTrophy : faFlagCheckered,
    title: resultText(result, board.player, board.me),
    sound: won ? "fanfare" : "end",
    flurry: won ? { motion: "burst", colors: board.players.map((p) => p.color).concat("var(--bg-accent)") } : null,
    ...ui.ending?.(board, won),
  };

  const [shown, setShown] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const timeout = setTimeout(() => setShown(true), LAST_LOOK_MS);
    return () => clearTimeout(timeout);
  }, []);
  useEffect(() => {
    if (!shown) return;
    const element = dialog.current!;
    element.showModal();
    playSound(ending.sound);
    return () => element.close();
  }, [shown]);

  if (!shown) return null;
  return (
    <dialog
      ref={dialog}
      className={`bg-ending ${won ? "bg-ending-won" : "bg-ending-lost"}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onTable();
      }}
    >
      {won && <div className="bg-ending-rays" />}
      {ending.lights && (
        <div className="bg-ending-lights">
          {ending.lights.map((color) => <i key={color} style={{ "--light": color } as CSSProperties} />)}
        </div>
      )}
      {ending.flurry && <Flurry {...ending.flurry} />}
      <div className="bg-ending-card">
        <span className="bg-ending-icon">
          <Icon icon={ending.icon} />
        </span>
        <h2 id={titleId}><Names>{ending.title}</Names></h2>
        <p><Names>{result.reason ?? "The game is over."}</Names></p>
        {ending.text && <p className="bg-muted"><Names>{ending.text}</Names></p>}
        <div className="bg-row bg-ending-buttons">
          <Button icon={faEye} onClick={onTable}>
            See the table
          </Button>
          {onScores ? (
            <Button kind="primary" icon={faRankingStar} onClick={onScores}>
              See the scores
            </Button>
          ) : (
            <Button kind="primary" icon={faArrowLeft} onClick={onLeave}>
              Back to room
            </Button>
          )}
        </div>
      </div>
    </dialog>
  );
}
