import { Button, defineGameUI, mention, Names, PlayerTag, type BoardProps, type SettingsProps } from "@bored/ui";
import { faFont, faListCheck } from "@fortawesome/free-solid-svg-icons";
import { lazy, Suspense, useState } from "react";
import { Board } from "./Board.js";
import { LETTERS, MIXES, type Action, type Config, type View } from "./rules.js";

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

function Status({ view, me, active, player, totals, hosts, host }: BoardProps<View, Action, Config>) {
  const { phase, question, sheet } = view;
  if (phase === "write") return <>Round {(totals?.games ?? 0) + 1}</>;
  if (phase === "collect") return <>Time is up!</>;
  if (phase === "best") return <>The best answers</>;
  if (me && active.includes(me)) return <>Vote on the answers</>;
  if (active.length === 0) return hosts ? <>Everyone has voted</> : <>Waiting for <PlayerTag player={host} /> to go on</>;
  return <Names>{`Waiting for ${active.length > 2 ? `${active.length} players` : active.map((id) => mention(player(id))).join(" and ")}`}</Names>;
}

export const scattergoriesUI = defineGameUI<View, Action, Config>({
  id: "scattergories",
  cover: new URL("./cover.webp", import.meta.url).href,
  icon: faFont,
  Board,
  Status,
  Settings,
  endsInRoom: true,
  settings: [
    {
      key: "kind",
      label: "Kind of game",
      options: [
        { value: "categories", label: "Categories" },
        { value: "words", label: "Compound words" },
      ],
    },
    {
      key: "rule",
      label: "Answers must",
      shown: ({ kind }) => kind === "categories",
      options: [
        { value: "auto", label: "Auto: both, in turns" },
        { value: "starts", label: "Start with the letter" },
        { value: "inside", label: "Contain it, but not start with it" },
      ],
    },
    {
      key: "mix",
      label: "Rounds of each",
      help: "Start with the letter : contain it. Rounds that start with it come first.",
      shown: ({ kind, rule }) => kind === "categories" && rule === "auto",
      options: MIXES.map((mix) => ({ value: mix, label: mix.replace(":", " : ") })),
    },
    { key: "questions", label: "Questions", options: numbers(1, 24, 1, String) },
    {
      key: "seconds",
      label: "Time to write",
      options: numbers(10, 240, 10, (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`),
    },
    {
      key: "letters",
      label: "Letters",
      help: "Each round uses one of the letters that are on.",
      many: true,
      options: LETTERS.map((letter) => ({ value: letter, label: letter })),
    },
    { key: "showNames", label: "Show who wrote each answer" },
    { key: "teams", label: "Play in teams", help: "Teammates share one sheet. Choose teams under the list of players." },
  ],
  theme: {
    colorScheme: "dark",
    "--bg-table": "#1a1c22",
    "--bg-surface": "#262932",
    "--bg-sunken": "#1f2129",
    "--bg-ink": "#e6e7eb",
    "--bg-muted": "#acb1be",
    "--bg-line": "#3d414d",
    "--bg-accent": "#86c5da",
    "--bg-on-accent": "#10242c",
    "--bg-danger": "#f2a39b",
    "--bg-good": "#93cfa2",
    "--bg-player-1": "#f0a08f",
    "--bg-player-2": "#9ab8f0",
    "--bg-player-3": "#93cfa2",
    "--bg-player-4": "#e0bf77",
    "--bg-player-5": "#cbaaee",
    "--bg-player-6": "#7ecbcb",
    "--bg-player-7": "#eba3c9",
    "--bg-player-8": "#b9c3cc",
  },
  walkthrough: async () => (await import("./walkthrough.js")).walkthrough,
  howToPlay: (
    <>
      <p>
        Everyone gets the same letter and the same list, and writes one answer for each line before time runs out.
        Answers in red do not follow the rule for the letter, and will not count. The dots next to each name show which
        lines they have written something on, but not what.
      </p>
      <p>
        <strong>Categories:</strong> answers must start with the letter, or contain it but not start with it. The top of
        the sheet says which. The host can choose one of them, or how many rounds of each take turns.
      </p>
      <p>
        <strong>Compound words:</strong> put one word before or after the given word. The word you add must contain the
        letter. For the word "pea" and the letter N, you could write "peanut".
      </p>
      <p>
        <strong>Then vote</strong> on each other's answers, from -2 to +2. An answer is worth a point if its votes add
        up to more than 0. The host moves on to the next question, and the best answers are shown at the end. Points add up from round to round, until the
        host resets them.
      </p>
      <p>
        <strong>In teams</strong> of any size, teammates fill in one sheet together. You see what they write, can change
        it, and see which line they are on, which you cannot change until they leave it. You vote for the other teams'
        answers, and everyone in a team gets its points.
      </p>
    </>
  ),
});
