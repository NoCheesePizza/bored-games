import { CARD_TEXTURE, defineGameUI, Names, ScoreTable, type BoardProps } from "@bored/ui";
import { faHorse, faStar } from "@fortawesome/free-solid-svg-icons";
import { lazy } from "react";
import { LAND } from "./look.js";
import { tell } from "./news.js";
import { KINDS, type Action, type Config, type View } from "./rules.js";

const Status = (props: BoardProps<View, Action, Config>) => {
  const last = props.view.news.at(-1);
  return last ? <Names>{tell(last, props)}</Names> : <>Everyone is choosing an animal</>;
};

function Summary({ view, players }: BoardProps<View, Action, Config>) {
  const tally = (id: string) => view.seats[id]!.tally ?? {};
  return (
    <ScoreTable
      players={players}
      rows={[
        ...KINDS.map((kind) => ({ label: LAND[kind].name, color: LAND[kind].light, value: (id: string) => tally(id)[kind] ?? 0 })),
        { label: "Animals", value: (id) => tally(id).animals ?? 0 },
        { label: "Different lands", value: (id) => tally(id).variety ?? 0 },
        { label: "Start", value: (id) => tally(id).start ?? 0 },
      ]}
      total={(id) => view.seats[id]!.points ?? 0}
    />
  );
}

export const nianUI = defineGameUI<View, Action, Config>({
  id: "nian",
  cover: new URL("./cover.webp", import.meta.url).href,
  icon: faHorse,
  Board: lazy(() => import("./Board.js")),
  Status,
  Summary,
  settings: [{ key: "openPoints", label: "Show everyone's points", help: "Normally you only see your own until the end." }],
  looks: [CARD_TEXTURE],
  edgeToEdge: true,
  theme: {
    colorScheme: "dark",
    "--bg-table": "#0a1517",
    "--bg-surface": "#152a2b",
    "--bg-sunken": "#0e1f20",
    "--bg-ink": "#fbeed6",
    "--bg-muted": "#b3c9c0",
    "--bg-line": "#3d5d5a",
    "--bg-accent": "#f2bf55",
    "--bg-on-accent": "#33160a",
    "--bg-danger": "#ffb4ab",
    "--bg-player-1": "#ff9d5c",
    "--bg-player-2": "#5cc8ff",
    "--bg-player-3": "#7fe08a",
    "--bg-player-4": "#e9e4f5",
    "--bg-player-5": "#e6a3ff",
  },
  ending: (_, won) => (won ? { icon: faHorse, flurry: { motion: "burst", icons: [faStar], colors: ["#f2bf55", "#e0352b", "#fbeed6"], count: 60 } } : { icon: faHorse }),
  walkthrough: async () => (await import("./walkthrough.js")).walkthrough,
  howToPlay: (
    <>
      <p>
        Twelve animals race across the river to choose the best lands. After nine rounds, the most points wins.
      </p>
      <p>
        <strong>Choose an animal</strong> in secret, and everyone reveals theirs together. The lowest number goes first.
        If two are the same, the lantern that hangs higher goes first.
      </p>
      <p>
        <strong>On your turn</strong>, your animal uses its power, even if that is bad for you. Then take a land from
        this round&apos;s row and score it right away. You have each animal once, and draw back up to five every round. Everyone can
        see which animals have been used.
      </p>
      <p>
        <strong>A land scores once</strong>, at the moment you take it, and never again. What anyone takes later does not
        change it, but the next land you take may count it.
      </p>
      <p>
        <strong>Your neighbours</strong> are the players to your left and right. With three players that is everyone, and
        with two it is just the other player.
      </p>
      <ul>
        {KINDS.map((kind) => (
          <li key={kind}>
            <strong style={{ color: LAND[kind].light }}>{LAND[kind].name}:</strong> {LAND[kind].text}
          </li>
        ))}
      </ul>
      <p>
        <strong>At the end</strong>, five different kinds of land are worth 5 points, and all six are worth 10. If there
        is a tie, the first lantern wins.
      </p>
    </>
  ),
});
