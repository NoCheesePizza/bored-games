import { HEX_DIRECTIONS } from "@bored/engine";
import {
  Block, CARD_HEIGHT, CARD_WIDTH, CardThing, Cutout, Die, Disc, DropZone, FACE_DOWN, faceImage, Hand, HexGlow, hexPlace, HexTile, Label,
  Pawn, Piece, Pile, Table, Thing, usePicked, useWide, type Vec3,
} from "@bored/table";
import { Button, Dialog, Picture, PictureGrid, Tray, useSoundWhen, type BoardProps } from "@bored/ui";
import {
  faArrowRight, faArrowRotateLeft, faCaretUp, faCheck, faCrown, faFlagCheckered, faHeart, faLocust, faMagnifyingGlass, faPersonWalking,
  faShoePrints, faStore, faTriangleExclamation, faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { useEffect, useState } from "react";
import { calamityOf, cardOf, COLORS, type Color, type Step } from "./cards.js";
import { CORNERS, makeLayout, RADIUS, TILE_HEIGHT } from "./layout.js";
import { calamityBack, calamityFace, CARD_BACK, cardFace, ICONS, nameOf, POWER_ICON, TILE_DIE, tileFace, WOOD } from "./look.js";
import {
  besideLocusts, CELLS, eatenBy, flightDistance, flights, harmful, HEALTH, IDOL_COST, left, MIDDLE, neighbours, nextSteps, walks, worth, YEARS,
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
  lookAt: (ids: readonly string[]) => void;
}

const GROUND = { spring: "#47603f", summer: "#8b6a35", autumn: "#7c4a2a", winter: "#5d7488" };
const NAMES = { spring: "Spring", summer: "Summer", autumn: "Autumn", winter: "Winter" };
const NEXT = { spring: "summer", summer: "autumn", autumn: "winter", winter: "spring" } as const;
/** Long enough to read what happened. */
const NEWS_MS = 4500;
const GOLD = "#e8c25a";
const RAW_WOOD = "#c2ab87";
const DANGER = "#c4281f";
const PLAYER = "#c0392b";

export default function Board(props: Props) {
  const { view, canAct, act } = props;
  const { phase } = view;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [look, setLook] = useState<readonly string[] | null>(null);
  const [choosing, setChoosing] = useState(true);
  useEffect(() => {
    setDraft(null);
    setChoosing(true);
  }, [view.hand.length, view.season, phase.name, view.year]);

  const happened = `${view.year} ${view.season} ${view.used.join()} ${view.calamities.length} ${view.news.join(" ")}`;
  const [read, setRead] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setRead(happened), NEWS_MS);
    return () => clearTimeout(timer);
  }, [happened]);

  useSoundWhen("crash", -view.health);
  useSoundWhen("chime", view.gold);

  const local: Local = { draft, setDraft, lookAt: (ids) => ids.length > 0 && setLook(ids) };
  const pictures = (ids: readonly string[]) =>
    ids.map((id) => ({ id, src: pictureOf(view, id), name: nameOf(id), text: stepsText(cardOf(id).steps) }));
  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <Table home={(wide) => makeLayout(wide).home} tilt={0.45} color={GROUND[view.season]} tray={<Controls {...props} {...local} onChoose={() => setChoosing(true)} />}>
        <Everything {...props} {...local} />
      </Table>
      {view.news.length > 0 && read !== happened && !draft && (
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
          <PictureGrid pictures={pictures(view.used.filter((id) => id !== "rejuvenate"))} onPick={(card) => void act({ type: "recover", card })} />
        </Dialog>
      )}
      {look && (
        <Dialog title={look.length === 1 ? nameOf(look[0]!) : "Used cards, newest first"} onClose={() => setLook(null)}>
          {look.length === 1 ? <Closeup view={view} id={look[0]!} /> : <PictureGrid pictures={pictures(look)} />}
        </Dialog>
      )}
    </div>
  );
}

const pictureOf = (view: View, id: string) => faceImage(cardFace(id, view.idols[cardOf(id).color]), CARD_WIDTH / CARD_HEIGHT);

const WORDS: Record<Step, string> = { leaf: "leaf", sun: "sun", water: "water", wild: "any colour" };
const listed = (steps: readonly Step[]) => {
  const counts = new Map<Step, number>();
  for (const step of steps) counts.set(step, (counts.get(step) ?? 0) + 1);
  return [...counts].map(([step, count]) => (count > 1 ? `${count} ${WORDS[step]}` : WORDS[step])).join(", ");
};
const stepsText = (steps: readonly Step[]) => `Walk on ${listed(steps)}.`;

/** What a card does for this player right now. */
function describe(view: View, id: string): string {
  const { color, power } = cardOf(id);
  const end = view.idols[color].lesser ? "End on any of them." : `End on ${color}.`;
  const what = power && (view.idols[color].greater ? `Power: ${power.text}` : `Power, locked until you own the greater ${color} idol: ${power.text}`);
  return [stepsText(cardOf(id).steps), end, what].filter(Boolean).join(" ");
}

function Closeup({ view, id }: { view: View; id: string }) {
  return (
    <>
      <Picture src={pictureOf(view, id)} name={nameOf(id)} />
      <p>{describe(view, id)}</p>
    </>
  );
}

/** The calamity about to happen, if it is not going to be ignored. */
const threat = (view: View) => (view.cover > 0 ? null : (view.calamities.at(-1) ?? null));
const danger = (view: View): number[] => {
  const next = threat(view);
  return next?.id ? harmful(view.tiles, next.id, next.tile) : [];
};
/** What a calamity will do, with what was rolled for it. */
function foretell(view: View, { id, direction, tile }: View["calamities"][number]): string {
  if (direction !== null) {
    const distance = view.lasting.includes("wings") ? "two tiles" : "one tile";
    return `All locusts move ${distance} ${HEX_DIRECTIONS[direction]!.name}, and come back in on the other side.`;
  }
  if (tile) return id === "blizzard" ? `Every ${tile} tile is harmful.` : `Every tile except ${tile} is harmful.`;
  return calamityOf(id!).text;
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
  const gold = path.reduce((sum, cell) => sum + (view.tiles[cell]!.plant ? worth(view.tiles, cell) : 0), 0);
  return card === "reap" && isUnlocked(view, card) ? gold * 2 : gold;
}

function Controls({ view, canAct, act, result, draft, setDraft, lookAt, onChoose }: Props & Local & { onChoose: () => void }) {
  const { item, putBack } = usePicked();
  const { phase, season } = view;
  if (!canAct) return <Tray title={result ? (result.winners.length > 0 ? "Jubilee!" : "Game over") : "Jubilee"} text={result?.reason ?? "Watching"} />;

  if (phase.name === "market") {
    const wanted = COLORS.flatMap((color) => {
      const idol = nextIdol(view, color);
      return idol ? [{ color, idol } as const] : [];
    });
    return (
      <Tray
        title={`The end of year ${view.year}`}
        text={view.gold >= IDOL_COST ? `You have ${view.gold} gold. Idols cost ${IDOL_COST}: drag a coin to one, or choose here.` : `You have ${view.gold} gold, and idols cost ${IDOL_COST}.`}
      >
        {view.gold >= IDOL_COST &&
          wanted.map(({ color, idol }) => (
            <Button key={color} small icon={ICONS[color]} onClick={() => void act({ type: "buy", color, idol })}>
              {`${idol === "lesser" ? "Lesser" : "Greater"} ${color}`}
            </Button>
          ))}
        <Button kind="primary" icon={view.year === YEARS ? faFlagCheckered : faArrowRight} onClick={() => void act({ type: "nextYear" })}>
          {view.year === YEARS ? "Finish" : `Start year ${view.year + 1}`}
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
        : `Still to walk on: ${listed(rest)}${ending}. Tap a tile, or drag your pawn.`;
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

  if (item?.kind === "card") {
    const id = item.data as string;
    const { power } = cardOf(id);
    const usable = canUse(view, id);
    const problem = !usable ? "Too slippery for wildcards. " : walks(view, id).length === 0 ? "No way to walk this from here. " : "";
    const instead = usable && power?.instead && isUnlocked(view, id) && (id !== "rainbows" || view.calamities.length > 0);
    return (
      <Tray title={nameOf(id)} text={problem + describe(view, id)}>
        {instead && (
          <Button
            kind="primary"
            icon={POWER_ICON}
            onClick={() => {
              putBack();
              if (id === "laminar") setDraft({ card: id, path: [], jump: true });
              else void act({ type: "power", card: id });
            }}
          >
            Use power
          </Button>
        )}
        <Button icon={faMagnifyingGlass} iconOnly onClick={() => lookAt([id])}>
          Look closer
        </Button>
        <Button icon={faXmark} iconOnly onClick={putBack}>
          Put back
        </Button>
      </Tray>
    );
  }

  const next = view.calamities.at(-1);
  if (next?.id) {
    const { name } = calamityOf(next.id);
    const text = [foretell(view, next), warning(forecast(view, null).eaten.length)].filter(Boolean).join(" ");
    const hurts = danger(view).includes(view.at);
    return (
      <Tray
        title={view.cover > 0 ? `${name} (ignored)` : name}
        text={view.cover > 0 ? "Sunshine and Rainbows keeps it away." : hurts ? `${text} You are on a harmful tile!` : text}
      >
        <Button kind={hurts ? "danger" : "primary"} icon={faPersonWalking} onClick={() => void act({ type: "stay" })}>
          Stay here
        </Button>
      </Tray>
    );
  }
  const plants = view.tiles.filter((tile) => tile.plant).length;
  return (
    <Tray
      title={NAMES[season]}
      text={
        season === "spring"
          ? "Tap a card, then walk. You plant a seed if you end on a leaf tile."
          : plants > 0
            ? "Walk through plants to harvest them."
            : "Nothing left to harvest."
      }
    >
      <Button kind={season === "autumn" && plants === 0 ? "primary" : "normal"} icon={faArrowRight} onClick={() => void act({ type: "nextSeason" })}>
        {`Go to ${NEXT[season]}`}
      </Button>
    </Tray>
  );
}

const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1);
const placeOf = (cell: number, y = TILE_HEIGHT): Vec3 => hexPlace(CELLS[cell]!, RADIUS, y);
const beside = ([x, y, z]: Vec3, dx: number, dz: number): Vec3 => [x + dx, y, z + dz];

function Everything({ view, me, canAct, act, draft, setDraft, lookAt }: Props & Local) {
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
  const direction = next?.id === "advance" ? next.direction : null;
  const shown = view.calamities.at(-1);
  const { moves, eaten } = forecast(view, draft);

  const owned = (id: string) => view.idols[cardOf(id).color];
  const newest = view.used.at(-1);
  const usedHeight = view.used.length * 0.024 * layout.used.scale;

  return (
    <>
      {CELLS.map((_, cell) => (
        <Block key={cell} size={[RADIUS * 1.5, RADIUS * Math.sqrt(3)]} height={TILE_HEIGHT} position={placeOf(cell, 0)} />
      ))}
      {tiles.map((tile, cell) => (
        <Thing key={tile.id} id={tile.id} kind="tile" data={cell} position={placeOf(cell, 0)} grab={swapping} sound="place">
          <HexTile radius={RADIUS * 0.975} thickness={TILE_HEIGHT} color={WOOD[tile.kind]} face={tileFace(tile.id, tile.kind, frozen.includes(cell))} />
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
            if (held.kind !== "card" || !view.hand.includes(held.data) || !canUse(view, held.data)) return false;
            return reachable(starting(held.data)).includes(cell);
          }}
          onDrop={(held) => {
            if (held.kind === "tile") return act({ type: "swap", cells: [held.data, cell] });
            step(draft ?? starting(held.data), cell);
          }}
        />
      ))}
      {!item && steps.map((cell) => <HexGlow key={cell} radius={RADIUS * 0.94} position={placeOf(cell)} onTap={() => step(draft!, cell)} />)}
      {draft?.path.map((cell, i) => (
        <group key={cell}>
          <HexGlow radius={RADIUS * 0.94} position={placeOf(cell)} color="#ffffff" />
          {cell !== at && <Cutout icon={faShoePrints} size={0.42} thickness={0.03} color="#fff8e4" position={beside(placeOf(cell, TILE_HEIGHT + 0.03), 0.42, 0.42)} turn={i} />}
        </group>
      ))}

      {tiles.map((tile, cell) =>
        tile.plant ? (
          <Piece key={`plant ${tile.id}`} id={`plant ${tile.id}`} position={beside(placeOf(cell), 0.38, -0.36)}>
            <Sprout rich={worth(tiles, cell) > 1} />
          </Piece>
        ) : null,
      )}
      {tiles.flatMap((tile, cell) => {
        if (!tile.locust) return [];
        const place = placeOf(cell);
        const turn = direction === null ? 0 : (-direction * Math.PI) / 3;
        return [
          <Thing key={tile.locust} id={tile.locust} position={beside(place, -0.05, 0.05)} toy sound="place">
            <Disc radius={0.36} height={0.05} color="#f3dcc4" />
            <Cutout icon={faLocust} size={0.62} thickness={0.12} color="#8c1f18" position={[0, 0.05, 0]} />
          </Thing>,
          direction !== null && moves.some((flight) => flight.locust === tile.locust) && (
            <Cutout key={`${tile.locust} arrow`} icon={faCaretUp} size={0.4} thickness={0.04} color="#c4281f" turn={turn} position={towards(place, direction)} />
          ),
        ];
      })}
      {moves.flatMap(({ locust, cells }) =>
        cells.map((cell, i) => (
          <Landing key={`${locust} ${i}`} position={beside(placeOf(cell), 0, 0.62)} last={i === cells.length - 1} />
        )),
      )}
      {eaten.map((cell) => (
        <Cutout key={cell} icon={faTriangleExclamation} size={0.4} thickness={0.07} color={DANGER} position={beside(placeOf(cell), 0.42, 0.06)} />
      ))}
      <Piece id="pawn" kind="pawn" position={beside(placeOf(at), -0.3, 0.2)} grab {...(draft && steps.length > 0 && { highlight: true })}>
        <group scale={0.92}>
          <Pawn color={PLAYER} ring="#f2d9a0" />
        </group>
      </Piece>

      {COLORS.map((color) => {
        const [x, z] = CORNERS[color];
        const wanted = nextIdol(view, color);
        const affordable = shopping && view.gold >= IDOL_COST && !!wanted;
        const buy = () => act({ type: "buy", color, idol: wanted! });
        return (
          <group key={color}>
            {(["lesser", "greater"] as const).map((idol, i) => (
              <Piece
                key={idol}
                id={`idol ${color} ${idol}`}
                position={[x + (i - 0.5) * 0.9, 0, z]}
                {...(affordable && idol === wanted && { highlight: true, onTap: () => void buy() })}
              >
                <Idol color={color} great={idol === "greater"} owned={view.idols[color][idol]} />
              </Piece>
            ))}
            <Label text={wanted ? `${capital(wanted)} ${color}: ${IDOL_COST} gold` : `${capital(color)} complete`} width={2} height={0.27} position={[x, 0.02, z + 0.62]} color="#fff6dc" />
            <DropZone
              id={`buy ${color}`}
              position={[x, 0, z]}
              size={[2.2, 1.9]}
              glow={{ position: [x, 0, z], size: [2, 1] }}
              accepts={(held) => held.kind === "coin" && (affordable || (shopping && !wanted ? "You have both idols" : false))}
              onDrop={buy}
            />
          </group>
        );
      })}
      <Purse view={view} spending={shopping} />

      <Pile
        count={view.used.length}
        position={layout.used.at}
        scale={layout.used.scale}
        back={CARD_BACK}
        top={newest ? { id: newest, face: cardFace(newest, owned(newest)) } : null}
        kind="look"
        grab
        onTap={() => lookAt(view.used.toReversed())}
      />
      {draft && (
        <CardThing
          id={draft.card}
          kind="look"
          grab
          onTap={() => lookAt([draft.card])}
          face={cardFace(draft.card, owned(draft.card))}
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
              toy
              {...(calamity.id && { face: calamityFace(calamity.id, stormy, calamity.direction, calamity.tile) })}
              back={calamityBack(stormy)}
              position={calamity.id ? position : [position[0], position[1] + 0.03, position[2]]}
              {...(!calamity.id && { rotation: FACE_DOWN })}
              scale={scale}
            />
          );
        })}
      {stormy &&
        view.lasting.map((id, i) => {
          const { at: position, scale } = layout.lasting(i);
          return <CardThing key={id} id={`lasting ${id}`} toy face={calamityFace(id, stormy, null, null)} back={calamityBack(stormy)} position={position} scale={scale} />;
        })}
      {shown?.id && calamityOf(shown.id).roll && (
        <Die
          key={calamityOf(shown.id).roll}
          id="die"
          roll={shown.key}
          position={layout.die}
          size={0.6}
          {...(shown.tile ? { value: COLORS.indexOf(shown.tile) + 1, faces: TILE_DIE } : { value: (shown.direction ?? 0) + 1 })}
        />
      )}
      {view.calamities.length === 0 && (
        <Label text={phase.name === "market" ? `End of year ${view.year}` : `${NAMES[season]}, year ${view.year}`} width={4.2} height={0.85} color="#fff6dc" position={beside(layout.season, 0, 0)} />
      )}

      {me && (
        <Hand
          back={CARD_BACK}
          cards={view.hand.filter((id) => id !== draft?.card).map((id) => ({ id, data: id, face: cardFace(id, owned(id)) }))}
        />
      )}
    </>
  );
}

/** The edge of a tile in one of the six directions. */
function towards([x, y, z]: Vec3, direction: number): Vec3 {
  const [dx, , dz] = hexPlace(HEX_DIRECTIONS[direction]!, RADIUS * 0.4);
  return [x + dx, y + 0.02, z + dz];
}

/** Marks a tile that a locust is about to touch. The one where it stops has a locust on it. */
function Landing({ position, last }: { position: Vec3; last: boolean }) {
  return (
    <group position={position}>
      <Disc radius={last ? 0.2 : 0.09} height={0.03} color={DANGER} />
      {last && <Cutout icon={faLocust} size={0.29} thickness={0.03} color="#fff3e0" position={[0, 0.03, 0]} />}
    </group>
  );
}

/** A plant. Those worth more have a flower. */
function Sprout({ rich }: { rich: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.05, 0]} castShadow>
        <cylinderGeometry args={[0.13, 0.2, 0.1, 14]} />
        <meshStandardMaterial color="#5b3a1f" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.27, 0]} castShadow>
        <cylinderGeometry args={[0.03, 0.04, 0.38, 8]} />
        <meshStandardMaterial color="#3f7a2f" />
      </mesh>
      {[1, -1].map((side) => (
        <mesh key={side} position={[side * 0.13, 0.38, 0]} rotation={[0, 0, side * 0.5]} scale={[0.17, 0.045, 0.09]} castShadow>
          <sphereGeometry args={[1, 14, 10]} />
          <meshStandardMaterial color="#a6d96a" roughness={0.6} />
        </mesh>
      ))}
      {rich && (
        <mesh position={[0, 0.52, 0]} castShadow>
          <sphereGeometry args={[0.1, 14, 10]} />
          <meshStandardMaterial color={GOLD} roughness={0.4} />
        </mesh>
      )}
    </group>
  );
}

/** A carved post with its symbol on top. It is bare wood until it is bought. */
function Idol({ color, great, owned }: { color: Color; great: boolean; owned: boolean }) {
  const paint = owned ? WOOD[color] : RAW_WOOD;
  const trim = owned ? (great ? GOLD : "#f2e2bd") : "#d9c9ab";
  const height = great ? 0.75 : 0.35;
  const width = great ? 0.36 : 0.3;
  return (
    <group>
      <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[width + 0.04, width + 0.08, 0.12, 6]} />
        <meshStandardMaterial color={trim} roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.12 + height / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[width, width * 0.72, height, 6]} />
        <meshStandardMaterial color={paint} roughness={0.7} />
      </mesh>
      <Cutout icon={ICONS[color]} size={width * 1.15} thickness={0.08} color={owned ? trim : "#5d4d38"} position={[0, 0.12 + height, 0]} />
      {great && (
        <group position={[0, 0.12 + height * 0.55, width * 0.86]} rotation={[Math.PI / 2, 0, 0]}>
          <Cutout icon={faCrown} size={0.3} thickness={0.06} color={owned ? trim : "#5d4d38"} />
        </group>
      )}
    </group>
  );
}

const STACK = 5;
const COIN = 0.07;
/** The player's health and gold. */
function Purse({ view, spending }: { view: View; spending: boolean }) {
  const [x, z] = CORNERS.purse;
  const coins = Math.min(view.gold, STACK * 3);
  const stackAt = (stack: number, y = 0): Vec3 => [x + (stack - 1) * 0.55, y, z + 0.25];
  return (
    <>
      {Array.from({ length: HEALTH }, (_, i) => (
        // A new piece when it is lost, since solid shapes cannot be resized.
        <Piece key={`${i} ${i < view.health}`} id={`heart ${i}`} position={[x + (i - 1) * 0.55, 0, z - 0.35]}>
          <Cutout icon={faHeart} size={0.46} thickness={i < view.health ? 0.16 : 0.06} color={i < view.health ? "#d6352c" : "#4a3a33"} />
        </Piece>
      ))}
      {/* Not loose pieces, or the stacks would keep toppling. */}
      {Array.from({ length: coins }, (_, i) => {
        const top = i === coins - 1 || i % STACK === STACK - 1;
        return (
          <Thing key={i} id={`coin ${i}`} kind="coin" position={stackAt(Math.floor(i / STACK), (i % STACK) * COIN)} grab={top && spending} toy={top && !spending} sound="place">
            <Disc radius={0.23} height={COIN} color={i % 2 === 0 ? GOLD : "#d9b048"} />
          </Thing>
        );
      })}
      {Array.from({ length: Math.ceil(coins / STACK) }, (_, stack) => (
        <Block key={stack} size={[0.42, 0.42]} height={Math.min(STACK, coins - stack * STACK) * COIN} position={stackAt(stack)} />
      ))}
      <Label text={`${view.gold} gold`} width={2} height={0.27} position={[x, 0.02, z + 0.68]} color="#fff6dc" />
    </>
  );
}
