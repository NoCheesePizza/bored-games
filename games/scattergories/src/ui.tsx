import { Button, defineGameUI, type BoardProps, type SettingsProps } from "@bored/ui";
import { faFont, faListCheck } from "@fortawesome/free-solid-svg-icons";
import { lazy, Suspense, useState } from "react";
import { Board } from "./Board.js";
import type { Action, Config, View } from "./rules.js";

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

function Status({ view, me, active, player, totals }: BoardProps<View, Action, Config>) {
  const { phase, question, sheet } = view;
  if (phase === "write") return <>Round {(totals?.games ?? 0) + 1}</>;
  if (phase === "collect") return <>Time is up!</>;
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
  PlayerStatus: ({ view, id }) => <strong>{view.points[id] ?? 0}</strong>,
  settings: [
    {
      key: "kind",
      label: "Kind of game",
      options: [
        { value: "categories", label: "Categories" },
        { value: "words", label: "Compound words" },
      ],
    },
    { key: "questions", label: "Questions", options: numbers(1, 24, 1, String) },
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
    { key: "teams", label: "Play in teams", help: "Teammates share one sheet. Choose teams under the list of players." },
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
        <strong>Categories:</strong> answers must start with the letter. In the first round and every third one after it,
        they must contain it but not start with it.
      </p>
      <p>
        <strong>Compound words:</strong> put one word before or after the given word. The word you add must contain the
        letter. For the word "pea" and the letter N, you could write "peanut".
      </p>
      <p>
        <strong>Then vote</strong> on each other's answers, from -2 to +2. An answer is worth a point if its votes add
        up to more than 0. Points add up from round to round, until the
        leader resets them.
      </p>
      <p>
        <strong>In teams</strong> of any size, teammates fill in one sheet together. You see what they write, can change
        it, and see which line they are on, which you cannot change until they leave it. You vote for the other teams'
        answers, and everyone in a team gets its points.
      </p>
    </>
  ),
});
