import { faCoins, faFlag, faGem, faMap, faMonument, faStar } from "@fortawesome/free-solid-svg-icons";
import { CARD_TEXTURE, defineGameUI, Icon, Points, ScoreTable, type BoardProps } from "@bored/ui";
import { lazy } from "react";
import { COLORS, CROSSINGS_TO_END, mostCrossings, type Action, type Config, type View } from "./rules.js";

function Status({ view, canAct, active, player }: BoardProps<View, Action, Config>) {
  const { phase } = view;
  if (!canAct) return <>{player(active[0]!).name} is playing</>;
  switch (phase.name) {
    case "play":
      return <>Your turn: play or discard</>;
    case "start":
      return <>Send an explorer</>;
    case "arrow":
      return <>Arrow: move one step</>;
    case "city":
      return <>City: move another</>;
    case "draw":
      return <>Draw a card</>;
  }
}

function Summary({ view, players }: BoardProps<View, Action, Config>) {
  const score = (id: string) => view.seats[id]!.score;
  return (
    <>
      <ScoreTable
        players={players}
        rows={[
          ...COLORS.map((color) => ({
            label: `${color[0]!.toUpperCase()}${color.slice(1)} path`,
            value: (id: string) => score(id).paths.find((p) => p.color === color)?.points,
          })),
          { label: "Point tiles", value: (id) => score(id).tiles },
          { label: "Artifacts", value: (id) => score(id).artifacts },
        ]}
        total={(id) => score(id).total}
      />
      <p className="bg-muted">
        Researchers are already doubled. Nobody goes below zero, before or after adding artifacts.
      </p>
    </>
  );
}

export const lostcitiesUI = defineGameUI<View, Action, Config>({
  id: "lostcities",
  cover: new URL("./cover.webp", import.meta.url).href,
  icon: faMap,
  Board: lazy(() => import("./Board.js")),
  Status,
  Summary,
  PlayerStatus: ({ view, id }) => {
    const { score, artifacts } = view.seats[id]!;
    return (
      <small className="bg-row">
        <span>
          <Icon icon={faStar} label="points if the game ended now" /> <Points value={score.total} />
        </span>
        <span>
          <Icon icon={faMonument} label="artifacts" /> {artifacts.length}
        </span>
      </small>
    );
  },
  settings: [
    {
      key: "crossings",
      label: "Bridge crossings that end the game",
      help: `Everyone's explorers count, and each player has five. Normally ${CROSSINGS_TO_END}. The game also ends when the deck runs out.`,
      range: (players) => [1, mostCrossings(players)],
    },
    {
      key: "descending",
      label: "Paths can go down as well as up",
      help: "The second different card on a path decides which way it goes from then on.",
    },
  ],
  looks: [CARD_TEXTURE],
  edgeToEdge: true,
  theme: {
    colorScheme: "dark",
    "--bg-table": "#0e1a19",
    "--bg-surface": "#1b2f2b",
    "--bg-sunken": "#142421",
    "--bg-ink": "#efe4c8",
    "--bg-muted": "#a5b8b1",
    "--bg-line": "#3d544c",
    "--bg-accent": "#e8c25a",
    "--bg-on-accent": "#2a2410",
    "--bg-danger": "#ffb4ab",
    // Away from the path colours, so nobody mistakes a piece for part of a path.
    "--bg-player-1": "#bba0ff",
    "--bg-player-2": "#35d3f2",
    "--bg-player-3": "#ff7fd0",
    "--bg-player-4": "#b7f34a",
  },
  ending: ({ view, me, player }, won) => {
    const crossed = view.order
      .map((id) => ({ name: id === me ? "You" : player(id).name, times: view.crossings.filter((who) => who === id).length }))
      .filter(({ times }) => times > 0);
    return {
      text: crossed.length > 0 ? `Bridge crossings: ${crossed.map(({ name, times }) => `${name} ${times}`).join(", ")}.` : undefined,
      ...(won ? { icon: faGem, flurry: { motion: "burst", icons: [faGem, faCoins], colors: ["#5aa9ff", "#ffd84d", "#5fd38a", "#f4f4f4", "#ff6b5e"], count: 60 } } : { icon: faFlag }),
    };
  },
  walkthrough: async () => (await import("./walkthrough.js")).walkthrough,
  howToPlay: (
    <>
      <p>
        Send explorers down five paths. The further they get, the more they are worth. The first three stones cost you
        points, so only start a path you can follow.
      </p>
      <p>
        <strong>Play or discard one card.</strong> A new colour starts a path with an explorer of your choice. After
        that, each card on the path must be the same or higher, and moves your explorer one stone.
      </p>
      <p>
        <strong>Then draw a card</strong> from the deck, or the top of any discard pile.
      </p>
      <p>
        The big explorer is your researcher, who counts double. You have one, and four adventurers.
      </p>
      <p>
        <strong>Artifacts</strong> go to the first to reach them. None costs you 20 points and one costs 15, then they
        are worth 10, 15, 30 and 50. <strong>Points</strong> and <strong>arrows</strong> stay for everyone. An arrow
        moves any one of your explorers.
      </p>
      <p>
        Once an explorer reaches its city, more cards for that path move any other explorer. The game ends when the
        fifth explorer crosses a bridge, or the deck runs out. The host can change how many have to cross.
      </p>
    </>
  ),
});
