import { createContext, useContext } from "react";

/** The ids of what a walkthrough points at right now. Null in a real game. */
export const LessonContext = createContext<readonly string[] | null>(null);
export const useLessonFocus = () => useContext(LessonContext);
