import {
  CARD_HEIGHT, CARD_THICKNESS, CARD_WIDTH, CardThing, DropZone, FACE_DOWN, Hand, Highlight, Label, Nameplate, OtherHand, Piece, Pile, Slab, Table, Thing, useWide,
  type CardFinish, type CloseUpProps, type LitArea, type TableLight, type Vec3,
} from "@bored/table";
import { Button, mention, Tray, UndoButton, useColor, useSoundWhen, type BoardProps, type PlayerInfo } from "@bored/ui";
import { faCheck, faPlay, faRightLeft, faRotateLeft, faStar } from "@fortawesome/free-solid-svg-icons";
import { useEffect, useMemo, useState } from "react";
import { makeLayout, type Layout, type Realm, ROW_SCALE, ROW_STEP } from "./layout.js";
import { animalBack, animalFace, ELEMENTS, LAND, landBack, landDetail, landFace, nameOf, numberSlot, paperOf, slotFace, smallAnimalFace, startFace, type Paper } from "./look.js";
import { FIGURE, Figure, Lantern, LanternString, Lights, } from "./models.js";
import { Forest, Landscape, makeTerrain, River, Rock, VALLEY } from "./terrain.js";
import { ANIMALS, KINDS, neighboursOf, numberOf, rewardOf, ROUNDS, type Action, type Animal, type Config, type Land, type View } from "./rules.js";

type Props = BoardProps<View, Action, Config>;
type Papers = Record<string, Paper>;
type Looked = { land: Land } | { animal: Animal; owner: string };

const NIGHT: Partial<TableLight> = {
  above: "#9db6e6", below: "#16302c", ambient: 0.6, sun: { color: "#a9c0ff", intensity: 0.5, from: [-6, 13, 6] }, background: "#04080b", cards: 0.55, print: 0.16, corners: 0.5,
};

/** Everybody around the table, starting with whoever sits in front: this player, or the first one for people watching. */
const around = (order: readonly string[], front: string | null) => {
  const at = Math.max(0, order.indexOf(front ?? ""));
  return [...order.slice(at), ...order.slice(0, at)];
};
const cardId = (owner: string, animal: Animal) => `${owner}-${animal}`;

/** What a land would bring this player now. */
function worth(view: View, me: string, land: Land): number {
  const { lands, pick } = view.seats[me]!;
  return rewardOf(land, lands, neighboursOf(view.order, me).map((id) => view.seats[id]!.lands), pick!) * (pick === "pig" ? 2 : 1);
}

export default function Board(props: Props) {
  const { view, me, canAct, act, players, looks } = props;
  const [looking, setLooking] = useState<Looked | null>(null);
  /** The monkey needs one land of each row. */
  const [chosen, setChosen] = useState<string[]>([]);
  const trading = canAct && view.phase.name === "power" && view.phase.animal === "monkey";
  useEffect(() => void (trading || setChosen([])), [trading]);
  useSoundWhen("chime", canAct && view.phase.name !== "pick");
  const papers = usePapers(players);
  const watching = me === null;
  const layoutOf = (wide: boolean) => makeLayout(wide, players.length, watching);

  const choose = (land: Land) => {
    const row = [view.near, view.far].find((lands) => lands.some(({ id }) => id === land.id));
    if (!trading || !row) return setLooking({ land });
    const next = chosen.includes(land.id) ? chosen.filter((id) => id !== land.id) : [...chosen.filter((id) => !row.some((other) => other.id === id)), land.id];
    setChosen(next);
    const [near, far] = [view.near, view.far].map((lands) => lands.find(({ id }) => next.includes(id)));
    if (near && far) void act({ type: "trade", near: near.id, far: far.id });
  };
  return (
    <Table
      home={(wide) => layoutOf(wide).home}
      tilt={(wide) => (wide ? 0.42 : 0.3)}
      light={NIGHT}
      finish={looks.cards as CardFinish}
      field={(wide) => layoutOf(wide).field}
      color="#0d2a48"
      level={VALLEY}
      tray={<Instructions {...props} chosen={chosen} />}
      closeUp={looking && closeUpOf(props, papers, looking, () => setLooking(null))}
      {...(watching && {
        seatOf: (zone: string, player: string, wide: boolean) => {
          const realm = layoutOf(wide).realms[around(view.order, null).indexOf(player)];
          return !realm ? null : zone === "play" ? realm.play : zone === "lands" ? realm.lands.position : null;
        },
      })}
    >
      <Everything {...props} papers={papers} choose={choose} chosen={chosen} look={setLooking} />
    </Table>
  );
}

/** Any card up close, with a button for whatever can be done with it now. */
function closeUpOf({ view, me, canAct, act }: Props, papers: Papers, looked: Looked, onClose: () => void): CloseUpProps {
  const use = (action: Action) => () => {
    onClose();
    void act(action);
  };
  const { phase } = view;
  const power = canAct && phase.name === "power" ? phase.animal : null;
  if ("animal" in looked) {
    const { animal, owner } = looked;
    const seat = owner === me ? view.seats[me] : null;
    return {
      id: cardId(owner, animal),
      face: animalFace(animal, papers[owner]!),
      back: animalBack(papers[owner]!),
      label: nameOf(animal),
      onClose,
      children: (
        <>
          {canAct && phase.name === "pick" && seat?.hand?.includes(animal) && <Button kind="primary" icon={faPlay} onClick={use({ type: "pick", animal })}>Play</Button>}
          {power === "goat" && seat?.used.includes(animal) && <Button kind="primary" icon={faRotateLeft} onClick={use({ type: "recall", animal })}>Take it back</Button>}
        </>
      ),
    };
  }
  const { land } = looked;
  const inRow = [...view.near, ...view.far].some(({ id }) => id === land.id);
  const points = canAct && phase.name === "take" && view.near.some(({ id }) => id === land.id) ? worth(view, me!, land) : null;
  return {
    id: land.id,
    face: landDetail(land),
    label: LAND[land.kind].name,
    onClose,
    children: (
      <>
        {points !== null && <Button kind="primary" icon={faCheck} onClick={use({ type: "take", land: land.id })}>{`Take it for ${points} point${points === 1 ? "" : "s"}`}</Button>}
        {((power === "horse" && inRow) || (power === "dog" && view.seats[me!]!.lands.some(({ id }) => id === land.id))) && (
          <Button kind="primary" icon={faRightLeft} onClick={use({ type: "swap", land: land.id })}>{`Swap with the ${power === "horse" ? "top" : "bottom"} of the deck`}</Button>
        )}
      </>
    ),
  };
}

/** What to do now. The bar says what the others do. */
function Instructions({ view, me, canAct, act, result, player, chosen }: Props & { chosen: string[] }) {
  const { phase } = view;
  if (result) return <Tray title="The race is over" text={`${result.reason}.`} />;
  if (!canAct || !me) return <Tray />;
  if (phase.name === "pick") return <Tray title="Choose an animal" text={view.round === 1 ? "Low numbers go first. Drag one to your side, or tap it." : ""} />;
  if (phase.name === "take") {
    return (
      <Tray title="Take a land from this round's row" text="Tap one to see what it brings.">
        {view.canUndo && <UndoButton onClick={() => void act({ type: "undo" })} />}
      </Tray>
    );
  }
  if (phase.name !== "power") return <Tray />;
  switch (phase.animal) {
    case "ox":
      return (
        <Tray title="Ox: who gains 2 points?">
          {view.order.filter((id) => id !== me).map((id) => (
            <Button key={id} onClick={() => void act({ type: "help", to: id })}>{mention(player(id))}</Button>
          ))}
        </Tray>
      );
    case "horse":
      return <Tray title="Horse: tap a land in either row" text="It is swapped with the top of the deck, which also changes the lanterns." />;
    case "goat":
      return <Tray title="Goat: tap one of your used animals" text="It comes back to your hand." />;
    case "monkey":
      return <Tray title={chosen.length > 0 ? "Now tap one in the other row" : "Monkey: tap a land in each row"} text="They trade places." />;
    case "dog":
      return <Tray title="Dog: tap one of your lands" text="It is swapped with the bottom of the deck, and you score the new one." />;
  }
}

function Everything(props: Props & { papers: Papers; choose: (land: Land) => void; chosen: string[]; look: (looked: Looked) => void }) {
  const { view, me, canAct, act, player, papers, choose, chosen, look } = props;
  const wide = useWide();
  // All of this only changes with the screen and the number of players, and the landscape takes a moment to make.
  const place = [wide, view.order.length, me === null].join();
  const layout = useMemo(() => makeLayout(wide, view.order.length, me === null), [place]);
  const terrain = useMemo(() => makeTerrain(layout), [layout]);
  const seats = around(view.order, me);
  const { phase } = view;
  const power = canAct && phase.name === "power" ? phase.animal : null;
  const taking = canAct && phase.name === "take";
  const front = layout.realms[0]!;
  const back = landBack(view.lanterns.map((id) => ({ color: papers[id]!.light, icon: papers[id]!.icon })));

  const lit = (): LitArea[] => {
    const around = (position: Vec3, scale = 1): LitArea => ({ position: [position[0], position[1] + CARD_THICKNESS, position[2]], size: [CARD_WIDTH * scale + 0.06, CARD_HEIGHT * scale + 0.06] });
    const near = view.near.map((_, i) => around(layout.near(i)));
    const far = view.far.map((_, i) => around(layout.far(i)));
    if (taking) return near;
    if (power === "horse") return [...near, ...far];
    if (power === "monkey") return [...(view.near.some(({ id }) => chosen.includes(id)) ? [] : near), ...(view.far.some(({ id }) => chosen.includes(id)) ? [] : far)];
    if (power === "goat") return view.seats[me!]!.used.map((animal) => around(front.used(numberOf(animal)), front.usedScale));
    if (power === "dog") return [{ position: front.lands.position, size: front.lands.size }];
    return [];
  };
  const landCard = (land: Land, position: Vec3, grab: boolean) => (
    <CardThing
      key={land.id}
      id={land.id}
      kind="land"
      data={land}
      face={landFace(land)}
      back={back}
      from="deck"
      position={chosen.includes(land.id) ? [position[0], position[1] + 0.35, position[2]] : position}
      grab={grab}
      onTap={() => choose(land)}
    />
  );
  return (
    <>
      <Landscape terrain={terrain} field={layout.field} id={place} />
      <River layout={layout} terrain={terrain} id={place} />
      <Forest trees={layout.trees} hills={layout.hills} terrain={terrain} id={place} />
      <Lights spots={layout.lights} terrain={terrain} id={place} />
      <Race {...props} layout={layout} />
      <LanternString from={layout.lantern(0)} length={layout.lantern(view.lanterns.length - 1)[2] - layout.lantern(0)[2]} size={layout.lanternSize} />
      {view.lanterns.map((id, place) => (
        <Thing key={id} id={`lantern-${id}`} position={layout.lantern(place)} seconds={1.4} swing={{ out: 0.5, up: 0.3 }}>
          <Lantern color={papers[id]!.light} icon={papers[id]!.icon} size={layout.lanternSize} />
        </Thing>
      ))}
      <Label text="Ties" width={1} height={0.34} position={layout.lanternLabel} note="If two animals have the same number, the player whose lantern hangs higher goes first. The order changes every round." />
      <Highlight areas={lit()} />

      <Label
        text="Next round" width={2.4} height={0.34} position={layout.farLabel}
        note="These lands move down when this round ends, so you can already plan for them."
      />
      <Label
        text={`This round: ${view.round}/${ROUNDS}`} width={3.2} height={0.34} position={layout.nearLabel}
        note="Everyone takes one of these in turn. The lowest animal goes first, and the lanterns settle ties from top to bottom."
      />
      <Label
        text={`Deck: ${view.deck}`} width={1.36} height={0.3} position={layout.deckLabel} background="#1d4438"
        note="Its back shows the order of the lanterns. The Horse swaps with the top card, and the Dog with the bottom one."
      />
      {view.near.map((land, i) => landCard(land, layout.near(i), taking))}
      {view.far.map((land, i) => landCard(land, layout.far(i), false))}
      {/* Lower than it is, or it would hide what is behind it. */}
      <Pile count={Math.ceil(view.deck / 6)} position={layout.deck} topId="deck" back={back} />

      {seats.map((id, i) => (
        <Side key={id} {...props} player={player(id)} realm={layout.realms[i]!} paper={papers[id]!} look={look} choose={choose} />
      ))}

      {me && (
        <>
          <DropZone
            id="play"
            position={front.play}
            size={[2.2, 2.6]}
            glow={{ position: [front.play[0], 0.05, front.play[2]], size: [CARD_WIDTH, CARD_HEIGHT] }}
            label="Play"
            accepts={(item) => item.kind === "card" && (phase.name !== "pick" ? "Wait for the next round" : canAct || "You have chosen already")}
            onDrop={(item) => act({ type: "pick", animal: item.data as Animal })}
          />
          <DropZone
            id="lands"
            {...front.lands}
            label="Take"
            accepts={(item) => item.kind === "land" && taking}
            onDrop={(item) => act({ type: "take", land: item.id })}
          />
          <Hand
            back={animalBack(papers[me]!)}
            cards={[...view.seats[me]!.hand!].sort((a, b) => numberOf(a) - numberOf(b)).map((animal) => ({ id: cardId(me, animal), face: animalFace(animal, papers[me]!), data: animal, from: front.deck }))}
            onTap={(card) => look({ animal: card.data as Animal, owner: me })}
          />
        </>
      )}
    </>
  );
}

/** Everybody's cards are cut from paper in their own colour. */
function usePapers(players: readonly PlayerInfo[]): Papers {
  // Always five, as the number of hooks may not change.
  const colors = ELEMENTS.map((_, i) => useColor((players[i] ?? players[0]!).color));
  return Object.fromEntries(players.map(({ id }, i) => [id, paperOf(colors[i % colors.length]!, ELEMENTS[i % ELEMENTS.length]!.icon)]));
}

const PlayerFigure = ({ player, animal }: { player: PlayerInfo; animal: Animal }) => <Figure color={useColor(player.color)} animal={animal} />;

/** The animals of this round, in the order they go. */
function Race({ view, player, layout }: Props & { layout: Layout }) {
  const revealed = view.phase.name !== "pick" && view.phase.name !== "over";
  const place = (id: string) => numberOf(view.seats[id]!.pick!) * 10 + view.lanterns.indexOf(id);
  const order = revealed ? [...view.done, ...view.order.filter((id) => !view.done.includes(id)).sort((a, b) => place(a) - place(b))] : [];
  return (
    <>
      {view.order.map((id, i) => (
        <Rock key={id} seed={i} position={layout.stones[i]!} />
      ))}
      {order.map((id, i) => (
        <Piece
          key={`${view.round} ${id}`}
          id={`racer-${id}`}
          position={layout.step(i, view.done.includes(id))}
          from={[layout.stones[0]![0] - 1.6, 0.22, 1.16]}
          seconds={0.8}
          solid={FIGURE}
          sound="steps"
          highlight={view.actor === id}
        >
          <PlayerFigure player={player(id)} animal={view.seats[id]!.pick!} />
        </Piece>
      ))}
    </>
  );
}

/** One player's side: their lands, the animal of this round and the ones they have used. */
function Side({ view, me, player, realm, paper, look, choose, result }: SideProps) {
  const { id } = player;
  const seat = view.seats[id]!;
  const back = animalBack(paper);
  const mine = id === me;
  const shown = seat.pick && view.phase.name !== "over";
  return (
    <>
      <Nameplate
        player={player}
        active={!result && view.actor === id}
        stats={seat.points === null ? [] : [{ icon: faStar, value: seat.points }]}
        area={realm.area}
        size={realm.plate.size}
        position={realm.plate.position}
      />
      {KINDS.map((kind) => (
        <Slab key={kind} size={[CARD_WIDTH * realm.landScale, CARD_HEIGHT * realm.landScale]} radius={0.08} thickness={0.004} color="#0b1a1c" position={at(realm.land(kind, 0, 1), 0.02)} face={slotFace(kind)} />
      ))}
      {KINDS.flatMap((kind) =>
        seat.lands.filter((land) => land.kind === kind).map((land, i, all) => (
          <CardThing key={land.id} id={land.id} face={landFace(land)} position={realm.land(kind, i, all.length)} scale={realm.landScale} seconds={0.8} from="deck" onTap={() => choose(land)} />
        )),
      )}
      <Slab size={[CARD_WIDTH * realm.playScale, CARD_HEIGHT * realm.playScale]} radius={0.1} thickness={0.004} color="#0b1a1c" position={at(realm.play, 0.02)} face={startFace(paper.light, paper.icon)} />
      {shown ? (
        <CardThing
          key={cardId(id, seat.pick!)}
          id={cardId(id, seat.pick!)}
          face={animalFace(seat.pick!, paper)}
          back={back}
          position={realm.play}
          scale={realm.playScale}
          {...(!mine && { from: `hidden-${id}` })}
          onTap={() => look({ animal: seat.pick!, owner: id })}
        />
      ) : seat.hasPicked && (
        <CardThing key="hidden" id={`hidden-${id}`} face={back} back={back} position={at(realm.play, 0.03 + CARD_THICKNESS)} rotation={FACE_DOWN} scale={realm.playScale} from={mine ? realm.deck : realm.held} />
      )}
      {ANIMALS.map((animal) => {
        const place = realm.used(numberOf(animal));
        return seat.used.includes(animal) ? (
          <CardThing key={animal} id={cardId(id, animal)} face={smallAnimalFace(animal, paper)} back={back} position={place} scale={realm.usedScale} from={realm.play} onTap={() => look({ animal, owner: id })} />
        ) : (
          <Slab key={animal} size={[CARD_WIDTH * realm.usedScale, CARD_HEIGHT * realm.usedScale]} radius={0.04} thickness={0.004} color="#0b1a1c" position={at(place, 0.02)} face={numberSlot(numberOf(animal))} />
        );
      })}
      <Pile count={seat.deck} position={realm.deck} scale={ROW_SCALE} topId={`deck-${id}`} back={back} />
      {me !== null && !mine && (
        <OtherHand player={id} count={seat.cards} position={realm.held} scale={ROW_SCALE} spacing={ROW_STEP} back={back} arriving={{ from: realm.deck }} />
      )}
      {me === null && seat.hand && (
        <OtherHand
          player={id}
          count={seat.cards}
          cards={seat.hand.map((animal) => ({ id: cardId(id, animal), face: animalFace(animal, paper), data: animal }))}
          onTap={(card) => look({ animal: card.data as Animal, owner: id })}
          back={back}
          arriving={{ from: realm.deck }}
          {...realm.hand}
        />
      )}
    </>
  );
}
type SideProps = Omit<Props, "player"> & { player: PlayerInfo; realm: Realm; paper: Paper; look: (looked: Looked) => void; choose: (land: Land) => void };
const at = ([x, , z]: Vec3, y: number): Vec3 => [x, y, z];
