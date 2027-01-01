import { CARD_TEXTURE, defineGameUI, Icon, type BoardProps } from "@bored/ui";
import { faCoins, faHeart, faHourglassEnd, faLeaf, faMonument, faSnowflake, faSun } from "@fortawesome/free-solid-svg-icons";
import { lazy } from "react";
import { COLORS } from "./cards.js";
import { CALAMITIES, HEALTH, IDOL_COST, MOST_GOLD, YEARS, type Action, type Config, type View } from "./rules.js";

const SEASON = { spring: "Spring", summer: "Summer", autumn: "Autumn", winter: "Winter" };
const greater = ({ idols }: View) => COLORS.filter((color) => idols[color].greater).length;

export const jubileeUI = defineGameUI<View, Action, Config>({
  id: "jubilee",
  cover: new URL("./cover.webp", import.meta.url).href,
  icon: faSun,
  Board: lazy(() => import("./Board.js")),
  Status: ({ view }: Pick<BoardProps<View, Action, Config>, "view">) => (
    <>
      Year {view.year}/{YEARS}, {SEASON[view.season].toLowerCase()}
    </>
  ),
  PlayerStatus: ({ view }) => (
    <small className="bg-row">
      <span>
        <Icon icon={faHeart} label="health" /> {view.health}/{HEALTH}
      </span>
      <span>
        <Icon icon={faCoins} label="gold" /> {view.gold}
      </span>
      <span>
        <Icon icon={faMonument} label="greater idols" /> {greater(view)}/{COLORS.length}
      </span>
    </small>
  ),
  looks: [CARD_TEXTURE],
  edgeToEdge: true,
  theme: {
    colorScheme: "dark",
    "--bg-table": "#2e2118",
    "--bg-surface": "#3d2d20",
    "--bg-sunken": "#34261b",
    "--bg-ink": "#fbf1dc",
    "--bg-muted": "#dccbb0",
    "--bg-line": "#6d5540",
    "--bg-accent": "#f0c667",
    "--bg-on-accent": "#2f1f0b",
    "--bg-danger": "#ffb4a8",
    "--bg-good": "#a9d98c",
    "--bg-player-1": "#ffa366",
  },
  ending: ({ view }, won) => {
    if (won) return { icon: faSun, title: "Jubilee!", flurry: { motion: "burst", icons: [faSun, faLeaf, faCoins], colors: ["#f0c667", "#a9d98c", "#ffa366"] } };
    if (view.health <= 0) return { icon: faSnowflake, title: "Winter took you", sound: "wind", flurry: { motion: "fall", icons: [faSnowflake], colors: ["#e8f4ff", "#a9cfec"] } };
    return {
      icon: faHourglassEnd,
      title: "Out of time",
      text: `You built ${greater(view)} of the ${COLORS.length} greater idols.`,
      flurry: { motion: "fall", icons: [faLeaf], colors: ["#d98a3d", "#b5532f", "#d9b44a"], count: 24 },
    };
  },
  walkthrough: async () => (await import("./walkthrough.js")).walkthrough,
  howToPlay: (
    <>
      <p>Own all 3 greater idols within {YEARS} years, because the seventh year is for rest. You have 3 health for the whole game, and lose if it runs out.</p>
      <p>
        <strong>Moving.</strong> Your 12 cards have to last all year. A card is a walk of 4 steps over the colours it
        shows, in any order, but you must end on its last colour. A star is any colour. You cannot step on a
        tile twice in one walk, but you may come back to the tile you started on, once. You can never step on the camp.
      </p>
      <p>
        <strong>Spring.</strong> You plant a seed whenever you end a walk on a leaf tile. Go to summer whenever you like.
      </p>
      <p>
        <strong>Summer.</strong> Locusts appear on every water tile and eat the plants they touch. There are {CALAMITIES}
        calamities, and the next one is shown. Play one card or stay, and then it happens. Red arrows lead to the ghost of
        each locust, where it will land, and a warning sign shows each plant about to be eaten. Walk into locusts to kill
        them, or stand on a plant to guard it.
      </p>
      <p>
        <strong>Autumn.</strong> Walk through plants to harvest them for 1 gold each, or 2 if they are next to 3 water
        tiles or more. The gold on top shows how much. Each plant can be harvested once. You cannot hold more than {MOST_GOLD} gold.
      </p>
      <p>
        <strong>Winter.</strong> All plants die. The rest is the same as summer with {CALAMITIES} new calamities, but these hurt you. Be on a safe tile when each one
        happens.
      </p>
      <p>
        <strong>Idols</strong> are sold at the end of the year: {IDOL_COST.lesser} gold for a lesser one, then{" "}
        {IDOL_COST.greater} for the greater one of its colour. With a colour's lesser idol, its cards can end on
        any of their colours. Its greater idol unlocks the powers written on its cards.
      </p>
      <p>
        Each year you get all of your cards back, and keep your gold and idols. Your camp moves to where you ended the
        year, by trading places with the tile you stand on. The tiles stay as they are.
      </p>
    </>
  ),
});
