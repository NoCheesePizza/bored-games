import { mention, type BoardProps } from "@bored/ui";
import { LAND, nameOf } from "./look.js";
import type { News, View } from "./rules.js";

const points = (n: number) => `${n} point${n === 1 ? "" : "s"}`;

/** What somebody just did, in a short sentence. */
export function tell(news: News, { me, player }: Pick<BoardProps<View>, "me" | "player">): string {
  const named = (id: string) => (id === me ? "you" : mention(player(id)));
  const who = news.player === me ? "You" : mention(player(news.player));
  const land = (kind: keyof typeof LAND) => `${kind === "peak" ? "" : "a "}${LAND[kind].name.toLowerCase()}`;
  switch (news.kind) {
    case "land":
      return `${who} took ${land(news.land.kind)} for ${points(news.points)}`;
    case "rat":
      return news.others.length > 0 ? `${news.others.map((id) => (id === me ? "You" : mention(player(id)))).join(", ")} gained 1 for a Rat in hand` : "Nobody else has a Rat in hand";
    case "ox":
      return `${who} gave 2 points to ${named(news.to)}`;
    case "points":
      return `${who} gained ${points(news.points)} from the ${nameOf(news.animal)}`;
    case "snake":
      return news.from ? `${who} stole ${points(news.points)} from ${named(news.from)}` : `${who} had nobody to steal from`;
    case "horse":
      return `${who} swapped ${land(news.out)} for ${land(news.in)}`;
    case "goat":
      return `${who} took the ${nameOf(news.animal)} back`;
    case "monkey":
      return `${who} swapped ${land(news.near)} with ${land(news.far)}`;
    case "dog":
      return `${who} swapped ${land(news.out)} for ${land(news.in)}, for ${points(news.points)}`;
    case "nothing":
      return `${who} had nothing for the ${nameOf(news.animal)} to do`;
  }
}
