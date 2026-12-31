import type { ReactNode } from "react";

/** Tells the player what to do now. Put buttons for their choices inside. */
export function Prompt({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="bg-prompt" role="status">
      {text}
      {children && <div className="bg-row">{children}</div>}
    </div>
  );
}
