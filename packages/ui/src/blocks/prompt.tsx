import type { ReactNode } from "react";
import { withNames } from "./players.js";

/**
 * A strip under the table that says what is going on, with buttons. It keeps the same height whatever it
 * says, so the table above it never jumps.
 */
export function Tray({ title, text, children }: { title?: string; text?: string; children?: ReactNode }) {
  if (!title && !text && !children) return null;
  return (
    <div className="bg-tray">
      <div className="bg-tray-panel">
        <div className="bg-tray-text" role="status">
          {title && <strong>{withNames(title)}</strong>}
          {text && <span>{withNames(text)}</span>}
        </div>
        <div className="bg-row">{children}</div>
      </div>
    </div>
  );
}

/** Tells the player what to do now. Put buttons for their choices inside. */
export function Prompt({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="bg-prompt" role="status">
      {withNames(text)}
      {children && <div className="bg-row">{children}</div>}
    </div>
  );
}
