import { createContext, useContext } from "react";

export interface LessonHelp {
  /** The ids of what the lesson points at. */
  focus: readonly string[];
  /** Why a card is not for this lesson, or null if it is. */
  refuse: (card: string) => string | null;
}

/** What a walkthrough helps with right now. Null in a real game. */
export const LessonContext = createContext<LessonHelp | null>(null);
/** The ids of what a walkthrough points at, or null in a real game. */
export const useLessonFocus = () => useContext(LessonContext)?.focus ?? null;
const allowed = () => null;
/** Tells why a card is not for this lesson. Never refuses anything in a real game. */
export const useLessonRefusal = () => useContext(LessonContext)?.refuse ?? allowed;
