import { CARD_TEXTURE, defineGameUI, Icon, type BoardProps } from "@bored/ui";
import { faCity, faHandHoldingDollar, faHouse, faScroll, faRoad, faShieldHalved, faShip, faStar } from "@fortawesome/free-solid-svg-icons";
import { lazy } from "react";
import type { Action, Config, View } from "./rules.js";

const STATUS: Record<View["phase"]["name"], string> = {
  start: "who goes first",
  found: "first villages", roll: "throwing the dice", discard: "giving up cards", bandit: "moving Robin", roads: "free roads", build: "building and trading", over: "the end",
};

export const hexholmUI = defineGameUI<View, Action, Config>({
  id: "hexholm",
  cover: new URL("./cover.webp", import.meta.url).href,
  icon: faShip,
  Board: lazy(() => import("./Board.js")),
  Status: ({ view, player }: BoardProps<View, Action, Config>) => (
    <>
      {view.phase.name === "over" ? "" : `${player(view.phase.name === "found" ? view.founding[0]! : view.actor).name}: `}
      {STATUS[view.phase.name]}
    </>
  ),
  PlayerStatus: ({ view, id }) => {
    const seat = view.seats[id];
    if (!seat) return null;
    return (
      <small className="bg-row">
        <span>
          <Icon icon={faStar} label="points" /> {seat.points}/{view.goal}
        </span>
        <span>
          <Icon icon={faHandHoldingDollar} label="goods" /> {seat.count}
        </span>
      </small>
    );
  },
  settings: [
    {
      key: "goal",
      label: "Points to win",
      help: "Normally 10. With 8, a game is about a quarter shorter.",
      options: [8, 10, 12].map((value) => ({ value, label: `${value}` })),
    },
  ],
  looks: [CARD_TEXTURE],
  edgeToEdge: true,
  theme: {
    colorScheme: "dark",
    "--bg-table": "#10303a",
    "--bg-surface": "#1c3d47",
    "--bg-sunken": "#16333c",
    "--bg-ink": "#fbf3df",
    "--bg-muted": "#c5d2cf",
    "--bg-line": "#3d626c",
    "--bg-accent": "#f2c55c",
    "--bg-on-accent": "#2b1e05",
    "--bg-danger": "#ffb3a6",
    "--bg-good": "#a8dc95",
  },
  ending: ({ view, result, player }, won) => {
    const winner = result?.winners[0];
    return {
      icon: won ? faCity : faShip,
      title: won ? "The island is yours!" : `${winner ? player(winner).name : "Somebody else"} rules the island`,
      text: `It took ${view.rolls} throws of the dice.`,
      ...(won && { flurry: { motion: "burst" as const, icons: [faHouse, faStar, faCity], colors: ["#f2c55c", "#a8dc95", "#ffb3a6"], count: 60 } }),
    };
  },
  walkthrough: async () => (await import("./walkthrough.js")).walkthrough,
  howToPlay: (
    <>
      <p>
        Settle an island, and be the first to have 10 points on your own turn. A village is worth 1 point and a town 2.
      </p>
      <p>
        <strong>The start.</strong> Everyone throws the dice, and the highest total goes first. Then, one after the other, everyone places a village with a road, and then in reverse order a second one, which brings one
        card for each tile around it. Villages always need at least two roads between them, whoever owns them.
      </p>
      <p>
        <strong>Your turn.</strong> Throw the dice. Every tile with that number makes one card for each village at its corners, and
        two for each town, no matter whose turn it is. Then build, trade and play one card, as you like.
      </p>
      <ul>
        <li><Icon icon={faRoad} /> <strong>Road:</strong> timber and clay. It goes on from your own roads and buildings.</li>
        <li><Icon icon={faHouse} /> <strong>Village:</strong> timber, clay, wool and grain. It has to be on your own road.</li>
        <li><Icon icon={faCity} /> <strong>Town:</strong> two grain and three stone. It replaces a village.</li>
        <li><Icon icon={faScroll} /> <strong>Card:</strong> wool, grain and stone. You can play it from your next turn on.</li>
      </ul>
      <p>
        <strong>Trading.</strong> Whoever has the turn can trade with everyone, and the others can answer with another deal. Any deal is fine, even
        a gift, or a favour to be returned later. The
        supply always gives one card for four of a kind. With a village at a harbour, it takes three, or two of the good shown there.
      </p>
      <p>
        <strong>A 7</strong> makes nothing. Everyone with more than seven cards loses half of them. Then whoever threw it moves
        Robin, the outlaw in the hood, who stops the tile he stands on, and steals a card from somebody beside it.
      </p>
      <p>
        <strong>Cards.</strong> <Icon icon={faShieldHalved} /> Guards move Robin too. Others bring two free roads, two goods, or
        everything that the others have of one good. Landmarks are secret points.
      </p>
      <p>
        <strong>Awards</strong> are worth 2 points each: the longest road, from five in a row, and the biggest guard, from three
        guards. Whoever does better takes them over.
      </p>
      <p>
        <strong>Five or six players</strong> use a larger island. After every turn, the third player to the left gets an extra turn
        without dice, to build and to trade with the supply.
      </p>
    </>
  ),
});
