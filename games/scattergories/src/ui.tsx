import { Button, defineGameUI, type BoardProps, type SettingsProps } from "@bored/ui";
import { faFont, faListCheck } from "@fortawesome/free-solid-svg-icons";
import { lazy, Suspense, useState } from "react";
import { Board } from "./Board.js";
import type { Action, Config, View } from "./rules.js";
import { Standings } from "./Standings.js";

const QuestionBank = lazy(() => import("./QuestionBank.js"));

const numbers = (from: number, to: number, step: number, label: (n: number) => string) =>
  Array.from({ length: (to - from) / step + 1 }, (_, i) => ({ value: from + i * step, label: label(from + i * step) }));

function Settings(props: SettingsProps<Config>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button icon={faListCheck} onClick={() => setOpen(true)}>
        Question bank
      </Button>
      {open && (
        <Suspense>
          <QuestionBank {...props} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}

function Status({ view, me, active, player }: BoardProps<View, Action, Config>) {
  const { phase, round, rounds, question, sheet } = view;
  if (phase === "write") return <>{`Round ${round + 1} of ${rounds}`}</>;
  if (phase === "collect") return <>Time is up!</>;
  if (phase === "scores") return <>{`Round ${round + 1} is over`}</>;
  if (me && active.includes(me)) return <>Vote on the answers</>;
  if (active.length === 0) return <>{`Question ${question + 1} of ${sheet.questions.length}`}</>;
  return <>Waiting for {active.length > 2 ? `${active.length} players` : active.map((id) => player(id).name).join(" and ")}</>;
}

export const scattergoriesUI = defineGameUI<View, Action, Config>({
  id: "scattergories",
  icon: faFont,
  Board,
  Status,
  Settings,
  Summary: Standings,
  PlayerStatus: ({ view, id }) => <strong>{view.totals[id] ?? 0}</strong>,
  settings: [
    {
      key: "kind",
      label: "Kind of game",
      options: [
        { value: "categories", label: "Categories" },
        { value: "words", label: "Compound words" },
      ],
    },
    { key: "rounds", label: "Rounds", options: numbers(1, 10, 1, String) },
    { key: "questions", label: "Questions each round", options: numbers(1, 24, 1, String) },
    {
      key: "seconds",
      label: "Time to write",
      options: numbers(10, 240, 10, (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`),
    },
    {
      key: "letter",
      label: "Letter",
      options: [{ value: "any", label: "Any" }, ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((o) =>
        typeof o === "string" ? { value: o, label: o } : o,
      ),
    },
    { key: "showNames", label: "Show who wrote each answer" },
  ],
  theme: {
    colorScheme: "dark",
    "--bg-table": "#121726",
    "--bg-surface": "#1e263b",
    "--bg-sunken": "#171d2f",
    "--bg-ink": "#eaf0ff",
    "--bg-muted": "#a3afcc",
    "--bg-line": "#3a4665",
    "--bg-accent": "#32c8fa",
    "--bg-on-accent": "#06212c",
    "--bg-danger": "#ff9d94",
    "--bg-good": "#6fdc8c",
    "--bg-player-1": "#ff8a7a",
    "--bg-player-2": "#7db0ff",
    "--bg-player-3": "#6fd08c",
    "--bg-player-4": "#e8b64c",
    "--bg-player-5": "#cf9bff",
    "--bg-player-6": "#58cdd3",
    "--bg-player-7": "#ff8fc8",
    "--bg-player-8": "#b4c2ca",
  },
  howToPlay: (
    <>
      <p>
        Everyone gets the same letter and the same list, and writes one answer for each line before time runs out.
        Answers in red do not follow the rule for the letter, and will not count.
      </p>
      <p>
        <strong>Categories:</strong> answers must start with the letter. Every third round, they must contain it but not
        start with it.
      </p>
      <p>
        <strong>Compound words:</strong> put one word before or after the given word. The word you add must contain the
        letter. For the word "pea" and the letter N, you could write "peanut".
      </p>
      <p>
        <strong>Then vote</strong> on each other's answers, from -2 to +2. An answer is worth a point if its votes add
        up to more than 0. Most points after the last round wins.
      </p>
    </>
  ),
});
