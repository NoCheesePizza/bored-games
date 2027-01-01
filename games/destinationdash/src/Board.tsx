import {
  Block, CARD_HEIGHT, CARD_THICKNESS, CardThing, Cutout, Dial, Die, DropZone, FACE_DOWN, Hand, Label, Person, type PersonProps, Piece, Pile, Slab,
  Highlight, Table, useWide, type CardFinish, type CloseUpProps, type Face, type Item, type LitArea, type TableLight, type Vec3,
} from "@bored/table";
import { Button, Dialog, PictureGrid, Tray, useCurtainUp, useSoundWhen, type BoardProps } from "@bored/ui";
import {
  faArrowRight, faArrowRotateRight, faBan, faBolt, faCheck, faDice, faEye, faFlagCheckered, faForward, faGasPump, faHand,
  faPlane, faPlaneDeparture, faPlay, faPlus, faTrash,
} from "@fortawesome/free-solid-svg-icons";
import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { ASPHALT, Cabin, CABIN, Flight, RunwayLights, seatAt, Stamp, stampedFace, standFace, tarmacFace } from "./airport.js";
import { canister, describe, DESTINATIONS, isCrisis, isFortune, type DestinationId } from "./cards.js";
import { CARD_WIDTH, fieldOf, makeLayout, row, type Layout } from "./layout.js";
import { BACKS, faceOf, pictureOf } from "./pictures.js";
import {
  flightProblem, fuelNeeded, GREEDY_HAND, MOST_BY_CHOICE, SEATS,
  type Action, type Config, type View,
} from "./rules.js";

type Props = BoardProps<View, Action, Config>;

/** Cards the player is looking at closely. */
interface Look {
  title: string;
  ids: readonly string[];
}
type LookAt = (title: string, ids: readonly string[]) => void;

const CREAM = "#f4f1e4";
/** Everyone on the trip. They are seen from above, so hats and hair tell them apart. */
const PASSENGERS: readonly PersonProps[] = [
  { clothes: "#6b93d6", skin: "#f0c8a0", hair: "#5a3a22", luggage: "#d9674f" },
  { clothes: "#e0a63f", skin: "#8d5a3a", hair: "#2a1f1c", pillow: "#7fb8c9" },
  { clothes: "#5fa58a", skin: "#e5b48a", hair: "#c9893f", hat: { shape: "sun", color: "#ecd9a0" }, luggage: "#4f6fa8" },
  { clothes: "#d9785f", skin: "#c68d62", hair: "#33251f", hat: { shape: "cap", color: "#3f5f9a" } },
  { clothes: "#8f7cc0", skin: "#f3d3b3", hair: "#d8d3cb", luggage: "#8a5a3c" },
  { clothes: "#4f7fa8", skin: "#70452c", hair: "#1f1a1a", hat: { shape: "sun", color: "#d98b76" } },
  { clothes: "#e6d3ac", skin: "#e0aa80", hair: "#8f3f26", pillow: "#c9638a" },
  { clothes: "#7a9a55", skin: "#a8704a", hair: "#2f2420", hat: { shape: "cap", color: "#d9a53f" }, luggage: "#5f9a92" },
];
const TOKEN = "#3a3f42";
const PARKED = "#868da3";
const GOOD = "#c9f2b0";
/** Long enough to see what was rolled. */
const SHOW_ROLL_MS = 1700;
const TANK_SCALE = 0.94;
/** The sun has almost set behind the runway. */
const DUSK: Partial<TableLight> = {
  above: "#cdcbee", below: "#5d5364", ambient: 1.75,
  sun: { color: "#ffb27c", intensity: 2.1, from: [-12, 8, -5] },
  background: "#14151f", cards: 0.3, print: 0.22, corners: 0.35,
};

/** A plane on its way. Until everyone is there, the board still shows how things were before. */
interface Trip {
  before: View;
  id: DestinationId;
  slot: number;
  /** Whether the player put the plane there by hand. */
  dropped: boolean;
  stage: "flying" | "stamped" | "landed";
}
const STAGE_MS = { flying: 12000, stamped: 750, landed: 1250 };

function useTrip(view: View) {
  const [last, setLast] = useState(view);
  const [trip, setTrip] = useState<Trip | null>(null);
  const dropped = useRef("");
  if (view !== last) {
    setLast(view);
    const id = view.log.at(-1);
    if (id && view.log.length === last.log.length + 1) {
      setTrip({ before: last, id, slot: last.itinerary.findIndex((slot) => slot?.id === id), dropped: dropped.current === id, stage: "flying" });
    } else if (view.log.length !== last.log.length) setTrip(null);
  }
  const stage = trip?.stage;
  const next = () => setTrip((now) => now && (now.stage === "flying" ? { ...now, stage: "stamped" } : now.stage === "stamped" ? { ...now, stage: "landed" } : null));
  useEffect(() => {
    if (!stage) return;
    // Flying ends by itself. This is only in case nothing is being drawn.
    const timer = setTimeout(next, STAGE_MS[stage]);
    return () => clearTimeout(timer);
  }, [stage, trip?.id]);
  return { trip, next, onDropped: (id: string) => (dropped.current = id) };
}

/** Before the first card of a turn. */
const FIRST_MS = 500;
const CARD_MS = 950;
/** A crisis needs a moment to sink in. */
const CRISIS_MS = 2000;
const CARD_SECONDS = 0.7;

/** Draws the cards of a new turn one by one. The rules have already drawn them all. */
function useDeal(view: View) {
  const ready = useCurtainUp();
  const { turn } = view;
  // The opening hand is dealt the same way.
  const drawn = turn === 1 ? view.hand : view.drawn;
  const [last, setLast] = useState(turn);
  /** How many are on the table, or null once it is done. */
  const [dealt, setDealt] = useState<number | null>(() => (turn === 1 && view.actions === 0 && view.drawn.length > 0 && view.drawn.every((id) => view.hand.includes(id)) ? 0 : null));
  if (turn !== last) {
    setLast(turn);
    setDealt(turn === last + 1 && drawn.length > 0 ? 0 : null);
  }
  const newest = dealt ? drawn[dealt - 1]! : null;
  useEffect(() => {
    if (dealt === null || !ready) return;
    const wait = newest === null ? FIRST_MS : isCrisis(newest) ? CRISIS_MS : CARD_MS;
    const timer = setTimeout(() => setDealt(dealt < drawn.length ? dealt + 1 : null), wait);
    return () => clearTimeout(timer);
  }, [dealt, ready]);
  // The same one until something changes, since `useTrip` compares it with the last one.
  const before = useMemo((): View => {
    if (dealt === null) return view;
    const left = drawn.slice(dealt);
    const seen = (id: string) => !left.includes(id);
    return {
      ...view,
      phase: { name: "draw" },
      hand: view.hand.filter(seen),
      crises: view.crises.filter(seen),
      boneyard: { count: view.boneyard.count + left.length, faceUp: [] },
    };
  }, [view, dealt]);
  if (dealt === null) return { view, deal: null };
  return { view: before, deal: { newest, dealt, count: drawn.length, skip: () => setDealt(null) } };
}

export default function Board(live: Props) {
  const { view: shown, deal } = useDeal(live.view);
  const real: Props = deal ? { ...live, view: shown, canAct: false } : live;
  const { trip, next, onDropped } = useTrip(real.view);
  const props: Props = trip ? { ...real, view: trip.before, canAct: false } : real;
  const { view } = props;
  const [look, setLook] = useState<Look | null>(null);
  const lookAt: LookAt = (title, ids) => ids.length > 0 && setLook({ title, ids });
  const [choosing, setChoosing] = useState(true);
  const { phase } = view;
  const question = phase.name === "fortune" ? phase.card : null;
  useEffect(() => setChoosing(true), [question]);

  useSoundWhen("crash", -view.planes);
  useSoundWhen("chime", view.log.length);
  useSoundWhen("refuse", view.crises.length);

  // Nothing to decide after a roll, unless it can be rolled again.
  const { canAct, act } = props;
  const rolled = canAct && phase.name === "board" && phase.dice.length > 0 && !canReroll(view, 0);
  useEffect(() => {
    if (!rolled) return;
    const timer = setTimeout(() => void act({ type: "keep" }), SHOW_ROLL_MS);
    return () => clearTimeout(timer);
  }, [rolled]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <Table
        home={(wide) => makeLayout(wide).home}
        field={(wide) => fieldOf(makeLayout(wide))}
        color={ASPHALT}
        surface={tarmacFace}
        light={DUSK}
        cardWidth={CARD_WIDTH}
        finish={props.looks.cards as CardFinish}
        closeUp={look?.ids.length === 1 ? closeUpOf({ ...props, id: look.ids[0]!, onClose: () => setLook(null) }) : null}
        tray={trip ? <Tray title={`${trip.stage === "flying" ? "Flying to" : "Welcome to"} ${DESTINATIONS[trip.id].name}`} text={trip.stage === "flying" ? "Fasten your seat belts." : "Mind the gap."} /> : deal ? <Dealing {...deal} /> : <Controls {...props} onChoose={() => setChoosing(true)} />}
      >
        <Everything {...props} lookAt={lookAt} trip={trip} onLanded={next} onDropped={onDropped} />
      </Table>
      {view.news.length > 0 && !look && (
        <div
          className="bg-notice"
          role="status"
          style={{ position: "absolute", top: 48, left: "50%", translate: "-50% 0", width: "max-content", maxWidth: "88%", pointerEvents: "none" }}
        >
          {view.news.join(" ")}
        </div>
      )}
      {canAct && choosing && view.choices.length > 0 && <Choice {...props} onClose={() => setChoosing(false)} />}
      {look && look.ids.length > 1 && (
        <Dialog title={look.title} onClose={() => setLook(null)}>
          <PictureGrid pictures={look.ids.map(pictureInfo)} />
        </Dialog>
      )}
    </div>
  );
}

const canReroll = (view: View, die: number) =>
  view.hangar[0] === "wings-of-fortune" && "dice" in view.phase && view.phase.dice[die]?.rerolled === false;

const flights = (view: View) => view.itinerary.flatMap((slot) => (slot && !flightProblem(view, slot.id) ? [slot.id] : []));

/** A card in a list, with its effect. Canisters say it all in the picture. */
const pictureInfo = (id: string) => {
  const { name, text } = describe(id);
  return { id, src: pictureOf(id), name, ...(!canister(id) && { text }) };
};

/** Whether a card in the hand can go in the Fuel Tank. */
const isFuel = (view: View, id: string) => !!canister(id) || (view.hangar[0] === "neon-stargazer" && isFortune(id));

/** A card up close, with buttons to use it. */
function closeUpOf({ id, view, canAct, act, onClose }: Props & { id: string; onClose: () => void }): CloseUpProps {
  const { name, text } = describe(id);
  const { phase } = view;
  const can = (...names: View["phase"]["name"][]) => canAct && names.includes(phase.name);
  const slot = can("action") && view.itinerary.find((s) => s?.id === id);
  const mine = view.hand.includes(id);
  const use = (action: Action) => () => {
    onClose();
    void act(action);
  };
  const buttons = (
    <>
      {slot && !flightProblem(view, slot.id) && (
        <Button kind="primary" icon={faPlaneDeparture} onClick={use({ type: "fly", destination: slot.id })}>
          Fly here
        </Button>
      )}
      {mine && can("action") && isFortune(id) && id !== "crisis-averted" && (
        <Button kind="primary" icon={faPlay} onClick={use({ type: "play", card: id })}>
          Play
        </Button>
      )}
      {mine && can("action") && isFuel(view, id) && (
        <Button kind={canister(id) ? "primary" : "normal"} icon={faGasPump} onClick={use({ type: "fuel", card: id })}>
          {canister(id) ? "Add fuel" : "Use as 4 fuel"}
        </Button>
      )}
      {mine && can("crisis") && id === "crisis-averted" && (
        <Button kind="primary" icon={faBan} onClick={use({ type: "avert" })}>
          Ignore the crisis
        </Button>
      )}
      {mine && can("discard", "trim") && (
        <Button kind="primary" icon={faTrash} onClick={use({ type: "discard", card: id })}>
          Discard
        </Button>
      )}
    </>
  );
  const back = id in DESTINATIONS ? BACKS.map : view.hangar.some((plane) => plane === id) ? BACKS.hangar : BACKS.boneyard;
  return { id, face: faceOf(id), back, label: `${name}. ${text}`, onClose, children: buttons };
}

/** Choosing from a pile for Garbage Collector, Crystal Ball or 20/20 Vision. */
function Choice({ view, act, onClose }: Props & { onClose: () => void }) {
  const [order, setOrder] = useState<string[]>([]);
  const { phase, choices } = view;
  const sorting = phase.name === "fortune" && phase.card === "2020-vision";
  const pictures = choices.map((id) => ({
    ...pictureInfo(id),
    ...(order.includes(id) && { badge: order.indexOf(id) + 1 }),
  }));
  const title = sorting ? "Next cards, soonest first" : phase.name === "fortune" && phase.card === "crystal-ball" ? "Pick a card from the Boneyard" : "Pick a canister from the Scrapyard";
  return (
    <Dialog title={title} onClose={onClose}>
      {sorting && <p>Tap the cards in the order you want to draw them.</p>}
      <PictureGrid
        pictures={pictures}
        onPick={(id) => {
          if (!sorting) return void act({ type: "choose", card: id });
          setOrder(order.includes(id) ? order.filter((other) => other !== id) : [...order, id]);
        }}
      />
      {sorting && (
        <div className="bg-row">
          <Button kind="primary" icon={faCheck} disabled={order.length < choices.length} onClick={() => void act({ type: "order", cards: order })}>
            Use this order
          </Button>
          <Button icon={faArrowRight} onClick={() => void act({ type: "order", cards: choices })}>
            Leave them
          </Button>
        </div>
      )}
    </Dialog>
  );
}

/** While cards are being drawn. */
function Dealing({ newest, dealt, count, skip }: { newest: string | null; dealt: number; count: number; skip: () => void }) {
  const crisis = newest !== null && isCrisis(newest);
  return (
    <Tray title={crisis ? `Crisis: ${describe(newest).name}!` : "Drawing cards"} text={newest === null ? "What will it be?" : crisis ? describe(newest).text : `${dealt} of ${count}: ${describe(newest).name}`}>
      {dealt < count && (
        <Button icon={faForward} onClick={skip}>
          Draw the rest
        </Button>
      )}
    </Tray>
  );
}

/** What is happening and what the player can do, in the strip under the table. */
function Controls({ view, canAct, act, result, onChoose }: Props & { onChoose: () => void }) {
  const { phase } = view;
  if (!canAct) return <Tray title={result ? (result.winners.length > 0 ? "You made it!" : "Game over") : "Destination Dash"} text={result?.reason ?? "Watching"} />;

  const counts = (most: number, choose: (count: number) => void) =>
    Array.from({ length: most + 1 }, (_, count) => (
      <Button key={count} small kind={count === 0 ? "normal" : "primary"} onClick={() => choose(count)}>
        {count}
      </Button>
    ));
  const board = (count: number) => void act({ type: "passengers", count });

  switch (phase.name) {
    case "crisis": {
      const { name, text } = describe(view.crises[0]!);
      return (
        <Tray title={`Crisis: ${name}`} text={text}>
          <Button kind="danger" icon={faBolt} onClick={() => void act({ type: "face" })}>
            Face it
          </Button>
          {view.hand.includes("crisis-averted") && (
            <Button kind="primary" icon={faBan} onClick={() => void act({ type: "avert" })}>
              Crisis Averted
            </Button>
          )}
        </Tray>
      );
    }
    case "draw": {
      const drawn = view.hand.length + view.crises.length;
      const crises = view.crises.length === 0 ? "" : ` ${view.crises.length === 1 ? "The crisis happens" : "The crises happen"} once you stop.`;
      return (
        <Tray title={`Avarice: ${drawn} of up to ${GREEDY_HAND} cards`} text={`Tap the Boneyard to draw one more, or stop here.${crises}`}>
          <Button kind="primary" icon={faPlus} onClick={() => void act({ type: "draw" })}>
            Draw a card
          </Button>
          <Button icon={faHand} onClick={() => void act({ type: "stop" })}>
            Stop drawing
          </Button>
        </Tray>
      );
    }
    case "leak": {
      const total = phase.dice.reduce((sum, die) => sum + die.value, 0);
      return (
        <Tray title={`Leaking ${total} fuel`} text={`You have ${view.fuel} in the Fuel Tank.`}>
          <Button kind="primary" icon={faArrowRight} onClick={() => void act({ type: "keep" })}>
            Continue
          </Button>
          {phase.dice.map(
            (die, i) =>
              canReroll(view, i) && (
                <Button key={i} icon={faArrowRotateRight} onClick={() => void act({ type: "reroll", die: i })}>
                  {`Reroll ${die.value}`}
                </Button>
              ),
          )}
        </Tray>
      );
    }
    case "drain":
      return <Tray title={`Remove ${phase.left} more fuel`} text="Tap cards in the Fuel Tank to discard them. You may lose more than you need to." />;
    case "trim":
      return <Tray title={`Discard ${view.hand.length - 5} more`} text="Avarice only lets you keep 5 cards. Drag them to the Scrapyard." />;
    case "action": {
      const ready = flights(view);
      const left = view.actionsLeft === null ? "Unlimited actions" : `${view.actionsLeft} ${view.actionsLeft === 1 ? "action" : "actions"} left`;
      return (
        <Tray title={left} text={ready.length > 0 ? "You can fly!" : view.hand.length > 0 ? "Add fuel or play a fortune. Tap any card to read it." : "You have no cards left to play."}>
          {ready.map((id) => (
            <Button key={id} kind="primary" icon={faPlaneDeparture} onClick={() => void act({ type: "fly", destination: id })}>
              {ready.length === 1 ? `Fly to ${DESTINATIONS[id].name}` : DESTINATIONS[id].name}
            </Button>
          ))}
          <Button icon={faFlagCheckered} onClick={() => void act({ type: "finish" })}>
            {view.actions === 0 ? "Do nothing" : "Finish turn"}
          </Button>
        </Tray>
      );
    }
    case "fortune":
      if (phase.card === "good-riddance") {
        return <Tray title="How many passengers leave?">{counts(Math.min(MOST_BY_CHOICE, view.passengers), board)}</Tray>;
      }
      if (phase.card === "reroute") {
        return <Tray title="Reroute" text="Tap the destination to send to the bottom of the Map." />;
      }
      return (
        <Tray title={describe(phase.card).name} text={describe(phase.card).text}>
          <Button kind="primary" icon={faEye} onClick={onChoose}>
            Show the cards
          </Button>
        </Tray>
      );
    case "discard":
      return <Tray title="Discard a card" text="You did nothing this turn. Drag a card to the Scrapyard." />;
    case "board":
      if (view.effects.includes("hack-the-system")) {
        return <Tray title="How many passengers board?">{counts(MOST_BY_CHOICE, board)}</Tray>;
      }
      if (phase.dice.length === 0) {
        return (
          <Tray title="Boarding" text="Roll to see how many passengers get on.">
            <Button kind="primary" icon={faDice} onClick={() => void act({ type: "roll" })}>
              Roll
            </Button>
          </Tray>
        );
      }
      return (
        <Tray title={`${phase.dice[0]!.value} ${phase.dice[0]!.value === 1 ? "passenger boards" : "passengers board"}`}>
          {canReroll(view, 0) && (
            <>
              <Button kind="primary" icon={faCheck} onClick={() => void act({ type: "keep" })}>
                Keep it
              </Button>
              <Button icon={faArrowRotateRight} onClick={() => void act({ type: "reroll", die: 0 })}>
                Roll again
              </Button>
            </>
          )}
        </Tray>
      );
    default:
      return <Tray title="Game over" />;
  }
}

function Everything({ view, canAct, act, lookAt, trip, onLanded, onDropped }: Props & { lookAt: LookAt; trip: Trip | null; onLanded: () => void; onDropped: (id: string) => void }) {
  const layout = makeLayout(useWide());
  const { phase } = view;
  const can = (name: View["phase"]["name"]) => canAct && phase.name === name;
  const isCard = (item: Item) => item.kind === "card" && view.hand.includes(item.data);
  const discarding = can("discard") || can("trim");
  const rerouting = phase.name === "fortune" && canAct && phase.card === "reroute";
  const canFly = can("action") && flights(view).length > 0;
  const crisis = view.crises[0];
  const { play, tank, scrapyard, boneyard } = layout;
  const cardArea = (scale: number): [number, number] => [CARD_WIDTH * scale + 0.2, CARD_HEIGHT * scale + 0.2];

  const scrapHeight = view.scrapyard.length * CARD_THICKNESS * scrapyard.scale;

  const lit = (): LitArea[] | null => {
    if (!canAct) return null;
    switch (phase.name) {
      case "crisis":
        return [around(play.at, play.width, CARD_HEIGHT * play.scale)];
      case "draw":
        return [onTop(boneyard.at, boneyard.scale, view.boneyard.count)];
      case "leak":
      case "board":
        return Array.from({ length: Math.max(1, phase.dice.length) }, (_, i): LitArea => ({ position: layout.die(i), size: [0.95, 0.95], shape: "round" }));
      case "drain":
        return [around(tank.at, tank.width, CARD_HEIGHT)];
      case "trim":
      case "discard":
        return [onTop(scrapyard.at, scrapyard.scale, view.scrapyard.length)];
      case "fortune":
        return rerouting ? view.itinerary.flatMap((s, i) => (s ? [around(layout.itinerary(i), CARD_WIDTH, CARD_HEIGHT)] : [])) : null;
      default:
        return null;
    }
  };

  const tankWidths = view.tank.map((t) => (t.doubled ? CARD_HEIGHT : CARD_WIDTH) * TANK_SCALE);
  const tankRow = row(tankWidths, tank.width - 0.1);
  const dice = "dice" in phase ? phase.dice : [];
  const canRoll = can("board") && dice.length === 0 && !view.effects.includes("hack-the-system");
  // Dice stay as they fell until the next roll.
  const lastRoll = useRef<number[]>([]);
  dice.forEach((die, i) => (lastRoll.current[i] = die.value));
  return (
    <>
      <Scenery layout={layout} view={view} />
      <RunwayLights layout={layout} on={!!trip || flights(view).length > 0} />
      <Highlight areas={lit()} />

      {view.itinerary.map((slot, i) => {
        if (!slot) return null;
        const at = layout.itinerary(i);
        return (
          <Destination
            key={slot.id}
            {...slot}
            at={at}
            view={view}
            stamped={trip?.id === slot.id && trip.stage !== "flying"}
            twirls={slot.closed && !rerouting}
            onTap={() => (rerouting ? void act({ type: "choose", card: slot.id }) : lookAt(DESTINATIONS[slot.id].name, [slot.id]))}
          >
            <DropZone
              id={`fly ${slot.id}`}
              position={at}
              size={[CARD_WIDTH + 0.15, CARD_HEIGHT + 0.5]}
              glow={{ position: at, size: [CARD_WIDTH, CARD_HEIGHT] }}
              label="Fly here"
              font={FONT}
              accepts={(item) => can("action") && item.kind === "plane" && (flightProblem(view, slot.id) ?? true)}
              onDrop={() => {
                onDropped(slot.id);
                return act({ type: "fly", destination: slot.id });
              }}
            />
          </Destination>
        );
      })}

      <Pile
        count={view.map.count}
        position={layout.map.at}
        scale={layout.map.scale}
        topId="map"
        back={BACKS.map}
        top={view.map.top && { id: view.map.top, face: faceOf(view.map.top) }}
        toy={!view.map.top}
        {...looking(view.map.top ? [view.map.top] : [], "Next destination", lookAt)}
      />
      <Pile
        count={view.log.length}
        position={layout.log.at}
        scale={layout.log.scale}
        back={BACKS.map}
        top={newest(view.log, stampedFace)}
        {...looking(view.log, "Travel Log", lookAt)}
      />
      <Pile
        count={view.boneyard.count}
        position={layout.boneyard.at}
        scale={layout.boneyard.scale}
        topId="boneyard"
        back={BACKS.boneyard}
        top={view.boneyard.faceUp[0] ? { id: view.boneyard.faceUp[0], face: faceOf(view.boneyard.faceUp[0]) } : null}
        toy={view.boneyard.faceUp.length === 0}
        {...(can("draw") ? { kind: "deck", toy: false, grab: true, onTap: () => void act({ type: "draw" }) } : looking(view.boneyard.faceUp, "Next cards, soonest first", lookAt))}
      />
      <Pile
        count={view.scrapyard.length}
        position={scrapyard.at}
        scale={scrapyard.scale}
        back={BACKS.boneyard}
        top={newest(view.scrapyard)}
        {...looking(view.scrapyard.toReversed(), "Scrapyard, newest first", lookAt)}
      />
      {view.hangar.map((id) => (
        <CardThing
          key={id}
          id={id}
          face={faceOf(id)}
          back={BACKS.hangar}
          position={layout.hangar.at}
          scale={layout.hangar.scale}
          {...looking([id], describe(id).name, lookAt)}
        />
      ))}

      {view.tank.map(({ card, value, doubled }, i) => {
        const [x, y, z] = tank.at;
        const at = x + tankRow.middles[i]!;
        const height = y + i * CARD_THICKNESS * 1.2 + 0.02;
        const tag = Math.min(0.36, tankRow.showing * 0.92);
        const covered = i < view.tank.length - 1 && tankRow.showing < tankWidths[i]!;
        return (
          <group key={card}>
            <CardThing
              id={card}
              face={faceOf(card)}
              back={BACKS.boneyard}
              position={[at, height, z]}
              rotation={[0, doubled ? Math.PI / 2 : 0, 0]}
              scale={TANK_SCALE}
              kind="look"
              grab
              onTap={() => (can("drain") ? void act({ type: "drain", card }) : lookAt("Fuel Tank", view.tank.map((t) => t.card)))}
            />
            {/* What it is worth, where the next card does not cover it. */}
            {(covered || doubled) && (
              <Words
                text={`${value}`}
                width={tag}
                height={0.36}
                color={CREAM}
                background={TOKEN}
                position={[at - tankWidths[i]! / 2 + tag / 2 + 0.02, height + CARD_THICKNESS + 0.01, z]}
              />
            )}
          </group>
        );
      })}

      {/* Crises lie on top of whatever is in effect, with the one that is happening on top. */}
      {[...view.effects, ...view.crises.toReversed()].map((id, i, all) => {
        const [x, y, z] = play.at;
        return (
          <CardThing
            key={id}
            id={id}
            face={faceOf(id)}
            back={BACKS.boneyard}
            from="boneyard"
            seconds={CARD_SECONDS}
            position={[x + row(all.map(() => CARD_WIDTH * play.scale), play.width - 0.1).middles[i]!, y + i * CARD_THICKNESS * 1.2 + 0.02, z]}
            scale={play.scale}
            {...looking([id], describe(id).name, lookAt)}
          />
        );
      })}

      <Plane layout={layout} view={view} grab={can("action")} highlight={canFly} trip={trip} onLanded={onLanded} />
      {Array.from({ length: Math.max(1, dice.length) }, (_, i) => (
        <Die
          key={i}
          id={`die ${i}`}
          value={dice[i]?.value ?? lastRoll.current[i] ?? 6}
          // The first roll of a turn, or a different one after rolling again.
          roll={dice[i] ? `${view.turn} ${phase.name} ${view.crises.length} ${dice[i]!.rerolled}` : undefined}
          position={layout.die(i)}
          size={0.52}
          {...(canRoll && { highlight: true, onRoll: () => void act({ type: "roll" }) })}
        />
      ))}

      <DropZone
        id="tank"
        position={tank.at}
        size={[tank.width, 2.3]}
        glow={{ position: tank.at, size: [tank.width, 1.95] }}
        label="Add fuel"
        font={FONT}
        accepts={(item) => can("action") && isCard(item) && isFuel(view, item.data)}
        onDrop={(item) => act({ type: "fuel", card: item.data })}
      />
      <DropZone
        id="play"
        position={play.at}
        size={[play.width, CARD_HEIGHT * play.scale + 0.4]}
        glow={{ position: play.at, size: [play.width, CARD_HEIGHT * play.scale + 0.1] }}
        label={crisis ? "Ignore it" : "Play"}
        font={FONT}
        accepts={(item) => {
          if (!isCard(item) || !isFortune(item.data)) return false;
          if (item.data === "crisis-averted") return can("crisis") || (can("action") && "Only against a crisis");
          return can("action");
        }}
        onDrop={(item) => act(item.data === "crisis-averted" ? { type: "avert" } : { type: "play", card: item.data })}
      />
      <DropZone
        id="scrapyard"
        position={[scrapyard.at[0], scrapHeight, scrapyard.at[2]]}
        size={cardArea(scrapyard.scale)}
        label="Discard"
        font={FONT}
        accepts={(item) => discarding && isCard(item)}
        onDrop={(item) => act({ type: "discard", card: item.data })}
      />

      {/* Also for people watching, who cannot use the cards. */}
      <Hand back={BACKS.boneyard} accepts={(item) => can("draw") && item.kind === "deck"} onDrop={() => act({ type: "draw" })} onTap={({ id }) => lookAt("", [id])} cards={view.hand.map((id) => ({ id, face: faceOf(id), data: id, from: "boneyard", seconds: CARD_SECONDS, ...(canister(id) && { tag: `${canister(id)}` }) }))} />
    </>
  );
}

/** Words on the table, in letters that suit the cards. */
const FONT = "ui-rounded, 'Segoe UI', system-ui, sans-serif";
const Words = (props: ComponentProps<typeof Label>) => <Label font={FONT} {...props} />;

const around = (position: Vec3, width: number, height: number): LitArea => ({ position, size: [width + 0.1, height + 0.1] });
const onTop = ([x, y, z]: Vec3, scale: number, count: number): LitArea => ({
  position: [x, y + count * CARD_THICKNESS * scale, z],
  size: [CARD_WIDTH * scale + 0.1, CARD_HEIGHT * scale + 0.1],
});
const newest = (ids: readonly string[], face = faceOf): { id: string; face: Face } | null => {
  const id = ids.at(-1);
  return id ? { id, face: face(id) } : null;
};
/** Lets the player tap something to see it, or everything in it, up close. */
const looking = (ids: readonly string[], title: string, lookAt: LookAt) =>
  ids.length > 0 ? { kind: "look", grab: true, onTap: () => lookAt(ids.length === 1 ? describe(ids[0]!).name : title, ids) } : {};

/** An open destination, with what it needs printed large underneath. */
function Destination({ id, closed, at: [x, y, z], view, stamped, twirls, onTap, children }: {
  id: DestinationId; closed: boolean; at: Vec3; view: View; stamped: boolean; twirls: boolean; onTap: () => void; children: ReactNode;
}) {
  const { passengers: [least, most] } = DESTINATIONS[id];
  const fuel = fuelNeeded(id, view.hangar);
  const enough = view.passengers >= least && view.passengers <= most;
  return (
    <>
      <CardThing
        id={id}
        face={faceOf(id)}
        back={BACKS.map}
        from="map"
        position={[x, y + (closed ? CARD_THICKNESS : 0), z]}
        {...(closed && { rotation: FACE_DOWN })}
        kind="look"
        grab
        twirls={twirls}
        onTap={onTap}
      />
      {stamped && <Stamp position={[x, y + CARD_THICKNESS + 0.012, z]} width={CARD_WIDTH} />}
      <Words text={`Fuel: ${fuel}`} width={CARD_WIDTH} height={0.27} color={view.fuel >= fuel ? GOOD : CREAM} position={[x, 0.02, z + 1.03]} />
      <Words text={`People: ${least}-${most}`} width={CARD_WIDTH} height={0.27} color={enough ? GOOD : CREAM} position={[x, 0.02, z + 1.28]} />
      {children}
    </>
  );
}

const PERSON = 0.44;

/** Passengers and planes. During a trip, they only get out once the plane has landed. */
function Plane({ layout, view, grab, highlight, trip, onLanded }: {
  layout: Layout; view: View; grab: boolean; highlight: boolean; trip: Trip | null; onLanded: () => void;
}) {
  const [x, , z]: Vec3 = trip ? layout.itinerary(trip.slot) : [0, 0, 0];
  const landing: Vec3 = [x, CARD_THICKNESS, z - 0.5];
  const outside = (i: number): Vec3 => [x + ((i % 4) - 1.5) * 0.27, CARD_THICKNESS, z + 0.02 + Math.floor(i / 4) * 0.24];
  const flying = trip?.stage === "flying";
  return (
    <>
      {Array.from({ length: SEATS }, (_, i) => (
        <Piece
          key={i}
          id={`passenger ${i}`}
          solid={{ radius: 0.3 * PERSON, height: PERSON }}
          position={i >= view.passengers ? layout.waiting(i) : trip?.stage === "landed" ? outside(i) : seatAt(layout.plane, i)}
        >
          {/* The seats face forward, away from the player. */}
          <group scale={PERSON} rotation={[0, i < view.passengers && trip?.stage !== "landed" ? Math.PI : 0, 0]}>
            <Person {...PASSENGERS[i % PASSENGERS.length]!} />
          </group>
        </Piece>
      ))}
      {Array.from({ length: view.planes }, (_, i) => (
        <Piece
          key={i}
          id={`plane ${i}`}
          kind="plane"
          position={i === 0 && trip ? landing : layout.spare(i)}
          grab={i === 0 ? grab : !trip}
          highlight={i === 0 && highlight}
        >
          {/* While it flies, it already waits unseen where it is going to land. */}
          <group visible={i > 0 || !flying}>
            <Cutout icon={faPlane} size={0.62} color={i === 0 ? CREAM : PARKED} turn={Math.PI / 2} />
          </group>
        </Piece>
      ))}
      {flying && <Flight key={trip.id} layout={layout} to={landing} dropped={trip.dropped} color={CREAM} onEnd={onLanded} />}
    </>
  );
}

const Stand = ({ size, position }: { size: [number, number]; position: Vec3 }) => (
  <Slab size={size} thickness={0.004} radius={0.08} face={standFace(...size)} position={position} shadow={false} />
);

/** Marked places and their names, which never move. */
function Scenery({ layout, view }: { layout: Layout; view: View }) {
  const { tank, play, plane, gauge } = layout;
  const place = (name: string, note: string, { at: [x, , z], scale }: { at: Vec3; scale: number }, width = CARD_WIDTH * scale) => (
    <group key={name}>
      <Stand size={[width, CARD_HEIGHT * scale]} position={[x, 0, z]} />
      <Words text={name} note={note} width={Math.max(width + 0.22, 1.05)} height={0.24} color={CREAM} position={[x, 0.02, z + (CARD_HEIGHT * scale) / 2 + 0.16]} />
    </group>
  );
  return (
    <>
      {[0, 1, 2].map((i) => (
        <Stand key={i} size={[CARD_WIDTH, CARD_HEIGHT]} position={layout.itinerary(i)} />
      ))}
      {place(`Map: ${view.map.count}`, "Destinations still to come. When you fly to one, the next card from here takes its place.", layout.map)}
      {place(`Log: ${view.log.length}/${Object.keys(DESTINATIONS).length}`, "Your travel log: every destination you have been to. Fill it to win.", layout.log)}
      {place(`Boneyard: ${view.boneyard.count}`, "The draw pile. Your new cards come from here. When it is empty, the Scrapyard is shuffled and becomes the new one.", layout.boneyard)}
      {place(`Scrapyard: ${view.scrapyard.length}`, "The discard pile. Used and discarded cards go here. Tap it to look through them.", layout.scrapyard)}
      {place("In effect", "Drag a fortune here to play it. Cards that last, and a crisis that is happening, stay here until they are over.", play, play.width)}
      {view.hangar.length > 0 && place("Your plane", "The model you are flying, and its ability. When it is destroyed, you get the next one.", layout.hangar)}
      {place(`Fuel Tank: ${view.fuel}`, "Drag fuel canisters here to fill your plane. Flying uses up all of it.", tank, tank.width)}
      <Cabin position={plane} />
      <Block size={[CABIN.width, CABIN.depth]} height={CABIN.seat} position={plane} />
      <Dial value={view.fuel} most={16} step={4} radius={gauge.radius} icon={faGasPump} position={gauge.at} />
      <Words text={`Passengers: ${view.passengers}/${SEATS}`} note={`Everyone on your plane. More board each turn, as many as the die shows. With more than ${SEATS}, the plane is destroyed.`} width={1.9} height={0.24} color={CREAM} position={[plane[0], 0.02, plane[2] + CABIN.depth / 2 + 0.17]} />
    </>
  );
}
