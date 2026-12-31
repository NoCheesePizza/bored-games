/** What counts as an answer. Used by the rules, and by the board while people type. */

/**
 * - `starts`: starts with the letter.
 * - `inside`: contains the letter, but does not start with it.
 * - `added`: a word added before or after the given one, which contains the letter.
 */
export type Task = "starts" | "inside" | "added";

export interface Sheet {
  task: Task;
  /** A capital from A to Z. */
  letter: string;
  questions: string[];
}

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** The part of an answer the player came up with, or null if the given word is not at either end. */
export function added(word: string, answer: string): string | null {
  const [given, text] = [plain(word), plain(answer)];
  if (text.length <= given.length) return null;
  if (text.startsWith(given)) return text.slice(given.length).trim();
  if (text.endsWith(given)) return text.slice(0, -given.length).trim();
  return null;
}

/** For telling whether two answers are the same. */
export const sameness = ({ task }: Sheet, question: string, answer: string): string =>
  (task === "added" && added(question, answer)) || plain(answer).replace(/[^\p{L}\p{N}]+/gu, "") || plain(answer);

/** Why an answer does not count, or null if it does. Empty answers have no problem. */
export function problem(sheet: Sheet, answers: string[], index: number): string | null {
  const answer = answers[index] ?? "";
  if (!plain(answer)) return null;
  const { task, questions } = sheet;
  const question = questions[index]!;
  const letter = sheet.letter.toLowerCase();

  if (task === "added") {
    const extra = added(question, answer);
    if (extra === null) return `Put a word before or after "${question}"`;
    if (extra.includes(" ")) return "Add only one word";
    if (!extra.includes(letter)) return `The word you add needs the letter ${sheet.letter}`;
  } else {
    const text = plain(answer).replace(/^[^\p{L}\p{N}]+/u, "");
    if (task === "starts" && !text.startsWith(letter)) return `Must start with ${sheet.letter}`;
    if (task === "inside" && text.startsWith(letter)) return `Must not start with ${sheet.letter}`;
    if (task === "inside" && !text.includes(letter)) return `Must contain ${sheet.letter}`;
  }

  const same = sameness(sheet, question, answer);
  const first = questions.findIndex((q, i) => plain(answers[i] ?? "") && sameness(sheet, q, answers[i]!) === same);
  return first < index ? `Already used for number ${first + 1}` : null;
}

export function instructions({ task, letter }: Sheet): string {
  if (task === "starts") return `Answers must start with ${letter}`;
  if (task === "inside") return `Answers must contain ${letter}, but not start with it`;
  return `Put one word containing ${letter} before or after each word`;
}
