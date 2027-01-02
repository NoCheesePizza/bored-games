import { mention, type BoardProps } from "@bored/ui";
import type { View } from "./rules.js";

/** What somebody did last, in a sentence. The lantern on the table already shows whose turn it is. */
export function lastMove({ view, me, player }: Pick<BoardProps<View>, "view" | "me" | "player">): string {
  if (!view.last) return "";
  const { card, played, drew } = view.last;
  const who = view.last.player === me ? "You" : mention(player(view.last.player));
  const then = drew ? `, then drew from the ${drew === "deck" ? "deck" : `${drew} discards`}` : "";
  return `${who} ${played ? "played" : "discarded"} ${card.color} ${card.value}${then}`;
}
