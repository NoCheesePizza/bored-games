/** Characters that nobody can type, around a player's color and name. */
const [START, MIDDLE, END] = ["\uE000", "\uE001", "\uE002"];
const MARKED = new RegExp(`${START}([^${MIDDLE}]*)${MIDDLE}([^${END}]*)${END}`, "g");

/**
 * A player's name for use in any sentence, with their color: a number, or any CSS color. Screens show it on a
 * background in that color. Use `plainNames` where there is only text, such as on a canvas.
 */
export const markName = (name: string, color: number | string): string => START + color + MIDDLE + name + END;

/** The same text without the marks. */
export const plainNames = (text: string): string => text.replace(MARKED, "$2");

/** Splits a sentence into its text and the names in it. */
export function splitNames(text: string): (string | { name: string; color: string })[] {
  const parts: (string | { name: string; color: string })[] = [];
  let from = 0;
  for (const found of text.matchAll(MARKED)) {
    if (found.index > from) parts.push(text.slice(from, found.index));
    parts.push({ color: found[1]!, name: found[2]! });
    from = found.index + found[0].length;
  }
  if (from < text.length) parts.push(text.slice(from));
  return parts;
}
