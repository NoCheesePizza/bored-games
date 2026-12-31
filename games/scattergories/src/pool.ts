import type { Config } from "./rules.js";

/** The topic of categories that have none. */
export const NO_TOPIC = "Everything else";

type Choices = Pick<Config, "topicsOff" | "topicsNever" | "always" | "never">;
type Category = readonly [text: string, ...topics: string[]];

export const topicsOf = ([, ...topics]: Category): string[] => (topics.length ? topics : [NO_TOPIC]);

/**
 * A category is in when any of its topics is on, unless one of them is set to never. Choosing a
 * single category beats its topics.
 */
export function categoriesInPlay(all: readonly Category[], choices: Choices): string[] {
  const [off, banned, always, never] = [choices.topicsOff, choices.topicsNever, choices.always, choices.never].map(
    (list) => new Set(list),
  ) as [Set<string>, Set<string>, Set<string>, Set<string>];
  return all
    .filter((category) => {
      if (never.has(category[0])) return false;
      if (always.has(category[0])) return true;
      const topics = topicsOf(category);
      return !topics.some((t) => banned.has(t)) && topics.some((t) => !off.has(t));
    })
    .map(([text]) => text);
}

export const wordsInPlay = (all: readonly string[], { never }: Choices): string[] =>
  all.filter((word) => !never.includes(word));
