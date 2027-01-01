import { CARD_TEXTURE, defineGameUI, Icon, type BoardProps } from "@bored/ui";
import { faGasPump, faPlane, faPlaneArrival, faPlaneDeparture, faPlaneSlash, faUser } from "@fortawesome/free-solid-svg-icons";
import { lazy } from "react";
import { SEATS, type Action, type Config, type View } from "./rules.js";

export const destinationdashUI = defineGameUI<View, Action, Config>({
  id: "destinationdash",
  cover: new URL("./cover.webp", import.meta.url).href,
  icon: faPlaneDeparture,
  Board: lazy(() => import("./Board.js")),
  Status: ({ view }) => <>Turn {view.turn}</>,
  PlayerStatus: ({ view }) => (
    <small className="bg-row">
      <span>
        <Icon icon={faPlane} label="planes" /> {view.planes}
      </span>
      <span>
        <Icon icon={faUser} label="passengers" /> {view.passengers}/{SEATS}
      </span>
      <span>
        <Icon icon={faGasPump} label="fuel" /> {view.fuel}
      </span>
    </small>
  ),
  settings: [
    {
      key: "dlc",
      label: "DLC cards",
      help: "Adds 2 crises, 2 fortunes and 4 plane models, each with its own ability.",
    },
  ],
  looks: [CARD_TEXTURE],
  edgeToEdge: true,
  theme: {
    colorScheme: "dark",
    "--bg-table": "#262a38",
    "--bg-surface": "#313647",
    "--bg-sunken": "#2a2e3d",
    "--bg-ink": "#f8f8e6",
    "--bg-muted": "#cdd1de",
    "--bg-line": "#565d74",
    "--bg-accent": "#f0d98c",
    "--bg-on-accent": "#2c2a18",
    "--bg-danger": "#ffb4a8",
    "--bg-good": "#93d9a5",
    "--bg-player-1": "#8fd0ff",
  },
  ending: ({ view }, won) =>
    won
      ? {
          icon: faPlaneArrival,
          title: "You made it!",
          text: `With ${view.planes} ${view.planes === 1 ? "plane" : "planes"} to spare.`,
          flurry: { motion: "fly", icons: [faPlane], colors: ["#8fd0ff", "#f0d98c", "#93d9a5", "#f8f8e6"], count: 30 },
        }
      : { icon: faPlaneSlash, title: "Grounded", sound: "sputter" },
  walkthrough: async () => (await import("./walkthrough.js")).walkthrough,
  howToPlay: (
    <>
      <p>
        Fly to all 8 destinations before you run out of planes. You have 3 planes, and a plane is destroyed if it ever
        holds more than 16 passengers.
      </p>
      <p>
        <strong>Draw.</strong> You draw up to 5 cards. Any crises among them happen straight away, in the order you drew
        them. With Avarice you may go on, one card at a time, up to 10. Crises then wait until you stop.
        Your first turn is safe: crises you draw are shuffled back, and you draw again.
      </p>
      <p>
        <strong>Act.</strong> Take up to 2 actions: add a fuel canister to the Fuel Tank, play a fortune, or fly. If you
        do nothing, you must discard a card.
      </p>
      <p>
        <strong>Board.</strong> Roll the die. That many passengers get on.
      </p>
      <p>
        <strong>Flying</strong> needs at least the fuel shown, and a number of passengers in the range shown. All of your
        fuel and passengers are used up. Drag your plane to a destination, or tap it.
      </p>
      <p>Losing a plane also loses its fuel and passengers. Your cards and destinations are safe.</p>
      <p>
        <strong>With the DLC,</strong> your plane is one of 4 models with its own ability. When it is destroyed, you get
        the next one.
      </p>
    </>
  ),
});
