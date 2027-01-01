import { GOODS, type Good } from "./map.js";
import { emptyBag, type Bag, type News } from "./rules.js";
import { AWARDS, CARD_LOOK } from "./look.js";

export const join = (parts: readonly string[]): string => (parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);
/** Such as "2 wool and 1 clay". */
export const goodsText = (goods: Bag): string => join(GOODS.flatMap((good) => (goods[good] > 0 ? [`${goods[good]} ${good}`] : []))) || "nothing";
export const only = (good: Good, count = 1): Bag => ({ ...emptyBag(), [good]: count });

const A: Record<"road" | "village" | "town", string> = { road: "a road", village: "a village", town: "a town" };

/** What happened, as this player would put it. */
export function newsText(news: News, me: string | null, nameOf: (id: string) => string): string {
  const mine = news.player === me;
  const who = mine ? "You" : nameOf(news.player);
  const them = (id: string) => (id === me ? "you" : nameOf(id));
  switch (news.kind) {
    case "roll": {
      const sum = news.dice[0] + news.dice[1];
      if (sum === 7) return `${who} threw a 7. The bandit is coming!`;
      const got = Object.entries(news.gains).sort(([a], [b]) => Number(b === me) - Number(a === me)).map(([id, goods]) => `${id === me ? "you get" : `${nameOf(id)} gets`} ${goodsText(goods)}`);
      const short = news.short.length > 0 ? ` There was not enough ${join(news.short)}.` : "";
      return `${who} threw ${sum}: ${got.length > 0 ? got.join(", ") : "nobody gets anything"}.${short}`;
    }
    case "bandit":
      if (!news.victim) return `${who} moved the bandit.`;
      return `${who} moved the bandit and stole ${news.good ? `1 ${news.good}` : "a card"} from ${them(news.victim)}.`;
    case "build":
      return `${who} built ${A[news.what]}.`;
    case "buy":
      return `${who} bought a card.`;
    case "card": {
      const extra = news.goods ? ` and got ${goodsText(news.goods)}` : "";
      return `${who} played ${CARD_LOOK[news.card].name}${extra}.`;
    }
    case "trade":
      return `${who} gave ${them(news.with)} ${goodsText(news.give)} for ${goodsText(news.want)}.`;
    case "market":
      return `${who} swapped ${news.count} ${news.give} for 1 ${news.take}.`;
    case "discard":
      return `${who} lost ${goodsText(news.goods)}.`;
    case "award":
      return `${who} now ${mine ? "have" : "has"} the ${AWARDS[news.award].name.toLowerCase()}!`;
  }
}

/** As much of this as somebody has. */
export const clampBag = (goods: Bag, most: Bag): Bag => Object.fromEntries(GOODS.map((good) => [good, Math.min(goods[good], most[good])])) as Bag;
export const listGoods = (goods: Bag): Good[] => GOODS.flatMap((good) => Array.from({ length: goods[good] }, () => good));
