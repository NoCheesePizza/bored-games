import { HAND_RANKS, handName, readCard, valueName, valueNames } from "@bored/engine";
import { CHIP_COLORS, type Fact, type View } from "./rules.js";

type Name = (id: string) => string;
const times = (count: number, one: string, many: string) => (count === 0 ? `No ${many}` : count === 1 ? `One ${one}` : `${count} ${many}`);

/** Something everybody knows about a player, to write at their place. */
export function factText(fact: Fact, name: Name): string {
  switch (fact.kind) {
    case "faces":
      return times(fact.count, "face card", "face cards");
    case "sum":
      return `Sum ${fact.count}`;
    case "count":
      return times(fact.count, valueName(fact.value), valueNames(fact.value));
    case "hand":
      return `${HAND_RANKS[fact.rank]} (${CHIP_COLORS[fact.round - 1]} round)`;
    case "showed":
      return `Showed ${name(fact.to)} a card`;
    case "hacked":
      return "Swapped a card";
    case "jack":
      return "Took the Jack";
    case "muscle":
      return "Muscle";
    case "redealt":
      return "New pocket cards";
  }
}

/** What to write at a player's place: their hand once it is shown, or else what everyone knows. */
export function placeText(view: View, id: string, name: Name): string {
  const { hand } = view.seats[id]!;
  const facts = view.facts.filter((fact) => fact.player === id);
  if (hand && view.revealed.includes(id)) return handName(hand) + (view.muscle === id ? " + Muscle" : "");
  return facts.map((fact) => factText(fact, name)).join(" · ");
}

/** "Ann, Bob and Cleo". */
export const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

/** How a heist went, in a sentence. */
export function outcomeText(view: View, name: Name): string {
  const { success, wrong, failedScans } = view.outcome!;
  if (success) return "Every hand was at least as good as the one before.";
  const top = view.chips[3]!.at(-1)!;
  return [
    ...(wrong.length > 0 ? [`${list(wrong.map(name))} ${plural(wrong.length, "has", "have")} a weaker hand than someone with fewer stars.`] : []),
    ...(failedScans.includes(4) ? [`There is no ${valueName(view.answers.value!)} in ${name(top)}'s pocket.`] : []),
    ...(failedScans.includes(9) ? [`${name(top)} does not have a ${HAND_RANKS[view.answers.hand!]!.toLowerCase()}.`] : []),
  ].join(" ");
}

/** The cards that made the hand that was shown last. */
export function winningCards(view: View): { player: string; cards: string[] } | null {
  const player = view.revealed.at(-1);
  return player ? { player, cards: view.seats[player]!.hand!.cards } : null;
}
export const sorted = (cards: string[]) => cards.toSorted((a, b) => readCard(b).value - readCard(a).value);
