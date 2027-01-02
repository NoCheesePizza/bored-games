import { mention, type BoardProps } from "@bored/ui";
import type { View } from "./rules.js";

/** What somebody did last, in a sentence. The lantern on the table already shows whose turn it is. */
export function lastMove({ view, me, player }: Pick<BoardProps<View>, "view" | "me" | "player">): string {
  if (!view.last) return "";
  const { card, played, drew } = view.last;
  const who = view.last.player === me ? "You" : mention(player(view.last.player));
  // Most draw from the deck, which needs no mention.
  const then = !drew || drew === "deck" ? "" : ` and drew a ${drew} one`;
  return `${who} ${played ? "played" : "discarded"} ${card.color} ${card.value}${then}`;
}
