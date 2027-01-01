import { HAND_RANKS } from "@bored/engine";
import { CARD_TEXTURE, defineGameUI, Icon, type BoardProps } from "@bored/ui";
import { faCheck, faCoins, faHandcuffs, faSackDollar, faStar, faVault } from "@fortawesome/free-solid-svg-icons";
import { lazy } from "react";
import { CHALLENGES, SPECIALISTS } from "./cards.js";
import { CHIP_COLORS, type Action, type Config, type View } from "./rules.js";

const STATUS: Record<View["phase"], string> = {
  mix: "look at your cards",
  pass: "pass a card",
  chips: "take chips",
  showdown: "showdown",
  guess: "scan",
  result: "how it went",
};

function Cards({ cards }: { cards: typeof CHALLENGES }) {
  return (
    <ul>
      {Object.entries(cards).map(([id, { name, text }]) => (
        <li key={id}>
          <strong>{name}:</strong> {text}
        </li>
      ))}
    </ul>
  );
}

export const thegangUI = defineGameUI<View, Action, Config>({
  id: "thegang",
  cover: new URL("./cover.webp", import.meta.url).href,
  icon: faVault,
  Board: lazy(() => import("./Board.js")),
  Status: ({ view }: BoardProps<View, Action, Config>) => (
    <>
      Heist {view.heist}: {view.phase === "chips" ? `${CHIP_COLORS[view.round - 1]} chips` : STATUS[view.phase]}
    </>
  ),
  PlayerStatus: ({ view, id }) => {
    const stars = view.chips[view.round - 1]!.indexOf(id) + 1;
    return (
      <small className="bg-row">
        <span>
          <Icon icon={faStar} label={`stars on the ${CHIP_COLORS[view.round - 1]} chip`} /> {stars || "–"}
        </span>
        {view.ready.includes(id) && <Icon icon={faCheck} label="ready" />}
      </small>
    );
  },
  settings: [
    {
      key: "mode",
      label: "Difficulty",
      help: "Basic has no cards. Advanced gives you a challenge after every success and a specialist after every failure. Professional adds a challenge for the whole game. Master thieves always have two challenges, get no specialists, and lose after 2 alarms.",
      options: [
        { value: "basic", label: "Basic" },
        { value: "advanced", label: "Advanced" },
        { value: "professional", label: "Professional" },
        { value: "master", label: "Master thief" },
      ],
    },
  ],
  looks: [CARD_TEXTURE],
  edgeToEdge: true,
  theme: {
    colorScheme: "dark",
    "--bg-table": "#1d1a1c",
    "--bg-surface": "#2c282b",
    "--bg-sunken": "#242023",
    "--bg-ink": "#f6efe0",
    "--bg-muted": "#cbc0b0",
    "--bg-line": "#5b5154",
    "--bg-accent": "#f0bf55",
    "--bg-on-accent": "#2a1d05",
    "--bg-danger": "#ffb0a4",
    "--bg-good": "#93d9a5",
    "--bg-player-1": "#ff9f80",
  },
  ending: ({ view }, won) => {
    const text = `It took ${view.heist} ${view.heist === 1 ? "heist" : "heists"}.`;
    return won
      ? { icon: faSackDollar, title: "You got away with it!", text, flurry: { motion: "burst", icons: [faCoins], colors: ["#f0bf55", "#ffd98a", "#d99a2b"], count: 60 } }
      : { icon: faHandcuffs, title: "Busted!", sound: "alarm", lights: ["#ff3b30", "#2f6bff"] };
  },
  walkthrough: async () => (await import("./walkthrough.js")).walkthrough,
  howToPlay: (
    <>
      <p>
        You are a gang of bank robbers, and you win or lose together. Get three gold bars before three alarms go off. Every
        heist is a hand of poker where you have to work out who has the best cards, without saying what you have.
      </p>
      <p>
        <strong>Cards.</strong> Everyone gets two secret pocket cards. Over four rounds, five shared cards come up: none, then
        three, then one, then one more. Your hand is the best five of your pocket cards and the shared ones.
      </p>
      <p>
        <strong>Chips.</strong> Every round has one chip for each player, with 1 star up to as many stars as there are players.
        Take the one that fits your hand: 1 star if you think it is the weakest, the most if you think it is the best. There are
        no turns. Take any chip from the middle or from another player, at any time. The round ends once everyone has one and is
        ready. Older chips stay in front of you as a hint.
      </p>
      <p>
        <strong>Talking.</strong> Say what you like about chips, but never about your cards.
      </p>
      <p>
        <strong>Showdown.</strong> Only the red chips of the last round count. You show your hands from the fewest stars to the
        most. If every hand is at least as good as the one before, you get a gold bar. If not, an alarm goes off. Equal hands can
        be in any order.
      </p>
      <p>
        <strong>Poker hands,</strong> from weak to strong: {HAND_RANKS.map((name) => name.toLowerCase()).join(", ")}. If two are of
        the same kind, higher cards win. An ace is the highest card, or comes before the 2 in a straight.
      </p>
      <p>
        <strong>Challenges</strong> make a heist harder:
      </p>
      <Cards cards={CHALLENGES} />
      <p>
        <strong>Specialists</strong> help once, before the showdown:
      </p>
      <Cards cards={SPECIALISTS} />
    </>
  ),
});
