import { HEX_DIRECTIONS } from "@bored/engine";
import {
  Block, CARD_HEIGHT, CARD_WIDTH, CardThing, Cutout, Die, Disc, DropZone, FACE_DOWN, faceImage, Glow, Grow, Hand, HexGlow, hexPlace, HexTile, Ghost, Label, Mark,
  Person, Piece, Pile, Slab, Table, Thing, Trail, usePicked, useWide, type CardFinish, type CloseUpProps, type Vec3,
} from "@bored/table";
import { Button, Dialog, PictureGrid, Tray, useLessonRefusal, useSoundWhen, type BoardProps, type PictureInfo } from "@bored/ui";
import {
  faArrowRight, faArrowRotateLeft, faCheck, faFlagCheckered, faHeart, faLocust, faPersonWalking,
  faShoePrints, faStore, faTriangleExclamation, faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { useFrame } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import { MathUtils, type Group } from "three";
import { calamityOf, cardOf, COLORS, seasonOf, SUMMER, WINTER, type Color, type Step } from "./cards.js";
import { Ground, Idol, IdolLight, Nature, SEAS, SKIES, snowFace, isOpenSea } from "./island.js";
import { makeLayout, RADIUS, SHELF_HEIGHT, TILE_HEIGHT, type Layout } from "./layout.js";
import { calamityBack, calamityFace, CARD_BACK, cardFace, ICONS, INK, nameOf, PLAQUE, POWER_ICON, SLOT, TILE_DIE, tileFace, WOOD } from "./look.js";
import {
  besideLocusts, CELLS, eatenBy, flightDistance, flights, goldOn, harmful, HEALTH, IDOL_COST, left, MIDDLE, MOST_GOLD, neighbours, nextSteps, walks, YEARS,
  type Action, type Config, type Flight, type View,
} from "./rules.js";

type Props = BoardProps<View, Action, Config>;

/** A walk being tried out. Nothing happens until the player confirms it. */
interface Draft {
  card: string;
  path: number[];
  /** Laminar Flow: any tile will do. */
  jump: boolean;
}
interface Local {
  draft: Draft | null;
  setDraft: (draft: Draft | null) => void;
  look: (at: Look) => void;
}
/** What is being looked at closely: one card, or some pictures. */
type Look = { card: string } | { calamity: Calamity } | { title: string; pictures: PictureInfo[] };

/** The sides of the tray with the sea. */
const TRAY = "#4a3323";
/** Plants are tallest when they are ready to harvest. Always much larger than what grows on the tiles. */
const GROWN = { spring: 0.95, summer: 1.15, autumn: 1.4, winter: 1.05 };
/** Seeds beside the island. */
const WAITING = 0.62;
/** Light under what matters on the island: gold for the player's plants, red for what eats them. */
const PLANT_GLOW = "#ffd23c";
const LOCUST_GLOW = "#ff3b22";
/** Of arrows and warnings. */
const DANGER_LIGHT = "#ff4a2e";
const NAMES = { spring: "Spring", summer: "Summer", autumn: "Autumn", winter: "Winter" };
const NEXT = { spring: "summer", summer: "autumn", autumn: "winter", winter: "spring" } as const;
/** Long enough to read what happened. */
const NEWS_MS = 4500;
const GOLD = "#e8c25a";
const DANGER = "#c4281f";
const SKIN = "#e8b48a";
const IRON = "#9aa0a8";

export default function Board(props: Props) {
  const { view, canAct, act } = props;
  const { phase } = view;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [look, setLook] = useState<Look | null>(null);
  const [choosing, setChoosing] = useState(true);
  useEffect(() => {
    setDraft(null);
    setChoosing(true);
  }, [view.hand.length, view.season, phase.name, view.year]);

  const happened = `${view.year} ${view.season} ${view.used.join()} ${view.calamities.length} ${view.news.join(" ")}`;
  const [told, setTold] = useState("");
  const [read, setRead] = useState("");
  // The camp moves first, so that the message does not cover it.
  const wait = view.year > 1 && view.season === "spring" && view.used.length === 0 ? SWAP_SECONDS * 1000 : 0;
  useEffect(() => {
    const timers = [setTimeout(() => setTold(happened), wait), setTimeout(() => setRead(happened), wait + NEWS_MS)];
    return () => timers.forEach(clearTimeout);
  }, [happened]);

  useSoundWhen("crash", -view.health);
  useSoundWhen("chime", view.gold);
  useSoundWhen("rumble", COLORS.reduce((sum, color) => sum + Number(view.idols[color].lesser) + Number(view.idols[color].greater), 0));

  const refuse = useLessonRefusal();
  const local: Local = { draft, setDraft, look: setLook };
  const onClose = () => setLook(null);
  const closeUp = !look || "pictures" in look ? null : "card" in look ? closeUpOf({ ...props, setDraft, id: look.card, refusal: refuse(look.card), onClose }) : calamityUpClose(look.calamity, onClose);
  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <Table home={(wide) => makeLayout(wide).home} tilt={0.45} color={TRAY} sea={{ ...SEAS[view.season], open: (x, z, wide) => isOpenSea(makeLayout(wide).docks, x, z) }} light={SKIES[view.season]} finish={props.looks.cards as CardFinish} closeUp={closeUp} tray={<Controls {...props} {...local} onChoose={() => setChoosing(true)} />}>
        <Everything {...props} {...local} />
      </Table>
      {view.news.length > 0 && told === happened && read !== happened && !draft && (
        <div
          className="bg-notice"
          role="status"
          style={{ position: "absolute", top: 48, left: "50%", translate: "-50% 0", width: "max-content", maxWidth: "88%", pointerEvents: "none" }}
        >
          {view.news.join(" ")}
        </div>
      )}
      {canAct && phase.name === "recover" && choosing && (
        <Dialog title="Take back a card" onClose={() => setChoosing(false)}>
          <PictureGrid pictures={cardPictures(view, view.used.filter((id) => id !== "rejuvenate"))} onPick={(card) => void act({ type: "recover", card })} />
        </Dialog>
      )}
      {look && "pictures" in look && (
        <Dialog title={look.title} onClose={() => setLook(null)}>
          <PictureGrid pictures={look.pictures} />
        </Dialog>
      )}
    </div>
  );
}

const faceOf = (view: View, id: string) => cardFace(id, view.idols[cardOf(id).color], !canUse(view, id));
const pictureOf = (view: View, id: string) => faceImage(faceOf(view, id), CARD_WIDTH / CARD_HEIGHT);
const TOO_SLIPPERY = "Slippery Slope: no cards with a wildcard for the rest of winter";

const WORDS: Record<Step, string> = { leaf: "leaf", sun: "sun", water: "water", wild: "any colour" };
const listed = (steps: readonly Step[]) => {
  const counts = new Map<Step, number>();
  for (const step of steps) counts.set(step, (counts.get(step) ?? 0) + 1);
  return [...counts].map(([step, count]) => (count > 1 ? `${count} ${WORDS[step]}` : WORDS[step])).join(", ");
};
const stepsText = (steps: readonly Step[]) => `Walk on ${listed(steps)}.`;

const cardPictures = (view: View, ids: readonly string[]): PictureInfo[] =>
  ids.map((id) => ({ id, src: pictureOf(view, id), name: nameOf(id), text: stepsText(cardOf(id).steps) }));

/** What a card does for this player right now. */
function describe(view: View, id: string): string {
  const { color, power } = cardOf(id);
  const end = view.idols[color].lesser ? "End on any of them." : `End on ${color}.`;
  const what = power && (view.idols[color].greater ? `Power: ${power.text}` : `Power, locked until you own the greater ${color} idol: ${power.text}`);
  return [!canUse(view, id) && `${TOO_SLIPPERY}.`, stepsText(cardOf(id).steps), end, what].filter(Boolean).join(" ");
}

/** A card up close, with buttons to use it. */
function closeUpOf({ view, canAct, act, id, setDraft, refusal, onClose }: Props & Pick<Local, "setDraft"> & { id: string; refusal: string | null; onClose: () => void }): CloseUpProps {
  const mine = canAct && view.phase.name === "move" && view.hand.includes(id);
  const usable = canUse(view, id);
  const walkable = usable && walks(view, id).length > 0;
  const instead = mine && usable && cardOf(id).power?.instead && isUnlocked(view, id) && (id !== "rainbows" || view.calamities.length > 0);
  const buttons = (
    <>
      {mine && !usable && <span className="bg-notice">{TOO_SLIPPERY}</span>}
      {mine && refusal && <span className="bg-notice">{refusal}</span>}
      {mine && walkable && !refusal && (
        <Button
          kind="primary"
          icon={faPersonWalking}
          onClick={() => {
            onClose();
            setDraft({ card: id, path: [], jump: false });
          }}
        >
          Walk with this
        </Button>
      )}
      {instead && !refusal && (
        <Button
          icon={POWER_ICON}
          onClick={() => {
            onClose();
            if (id === "laminar") setDraft({ card: id, path: [], jump: true });
            else void act({ type: "power", card: id });
          }}
        >
          Use power
        </Button>
      )}
    </>
  );
  return { id, face: faceOf(view, id), back: CARD_BACK, label: `${nameOf(id)}. ${describe(view, id)}`, onClose, children: buttons };
}

type Calamity = View["calamities"][number];
const calamityFaceOf = ({ id, direction, tile }: Calamity) => calamityFace(id!, seasonOf(id!), direction, tile);
const calamityPicture = (calamity: Calamity): PictureInfo => ({
  id: calamity.key,
  src: faceImage(calamityFaceOf(calamity), CARD_WIDTH / CARD_HEIGHT),
  name: calamityOf(calamity.id!).name,
  text: calamityOf(calamity.id!).text,
});

const calamityUpClose = (calamity: Calamity, onClose: () => void): CloseUpProps => {
  const { name, text } = calamityOf(calamity.id!);
  return { id: calamity.key, face: calamityFaceOf(calamity), back: calamityBack(seasonOf(calamity.id!)), label: `${name}. ${text}`, onClose };
};

/** The calamity about to happen, if it is not going to be ignored. */
const threat = (view: View) => (view.cover > 0 ? null : (view.calamities.at(-1) ?? null));
const danger = (view: View): number[] => {
  const next = threat(view);
  return next?.id ? harmful(view.tiles, next.id, next.tile) : [];
};
/** Which of this season's calamity cards is next. There can be more than five, as some bring others. */
const numberOf = ({ past, calamities }: View) => ({ number: past.length + 1, total: past.length + calamities.length });
const countOf = (view: View) => `Calamity ${numberOf(view).number} of ${numberOf(view).total}`;
/** What a calamity will do, with what was rolled for it. */
function foretell(view: View, { id, direction, tile }: View["calamities"][number]): string {
  if (direction !== null) {
    const distance = view.lasting.includes("wings") ? "two tiles" : "one tile";
    return `All locusts move ${distance} ${HEX_DIRECTIONS[direction]!.name}, and come back in on the other side.`;
  }
  if (tile) return id === "blizzard" ? `Every ${tile} tile is harmful.` : `Every tile except ${tile} is harmful.`;
  return id === "slope" ? "After this turn, cards with a wildcard cannot be used for the rest of winter." : calamityOf(id!).text;
}
const isUnlocked = (view: View, id: string) => !!cardOf(id).power && view.idols[cardOf(id).color].greater;
const canUse = (view: View, id: string) => !(view.slippery && cardOf(id).wild);
const nextIdol = (view: View, color: Color) => {
  const { lesser, greater } = view.idols[color];
  return !lesser ? "lesser" : !greater ? "greater" : null;
};

/** What the locusts will do, if the player goes through with the walk they are trying out. */
function forecast(view: View, draft: Draft | null): { moves: Flight[]; eaten: number[] } {
  const next = threat(view);
  const path = draft?.path ?? [];
  const at = path.at(-1) ?? view.at;
  const finished = !!draft && !draft.jump && path.length === cardOf(draft.card).steps.length;
  const cleared = finished && draft.card === "irradiate" && isUnlocked(view, draft.card) ? [...path, ...neighbours(at)] : path;
  const tiles = view.tiles.map((tile, cell) => (cleared.includes(cell) ? { ...tile, locust: null } : tile));
  if (next?.id === "appetite") return { moves: [], eaten: besideLocusts(tiles) };
  if (next?.id !== "advance") return { moves: [], eaten: [] };
  const moves = flights(tiles, at, next.direction!, flightDistance(view.lasting));
  return { moves, eaten: eatenBy(tiles, moves) };
}
const warning = (eaten: number) => (eaten === 0 ? "" : eaten === 1 ? "1 plant will be eaten!" : `${eaten} plants will be eaten!`);

/** What walking this way brings in. */
function harvest(view: View, { card, path }: Draft): number {
  if (view.season !== "autumn") return 0;
  const gold = path.reduce((sum, cell) => sum + goldOn(view.tiles, cell), 0);
  return Math.min(card === "reap" && isUnlocked(view, card) ? gold * 2 : gold, MOST_GOLD - view.gold);
}

function Controls({ view, canAct, act, result, draft, setDraft, onChoose }: Props & Local & { onChoose: () => void }) {
  const { item } = usePicked();
  const { phase, season } = view;
  if (!canAct) return <Tray title={result ? (result.winners.length > 0 ? "Jubilee!" : "Game over") : "Jubilee"} text={result?.reason ?? "Watching"} />;

  if (phase.name === "market") {
    const wanted = COLORS.flatMap((color) => {
      const idol = nextIdol(view, color);
      return idol && view.gold >= IDOL_COST[idol] ? [{ color, idol } as const] : [];
    });
    const prices = `Lesser idols cost ${IDOL_COST.lesser} and greater ones ${IDOL_COST.greater}`;
    const last = view.year >= YEARS;
    return (
      <Tray
        title={`The end of year ${view.year}`}
        text={`You have ${view.gold} gold. ${prices}${wanted.length > 0 ? ": drag a coin to one, or choose here" : ""}.`}
      >
        {wanted.map(({ color, idol }) => (
          <Button key={color} small icon={ICONS[color]} onClick={() => void act({ type: "buy", color, idol })}>
            {`${idol === "lesser" ? "Lesser" : "Greater"} ${color}`}
          </Button>
        ))}
        <Button kind="primary" icon={last ? faFlagCheckered : faArrowRight} onClick={() => void act({ type: "nextYear" })}>
          {last ? "Finish" : `Start year ${view.year + 1}`}
        </Button>
      </Tray>
    );
  }
  if (phase.name === "recover") {
    return (
      <Tray title="Rejuvenate" text="Take back a card you have used this year.">
        <Button kind="primary" icon={faStore} onClick={onChoose}>
          Show the cards
        </Button>
        <Button onClick={() => void act({ type: "recover", card: null })}>Take none</Button>
      </Tray>
    );
  }
  if (phase.name === "swap") {
    return (
      <Tray title="Shifting Sands" text={item?.kind === "tile" ? "Now tap the tile to swap it with." : "Drag a tile onto another to swap them, or tap both."}>
        <Button onClick={() => void act({ type: "swap", cells: null })}>Leave them</Button>
      </Tray>
    );
  }

  if (draft) {
    const { card, path, jump } = draft;
    const { steps, color } = cardOf(card);
    const rest = jump ? [] : left(steps, path.map((cell) => view.tiles[cell]!.kind))!;
    const done = path.length > 0 && rest.length === 0;
    const gold = harvest(view, draft);
    const hurts = done && danger(view).includes(path.at(-1)!);
    const ending = view.idols[color].lesser ? "" : `, ending on ${color}`;
    const text = done
      ? [gold > 0 && `Harvests ${gold} gold.`, hurts && "You will lose 1 health there!", warning(forecast(view, draft).eaten.length)].filter(Boolean).join(" ") || "Ready?"
      : jump
        ? "Tap any tile."
        : `Still to walk on: ${listed(rest)}${ending}. Tap a tile, or drag your farmer.`;
    return (
      <Tray title={nameOf(card)} text={text}>
        {done && (
          <Button
            kind="primary"
            icon={faCheck}
            onClick={() => void act(jump ? { type: "power", card, to: path[0]! } : { type: "walk", card, path })}
          >
            {jump ? "Jump" : "Walk"}
          </Button>
        )}
        {path.length > 0 && (
          <Button icon={faArrowRotateLeft} onClick={() => setDraft({ ...draft, path: path.slice(0, -1) })}>
            Undo
          </Button>
        )}
        <Button icon={faXmark} iconOnly onClick={() => setDraft(null)}>
          Put back
        </Button>
      </Tray>
    );
  }

  const next = view.calamities.at(-1);
  if (next?.id) {
    const count = countOf(view);
    const { name } = calamityOf(next.id);
    const text = [foretell(view, next), warning(forecast(view, null).eaten.length)].filter(Boolean).join(" ");
    const hurts = danger(view).includes(view.at);
    return (
      <Tray
        title={hurts ? "Get off this harmful tile!" : "Play a card, or stay"}
        text={view.cover > 0 ? `${count} is ${name}, but Sunshine and Rainbows keeps it away.` : `${count}, ${name}: ${text}`}
      >
        <Button kind={hurts ? "danger" : "primary"} icon={faPersonWalking} onClick={() => void act({ type: "stay" })}>
          Stay here
        </Button>
      </Tray>
    );
  }
  const ripe = view.tiles.some((_, cell) => goldOn(view.tiles, cell) > 0);
  return (
    <Tray
      title={NAMES[season]}
      text={
        season === "spring"
          ? "Drag a card onto a tile, or tap it. You plant a seed if you end on a leaf tile."
          : ripe
            ? "Walk through plants to harvest their gold."
            : "Nothing left to harvest."
      }
    >
      <Button kind={season === "autumn" && !ripe ? "primary" : "normal"} icon={faArrowRight} onClick={() => void act({ type: "nextSeason" })}>
        {`Go to ${NEXT[season]}`}
      </Button>
    </Tray>
  );
}

/** Tiles of a kind are numbered. */
const variantOf = (tile: string) => Number(tile.split("-")[1] ?? 0);
const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1);
const placeOf = (cell: number, y = TILE_HEIGHT): Vec3 => hexPlace(CELLS[cell]!, RADIUS, y);
/** Two tiles trading places take their time, and circle around each other. */
const SWAP_SECONDS = 2.2;
/** The tiles that traded places last, and whether that is happening now. */
function useSwapped(ids: string[]): { ids: string[]; now: boolean } {
  const [seen, setSeen] = useState({ order: ids, ids: [] as string[] });
  const [settled, setSettled] = useState(seen);
  const changed = ids.join() !== seen.order.join();
  // Before anything is drawn, so that the tiles know how to move right from the start.
  if (changed) setSeen({ order: ids, ids: ids.filter((id, i) => id !== seen.order[i]) });
  useEffect(() => {
    const timer = setTimeout(() => setSettled(seen), SWAP_SECONDS * 1000 + 300);
    return () => clearTimeout(timer);
  }, [seen]);
  return { ids: seen.ids.length === 2 ? seen.ids : [], now: seen.ids.length === 2 && settled !== seen };
}

const beside = ([x, y, z]: Vec3, dx: number, dz: number): Vec3 => [x + dx, y, z + dz];

function Everything({ view, canAct, act, draft, setDraft, look }: Props & Local) {
  const layout = makeLayout(useWide());
  const { phase, tiles, season } = view;
  const { item } = usePicked();
  const moving = canAct && phase.name === "move";
  const swapping = canAct && phase.name === "swap";
  const shopping = canAct && phase.name === "market";
  const stormy = season === "summer" || season === "winter" ? season : null;

  /** Tiles the pawn can go to next while trying out this walk. */
  const reachable = ({ card, path, jump }: Draft): number[] => {
    if (!jump) return nextSteps(view, card, path);
    return path.length > 0 ? [] : tiles.flatMap((tile, cell) => (tile.kind !== "camp" && cell !== view.at ? [cell] : []));
  };
  const step = (current: Draft, cell: number) => setDraft({ ...current, path: [...current.path, cell] });
  const starting = (card: string): Draft => ({ card, path: [], jump: false });
  const steps = draft && moving ? reachable(draft) : [];
  const frozen = danger(view);
  const at = draft?.path.at(-1) ?? view.at;

  const next = threat(view);
  const shown = view.calamities.at(-1);
  const { moves, eaten } = forecast(view, draft);

  // Those that are still in effect lie apart from the ones that are over. Older saves do not remember which card it was.
  const lasting = view.lasting.map((id) => view.past.find((c) => c.id === id) ?? { key: `lasting ${id}`, id, direction: null, tile: null });
  const past = view.past.filter((c) => !lasting.includes(c));
  const pastTop = past.at(-1);
  const swapped = useSwapped(tiles.map((tile) => tile.id));
  const { signs } = layout;
  const sign = (place: keyof typeof signs.places, long: string, short: string, note: string) => (
    <Label text={signs.short ? short : long} note={note} position={signs.places[place].at} width={signs.places[place].width} height={signs.height} color={INK} tag={PLAQUE} />
  );

  const newest = view.used.at(-1);
  const flatter = (scale: number): [number, number] => [CARD_WIDTH * scale, CARD_HEIGHT * scale];
  const usedHeight = view.used.length * 0.024 * layout.used.scale;

  return (
    <>
      <Ground docks={layout.docks} />
      {CELLS.map((_, cell) => (
        <Block key={cell} size={[RADIUS * 1.5, RADIUS * Math.sqrt(3)]} height={TILE_HEIGHT} position={placeOf(cell, 0)} />
      ))}
      {tiles.map((tile, cell) => (
        <Thing key={tile.id} id={tile.id} kind="tile" data={cell} position={placeOf(cell, 0)} grab={swapping} sound="rumble" {...(swapped.ids.includes(tile.id) && { seconds: SWAP_SECONDS, swing: { out: 1.3, up: 1 } })}>
          <HexTile
            radius={RADIUS * 0.975}
            thickness={TILE_HEIGHT}
            color={WOOD[tile.kind]}
            face={tileFace(tile.id, tile.kind, frozen.includes(cell))}
            // A harmful tile shows its red edge instead.
            cover={{ face: snowFace(variantOf(tile.id)), shown: season === "winter" && !frozen.includes(cell) }}
          />
          <Nature kind={tile.kind} season={season} variant={variantOf(tile.id)} />
        </Thing>
      ))}
      {tiles.map((_, cell) => (
        <DropZone
          key={cell}
          id={`cell ${cell}`}
          position={placeOf(cell)}
          size={[RADIUS * 1.5, RADIUS * 1.7]}
          hex={RADIUS * 0.94}
          accepts={(held) => {
            if (held.kind === "tile") return swapping && held.data !== cell;
            if (!moving) return false;
            if (held.kind === "pawn") return draft ? reachable(draft).includes(cell) : cell !== view.at && "Choose a card first";
            if (held.kind !== "card" || !view.hand.includes(held.data)) return false;
            if (!canUse(view, held.data)) return TOO_SLIPPERY;
            return reachable(starting(held.data)).includes(cell);
          }}
          onDrop={(held) => {
            if (held.kind === "tile") return act({ type: "swap", cells: [held.data, cell] });
            // Another card starts a walk of its own, and the first one goes back to the hand.
            step(held.kind === "card" ? starting(held.data) : draft!, cell);
          }}
        />
      ))}
      {swapped.now && swapped.ids.map((id) => <HexGlow key={id} radius={RADIUS * 0.94} position={placeOf(tiles.findIndex((tile) => tile.id === id))} color="#ffffff" />)}
      {!item && steps.map((cell) => <HexGlow key={cell} radius={RADIUS * 0.94} position={placeOf(cell)} onTap={() => step(draft!, cell)} />)}
      {draft?.path.map((cell) => (
        <group key={cell}>
          <HexGlow radius={RADIUS * 0.94} position={placeOf(cell)} color="#ffffff" />
          {cell !== at && <Mark icon={faShoePrints} size={0.34} color="#4a2c14" position={beside(placeOf(cell, TILE_HEIGHT + 0.03), 0, 0.58)} />}
        </group>
      ))}

      {/* Every leaf tile has a plant of its own, which waits beside the island. */}
      {tiles.map((tile, cell) =>
        tile.kind === "leaf" ? (
          <Piece
            key={`plant ${tile.id}`}
            id={`plant ${tile.id}`}
            position={tile.plant ? beside(placeOf(cell), 0.34, -0.32) : layout.plant(variantOf(tile.id))}
            solid={{ radius: 0.2, height: 0.5 }}
            grab={!steps.includes(cell)}
          >
            <Grow to={tile.plant ? GROWN[season] : WAITING}>
              {tile.plant && <Glow color={eaten.includes(cell) ? DANGER_LIGHT : PLANT_GLOW} size={1} position={[0, 0.03, 0]} strength={tile.picked ? 0 : 0.9} breathing={0.25} />}
              <Sprout gold={season === "autumn" ? goldOn(tiles, cell) : 0} />
            </Grow>
          </Piece>
        ) : null,
      )}
      {tiles.map(
        (tile, cell) =>
          tile.locust && (
            <Piece
              key={tile.locust}
              id={tile.locust}
              kind="toy"
              position={draft?.path.includes(cell) ? beside(placeOf(cell), ...BEATEN_SPOT) : beside(placeOf(cell), ...LOCUST_SPOT)}
              solid={{ radius: 0.26, height: 0.14 }}
              // Otherwise a finger that slips a little picks it up instead of walking there.
              grab={!steps.includes(cell)}
            >
              <Glow color={LOCUST_GLOW} size={1.4} position={[0, 0.02, 0]} strength={draft?.path.includes(cell) ? 0 : 0.85} breathing={0.25} />
              <Beaten now={!!draft?.path.includes(cell)} />
            </Piece>
          ),
      )}
      {next?.id === "advance" && moves.map((flight) => <Path key={flight.locust} flight={flight} tiles={tiles} direction={next.direction!} />)}
      {eaten.map((cell) => (
        <Mark key={cell} icon={faTriangleExclamation} size={0.34} color={DANGER_LIGHT} position={beside(placeOf(cell, TILE_HEIGHT + 0.03), 0.6, 0.08)} breathing={0.35} />
      ))}
      <Piece id="pawn" kind="pawn" solid={{ radius: 0.27, height: 0.95 }} position={beside(placeOf(at), -0.3, 0.2)} grab {...(draft && steps.length > 0 && { highlight: true })}>
        <group scale={0.92}>
          <Farmer />
        </group>
      </Piece>

      <Slab {...layout.shelf} thickness={SHELF_HEIGHT} radius={0.14} color="#5b3a22" solid />
      {COLORS.map((color) => {
        const [x, y, z] = layout.pair(color);
        const [width, height] = layout.pairSize;
        const wanted = nextIdol(view, color);
        const affordable = shopping && !!wanted && view.gold >= IDOL_COST[wanted];
        const buy = () => act({ type: "buy", color, idol: wanted! });
        return (
          <group key={color}>
            {(["lesser", "greater"] as const).map((idol, i) => (
              <IdolLight key={idol} color={color} great={idol === "greater"} owned={view.idols[color][idol]} position={[x + (i * 2 - 1) * layout.apart, y, z]} />
            ))}
            {(["lesser", "greater"] as const).map((idol, i) => (
              <Piece
                key={idol}
                id={`idol ${color} ${idol}`}
                position={[x + (i * 2 - 1) * layout.apart, y, z]}
                {...(affordable && idol === wanted && { highlight: true, onTap: () => void buy() })}
              >
                <Idol color={color} great={idol === "greater"} owned={view.idols[color][idol]} />
              </Piece>
            ))}
            <Label text={wanted ? `${capital(wanted)} ${color}: ${IDOL_COST[wanted]} gold` : `${capital(color)} complete`} width={width * 0.96} height={0.25} position={[x, y + 0.01, z + 0.62]} color={INK} tag={PLAQUE} />
            <DropZone
              id={`buy ${color}`}
              position={[x, y, z + 0.1]}
              size={[width, height]}
              accepts={(held) => held.kind === "coin" && (affordable || (shopping && !wanted ? "You have both idols" : false))}
              onDrop={buy}
            />
          </group>
        );
      })}
      <Purse view={view} layout={layout} spending={shopping} />

      <Slab size={flatter(layout.used.scale)} thickness={0.004} radius={0.08} face={SLOT} position={layout.used.at} shadow={false} />
      <Slab size={flatter(layout.past.scale)} thickness={0.004} radius={0.08} face={SLOT} position={layout.past.at} shadow={false} />
      <Slab size={flatter(layout.lasting(0).scale)} thickness={0.004} radius={0.08} face={SLOT} position={[layout.lasting(0).at[0], 0, layout.lasting(0).at[2]]} shadow={false} />
      {sign("used", "Used", "Used", "Cards you have played this year. You get them all back next year.")}
      {sign("past", "Past", "Past", "Calamities that are over.")}
      {sign("lasting", "Lasting", "Lasting", `Calamities that stay in effect until ${stormy ?? "the season"} ends.`)}
      {shown && sign("next", view.cover > 0 ? `${countOf(view)}: ignored` : `${countOf(view)}: after your move`, view.cover > 0 ? "Ignored" : `${numberOf(view).number} of ${numberOf(view).total}`, view.cover > 0 ? "Sunshine and Rainbows keeps this calamity away." : "Play a card or stay where you are, and then this calamity happens.")}
      {view.calamities.length > 1 && sign("later", `Still face down: ${view.calamities.length - 1}`, `To come: ${view.calamities.length - 1}`, `The rest of the calamity cards that were drawn for this ${season}. The next one is turned over after each turn, and ${season} ends after the last.`)}

      <Pile
        count={view.used.length}
        position={layout.used.at}
        scale={layout.used.scale}
        back={CARD_BACK}
        top={newest ? { id: newest, face: faceOf(view, newest) } : null}
        kind="look"
        grab
        onTap={() => look(view.used.length === 1 ? { card: newest! } : { title: "Used cards, newest first", pictures: cardPictures(view, view.used.toReversed()) })}
      />
      {draft && (
        <CardThing
          id={draft.card}
          kind="look"
          grab
          onTap={() => look({ card: draft.card })}
          face={faceOf(view, draft.card)}
          back={CARD_BACK}
          position={[layout.used.at[0], usedHeight + 0.05, layout.used.at[2]]}
          scale={layout.used.scale}
        />
      )}

      {stormy &&
        view.calamities.map((calamity, i) => {
          const order = view.calamities.length - 1 - i;
          const { at: position, scale } = order === 0 ? layout.next : layout.later(order - 1, view.calamities.length - 1);
          return (
            <CardThing
              key={calamity.key}
              id={calamity.key}
              kind="look"
              {...(calamity.id
                ? { face: calamityFaceOf(calamity), grab: true, onTap: () => look({ calamity }) }
                : { toy: true })}
              from={deckId(stormy)}
              back={calamityBack(stormy)}
              position={calamity.id ? position : [position[0], position[1] + 0.03, position[2]]}
              {...(!calamity.id && { rotation: FACE_DOWN })}
              scale={scale}
            />
          );
        })}
      {stormy &&
        lasting.map((calamity, i) => {
          const { at: position, scale } = layout.lasting(i);
          return (
            <CardThing
              key={calamity.key}
              id={calamity.key}
              kind="look"
              grab
              onTap={() => look({ calamity })}
              face={calamityFaceOf(calamity)}
              back={calamityBack(stormy)}
              position={position}
              scale={scale}
            />
          );
        })}
      {(["summer", "winter"] as const).map((name) => (
        <Pile
          key={name}
          count={undrawn(view, name)}
          position={layout.decks[name].at}
          scale={layout.decks[name].scale}
          topId={deckId(name)}
          back={calamityBack(name)}
          toy
        />
      ))}
      {pastTop && (
        <Pile
          count={past.length}
          position={layout.past.at}
          scale={layout.past.scale}
          back={calamityBack(seasonOf(pastTop.id))}
          top={{ id: pastTop.key, face: calamityFaceOf(pastTop) }}
          kind="look"
          grab
          onTap={() => look(past.length === 1 ? { calamity: past[0]! } : { title: "Past calamities, newest first", pictures: past.toReversed().map(calamityPicture) })}
        />
      )}
      <Dice shown={shown} places={layout.dice} />
      {view.calamities.length === 0 && (
        <Label text={phase.name === "market" ? `End of year ${view.year}` : `${NAMES[season]}, year ${view.year}`} width={3.3} height={0.85} color={INK} tag={PLAQUE} position={beside(layout.season, 0, 0)} />
      )}

      {/* Also for people watching, who cannot use the cards. */}
      <Hand
        back={CARD_BACK}
        onTap={({ id }) => look({ card: id })}
        cards={view.hand.filter((id) => id !== draft?.card).map((id) => ({ id, data: id, face: faceOf(view, id) }))}
      />
    </>
  );
}

const deckId = (season: "summer" | "winter") => `${season} deck`;
/** Cards left in a deck. It is put back together when its season comes round again. */
function undrawn(view: View, name: "summer" | "winter"): number {
  const inUse = name === "winter" ? view.season === "winter" : view.season === "summer" || view.season === "autumn";
  const all: readonly { copies: number }[] = name === "summer" ? SUMMER : WINTER;
  return inUse ? view.undrawn : all.reduce((sum, { copies }) => sum + copies, 0);
}

/** One die for directions and one for tiles. They keep showing what was last rolled. */
function Dice({ shown, places }: { shown: Calamity | undefined; places: Layout["dice"] }) {
  const last = useRef({ direction: 0, tile: 0 });
  if (typeof shown?.direction === "number") last.current.direction = shown.direction;
  if (shown?.tile) last.current.tile = COLORS.indexOf(shown.tile);
  return (
    <>
      <Die id="direction die" value={last.current.direction + 1} roll={typeof shown?.direction === "number" ? shown.key : undefined} position={places.direction} size={0.55} />
      <Die id="tile die" value={last.current.tile + 1} faces={TILE_DIE} roll={shown?.tile ? shown.key : undefined} position={places.tile} size={0.55} />
    </>
  );
}

/** The player, in dungarees and a straw hat, with a pitchfork. Faces whoever is playing. */
const Farmer = () => (
  <group rotation={[0, Math.PI - 0.25, 0]}>
    <Person clothes={SKIN} skin={SKIN} hair="#6b4226" hat={{ shape: "sun", color: "#e6bf62", band: "#a8442f", tipped: 0.55 }} dungarees="#3f6596" />
    <mesh position={[-0.37, 0.45, -0.04]} castShadow>
      <cylinderGeometry args={[0.018, 0.018, 0.9, 8]} />
      <meshStandardMaterial color="#8a5a34" roughness={0.8} />
    </mesh>
    <mesh position={[-0.37, 0.9, -0.04]} castShadow>
      <boxGeometry args={[0.17, 0.025, 0.025]} />
      <meshStandardMaterial color={IRON} roughness={0.4} metalness={0.5} />
    </mesh>
    {[-0.073, 0, 0.073].map((x) => (
      <mesh key={x} position={[x - 0.37, 0.99, -0.04]} castShadow>
        <cylinderGeometry args={[0.006, 0.014, 0.2, 6]} />
        <meshStandardMaterial color={IRON} roughness={0.4} metalness={0.5} />
      </mesh>
    ))}
  </group>
);

const LOCUST_SPOT = [-0.05, 0.05] as const;
/** Out of the way of the farmer, who walked over it. */
const BEATEN_SPOT = [0.42, 0.36] as const;
const Locust = ({ color = "#ff2438" }: { color?: string }) => <Cutout icon={faLocust} size={0.66} thickness={0.14} color={color} />;

/** A locust that tumbles onto its back when somebody walks over it, and gets up again if they take it back. */
function Beaten({ now }: { now: boolean }) {
  const group = useRef<Group>(null);
  const turned = useRef(0);
  useFrame((_, delta) => {
    turned.current = MathUtils.damp(turned.current, now ? 1 : 0, 7, Math.min(delta, 0.05));
    group.current!.rotation.z = turned.current * Math.PI * 3;
    group.current!.scale.setScalar(1 - turned.current * 0.25);
  });
  return (
    <group position={[0, 0.07, 0]}>
      <group ref={group}>
        <group position={[0, -0.07, 0]}>
          <Locust {...(now && { color: "#7a4a45" })} />
        </group>
      </group>
    </group>
  );
}

/** Shows where a locust is about to fly, with its ghost on the tile where it lands. */
function Path({ flight: { locust, cells, dies }, tiles, direction }: { flight: Flight; tiles: View["tiles"]; direction: number }) {
  const from = tiles.findIndex((tile) => tile.locust === locust);
  const [dx, , dz] = hexPlace(HEX_DIRECTIONS[direction]!, RADIUS);
  const along = (cell: number, steps: number) => beside(placeOf(cell, TILE_HEIGHT + 0.03), dx * steps, dz * steps);
  const stops = [from, ...cells];
  const end = stops.at(-1)!;
  // Another locust may still be lying there.
  const crowded = !!tiles[end]!.locust;
  const [right, near] = crowded ? CROWDED_SPOT : LOCUST_SPOT;
  return (
    <>
      {stops.map((cell, i) => {
        const to = stops[i + 1];
        if (to === undefined) return dies && <Trail key={i} from={along(cell, 0.24)} to={along(cell, 0.76)} color={DANGER_LIGHT} />;
        const close = neighbours(cell).includes(to) && Math.hypot(along(cell, 1)[0] - along(to, 0)[0], along(cell, 1)[2] - along(to, 0)[2]) < 0.1;
        if (close) return <Trail key={i} from={along(cell, 0.24)} to={along(cell, 0.78)} color={DANGER_LIGHT} />;
        // Off one side of the island, and in on the other.
        return (
          <group key={i}>
            <Trail from={along(cell, 0.24)} to={along(cell, 0.66)} color={DANGER_LIGHT} />
            <Trail from={along(to, -0.66)} to={along(to, -0.24)} color={DANGER_LIGHT} />
          </group>
        );
      })}
      {!dies && cells.length > 0 && (
        <Ghost position={beside(placeOf(end), right, near)} color="#ff5a3c" strength={0.34} glow={0}>
          <group scale={crowded ? 0.6 : 1}>
            <Locust />
          </group>
        </Ghost>
      )}
    </>
  );
}
/** In front of a locust that is there already. */
const CROWDED_SPOT = [-0.05, 0.58] as const;

/** A plant in a pale pot, which nothing that grows on the tiles has. In autumn it carries the gold that it will give. */
function Sprout({ gold }: { gold: number }) {
  return (
    <group>
      <mesh position={[0, 0.05, 0]} castShadow>
        <cylinderGeometry args={[0.2, 0.15, 0.1, 18]} />
        <meshStandardMaterial color="#f3e3c0" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.1, 0]}>
        <cylinderGeometry args={[0.155, 0.155, 0.012, 18]} />
        <meshStandardMaterial color="#5b3a1f" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.27, 0]} castShadow>
        <cylinderGeometry args={[0.03, 0.04, 0.38, 8]} />
        <meshStandardMaterial color="#4f9a35" emissive="#2f6b18" emissiveIntensity={0.5} />
      </mesh>
      {[1, -1].map((side) => (
        <mesh key={side} position={[side * 0.13, 0.38, 0]} rotation={[0, 0, side * 0.5]} scale={[0.17, 0.045, 0.09]} castShadow>
          <sphereGeometry args={[1, 14, 10]} />
          <meshStandardMaterial color="#c4f07a" emissive="#7fc030" emissiveIntensity={0.45} roughness={0.5} />
        </mesh>
      ))}
      {Array.from({ length: gold }, (_, i) => (
        <group key={i} position={[(i - (gold - 1) / 2) * 0.23, 0.52, 0]}>
          <Grow from={0} to={1}>
            <mesh castShadow>
              <sphereGeometry args={[0.1, 14, 10]} />
              <meshStandardMaterial color={GOLD} emissive={GOLD} emissiveIntensity={0.5} roughness={0.4} />
            </mesh>
          </Grow>
        </group>
      ))}
    </group>
  );
}

const COIN = { radius: 0.155, height: 0.05 };
/** The player's health and gold, and the coins still in the bank. */
function Purse({ view, layout, spending }: { view: View; layout: Layout; spending: boolean }) {
  const { purse, bank } = layout;
  return (
    <>
      {Array.from({ length: HEALTH }, (_, i) => (
        // A new piece when it is lost, since solid shapes cannot be resized.
        <Piece key={`${i} ${i < view.health}`} id={`heart ${i}`} position={layout.heart(i)}>
          <Cutout icon={faHeart} size={0.5} thickness={i < view.health ? 0.16 : 0.06} color={i < view.health ? "#d6352c" : "#4a3a33"} />
        </Piece>
      ))}
      {[purse, bank].map(({ mat }, i) => (
        <Slab key={i} {...mat} thickness={0.015} radius={0.1} color={i === 0 ? "#3f2918" : "#33291f"} shadow={false} />
      ))}
      <Label text={`Your gold: ${view.gold}`} note="Harvest plants in autumn to get gold, and spend it on idols at the end of the year." width={1.8} height={0.25} position={purse.label} color={INK} tag={PLAQUE} />
      <Label text="Bank" note={`Gold you can still earn. You can hold up to ${MOST_GOLD}.`} width={1.8} height={0.25} position={bank.label} color={INK} tag={PLAQUE} />
      {Array.from({ length: MOST_GOLD }, (_, i) => {
        const mine = i < view.gold;
        return (
          <Piece key={i} id={`coin ${i}`} kind={mine && spending ? "coin" : "toy"} position={(mine ? purse : bank).at(i)} solid={COIN} sound="coin">
            <Disc radius={COIN.radius} height={COIN.height} color={i % 2 === 0 ? GOLD : "#d9b048"} />
          </Piece>
        );
      })}
    </>
  );
}
