import { ACE, cardName, HAND_RANKS, handName, JACK, LOWEST_VALUE, readCard, valueLetter, valueName } from "@bored/engine";
import {
  Badge, CardThing, Chip, CHIP, Disc, drawWait, DropZone, Hand, Highlight, Label, Nameplate, Lamp, Mark, OtherHand, Piece, Pile, playingFace, Sheet, Slab, Table, useWide,
  CARD_HEIGHT, CARD_WIDTH, type CardFinish, type CloseUpProps, type Item, type LitArea, type TableLight, type Vec3,
} from "@bored/table";
import { Button, Dialog, mention, Names, playSound, Tray, useColor, useSoundWhen, type BoardProps, type PlayerInfo } from "@bored/ui";
import { faArrowRight, faCheck, faEye, faHand, faListOl, faShuffle, faTrash, faUserSecret, faXmark } from "@fortawesome/free-solid-svg-icons";
import { useEffect, useState } from "react";
import { USABLE } from "./cards.js";
import { inSeat, makeLayout, SEAT, type Layout } from "./layout.js";
import { BACK, CHIPS, DARK_CHIP, deskFace, INK, jobBack, jobCard, jobFace, PAPER, planFace, type Kind } from "./look.js";
import { Alarm, Vault } from "./models.js";
import { CHIP_COLORS, GOLD_TO_WIN, LAST_ROUND, type Action, type Config, type Scan, type View } from "./rules.js";
import { list, outcomeText, placeText, sorted, winningCards } from "./words.js";

type Props = BoardProps<View, Action, Config>;
type Job = { kind: Kind; id: number };
type Ask = { looking: Job | null; look: (job: Job | null) => void; /** One of the player's own cards. */ lookAt: (card: string | null) => void; dark: number | null; askDark: (stars: number | null) => void; open: Open; setOpen: (open: Open) => void };
/** Which question or list is on the screen. */
type Open = "specialist" | "ranks" | "guess" | null;

/** One lamp over the table, late at night. */
const NIGHT: Partial<TableLight> = {
  above: "#a9b6dc",
  below: "#3a2c20",
  ambient: 1.05,
  sun: { color: "#b9c8ff", intensity: 0.55, from: [-6, 13, 4] },
  background: "#06070a",
  cards: 0.5,
  print: 0.1,
  corners: 0.35,
};
const CAUGHT: Partial<TableLight> = { ...NIGHT, above: "#ff8d7d", below: "#5a1712", ambient: 0.8 };
const FELT = "#2a211c";

/** Everyone else, starting on the left of the player at the bottom of the screen. */
const around = ({ view, me }: Pick<Props, "view" | "me">) => {
  const bottom = me ?? view.order[0]!;
  const at = view.order.indexOf(bottom);
  return { bottom, others: [...view.order.slice(at + 1), ...view.order.slice(0, at)] };
};
const layoutOf = (props: Pick<Props, "view" | "me">, wide: boolean) => makeLayout(wide, props.view.order.length - 1, props.me === null);
const placeOf = (props: Pick<Props, "view" | "me">, layout: Layout, id: string): Vec3 => {
  const index = around(props).others.indexOf(id);
  return index < 0 ? layout.nearSeat : layout.seat(index);
};
const plus = ([x, y, z]: Vec3, [dx, dy, dz]: Vec3): Vec3 => [x + dx, y + dy, z + dz];

export default function Board(props: Props) {
  const { view, me, canAct } = props;
  const [looking, look] = useState<Job | null>(null);
  const [card, lookAt] = useState<string | null>(null);
  const [dark, askDark] = useState<number | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const asking: Ask = { looking, look, lookAt, dark, askDark, open, setOpen };

  const caught = view.outcome?.success === false;
  useSoundWhen("alarm", view.alarms);
  useSoundWhen("win", view.gold);
  useSoundWhen("chime", view.facts.length);
  useSoundWhen("card", view.revealed.length);
  const step = `${view.deal} ${view.round} ${view.phase}`;
  const guessing = canAct && view.phase === "guess";
  useEffect(() => {
    askDark(null);
    setOpen(guessing ? "guess" : null);
  }, [step, guessing]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <Table
        home={(wide) => layoutOf(props, wide).home}
        tilt={(wide) => (wide ? 0.42 : 0.3)}
        light={caught ? CAUGHT : NIGHT}
        color="#33231b"
        surface={deskFace}
        finish={props.looks.cards as CardFinish}
        closeUp={card && me && view.seats[me]?.pocket?.includes(card) ? pocketCloseUp(props, card, lookAt) : looking && closeUpOf(props, asking)}
        tray={<Controls {...props} {...asking} />}
        {...(me === null && {
          seatOf: (zone: string, player: string, wide: boolean) => {
            const layout = layoutOf(props, wide);
            if (zone === "mine") return plus(placeOf(props, layout, player), inSeat.chip(view.round));
            if (zone === "pool") return layout.poolArea.position;
            if (zone === "discard") return layout.discards;
            return zone.startsWith("seat-") ? placeOf(props, layout, zone.slice(5)) : null;
          },
        })}
      >
        <Everything {...props} {...asking} />
      </Table>
      {open === "ranks" && <Ranks mine={me ? (view.seats[me]?.hand?.rank ?? null) : null} onClose={() => setOpen(null)} />}
      {open === "specialist" && view.specialist && <UseSpecialist {...props} id={view.specialist} onClose={() => setOpen(null)} />}
      {open === "guess" && guessing && <Guess {...props} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Whether this player may use the specialist now. */
const canUse = ({ view, canAct }: Props) => canAct && view.phase === "chips" && !view.used && view.specialist !== null && USABLE.includes(view.specialist);

function closeUpOf(props: Props, { looking, look, setOpen }: Ask): CloseUpProps {
  const { kind, id } = looking!;
  const { name, text } = jobCard(kind, id);
  return {
    id: `${kind} ${id}`,
    face: jobFace(kind, id),
    back: jobBack(kind),
    label: `${name}. ${text}`,
    onClose: () => look(null),
    children: kind === "specialist" && canUse(props) && (
      <Button
        kind="primary"
        icon={faUserSecret}
        onClick={() => {
          look(null);
          setOpen("specialist");
        }}
      >
        Use the {name}
      </Button>
    ),
  };
}

/** One of the player's cards up close, with whatever they may do with it now. */
function pocketCloseUp({ view, me, act, player, canAct, ...rest }: Props, card: string, lookAt: (card: string | null) => void): CloseUpProps {
  const use = (action: Action) => () => {
    lookAt(null);
    void act(action);
  };
  const giving = canAct && (view.phase === "pass" ? view.passing.includes(me!) : view.choosing === me);
  const showing = canUse({ view, me, act, player, canAct, ...rest }) && view.specialist === 1;
  return {
    id: card,
    face: playingFace(card),
    back: BACK,
    label: cardName(card),
    onClose: () => lookAt(null),
    children: giving ? (
      <Button kind="primary" icon={view.phase === "pass" ? faArrowRight : faTrash} onClick={use({ type: "giveUp", card })}>
        {view.phase === "pass" ? "Pass it on" : "Discard it"}
      </Button>
    ) : showing && view.order.filter((id) => id !== me).map((id) => (
      <Button key={id} icon={faEye} onClick={use({ type: "show", card, to: id })}>
        {`Show ${mention(player(id))}`}
      </Button>
    )),
  };
}

const PLAIN = { margin: 0 };

function UseSpecialist({ view, me, act, id, onClose }: Props & { id: number; onClose: () => void }) {
  const { name, text } = jobCard("specialist", id);
  const use = (action: Action) => () => {
    onClose();
    void act(action);
  };
  const mine = me ? view.seats[me]!.hand : null;
  return (
    <Dialog title={name} onClose={onClose}>
      <p style={PLAIN}>{text}</p>
      <p className="bg-muted" style={PLAIN}>Only one of you can do this, once per heist.</p>
      {id === 1 ? (
        <p style={PLAIN}>Drag one of your pocket cards onto the player who may see it. Or tap the card, and choose the player.</p>
      ) : id === 4 ? (
        <div className="bg-row">
          {VALUES.map((value) => (
            <Button key={value} onClick={use({ type: "count", value })}>
              {valueLetter(value)}
            </Button>
          ))}
        </div>
      ) : (
        <div className="bg-row">
          <Button kind="primary" icon={faCheck} onClick={use({ type: "use" })}>
            {id === 2 && mine ? `Tell everyone: ${HAND_RANKS[mine.rank]!.toLowerCase()}` : "I will do it"}
          </Button>
        </div>
      )}
    </Dialog>
  );
}
const VALUES = Array.from({ length: ACE - LOWEST_VALUE + 1 }, (_, i) => i + LOWEST_VALUE);

/** The Retina Scan and the Fingerprint Scan: everyone but the top player has to pick the same answer. */
function Guess({ view, me, act, player, onClose }: Props & { onClose: () => void }) {
  const scan: Scan = view.openScans[0] ?? "value";
  const top = mention(player(view.chips[LAST_ROUND - 1]!.at(-1)!));
  const votes = view.votes[scan];
  const options = scan === "value" ? VALUES.map((value) => ({ value, label: valueLetter(value) })) : HAND_RANKS.map((label, value) => ({ value, label }));
  return (
    <Dialog title={scan === "value" ? "Retina Scan" : "Fingerprint Scan"} onClose={onClose}>
      <p style={PLAIN}><Names>{scan === "value" ? `Which value is in ${top}'s pocket cards?` : `What hand does ${top} have?`}</Names> You all have to pick the same answer.</p>
      <div className="bg-row">
        {options.map(({ value, label }) => (
          <Button key={value} kind={me && votes[me] === value ? "primary" : "normal"} onClick={() => void act({ type: "guess", scan, answer: value })}>
            {label}
          </Button>
        ))}
      </div>
      <p className="bg-muted" style={PLAIN} role="status">
        <Names>{Object.entries(votes).map(([id, value]) => `${mention(player(id))} ${options.find((o) => o.value === value)?.label}`).join(" · ") || "Nobody has answered yet."}</Names>
      </p>
    </Dialog>
  );
}

const EXAMPLES = ["s14 h11 d8 c6 s2", "s9 h9 d14 c6 s2", "s9 h9 d5 c5 s2", "s9 h9 d9 c6 s2", "s5 h6 d7 c8 s9", "h2 h6 h9 h11 h13", "s9 h9 d9 c5 s5", "s9 h9 d9 c9 s5", "c5 c6 c7 c8 c9", "s10 s11 s12 s13 s14"];
const SIGNS = { spades: "♠", hearts: "♥", diamonds: "♦", clubs: "♣" };
const SIGN_COLORS = { spades: "#1b2029", hearts: "#b81f28", diamonds: "#1f5cae", clubs: "#1a6e3e" };

/** Every poker hand from best to worst, with an example. */
function Ranks({ mine, onClose }: { mine: number | null; onClose: () => void }) {
  return (
    <Dialog title="Poker hands, best first" onClose={onClose}>
      <div style={{ display: "grid", gap: 4 }}>
        {HAND_RANKS.map((name, rank) => (
          <div key={name} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "4px 8px", borderRadius: 8, ...(rank === mine && { outline: "2px solid var(--bg-accent)" }) }}>
            <span>
              {name}
              {rank === mine && <small className="bg-muted"> (yours now)</small>}
            </span>
            <span style={{ display: "flex", gap: 3, flex: "none" }} aria-hidden>
              {EXAMPLES[rank]!.split(" ").map((id) => {
                const { value, suit } = readCard(id);
                return (
                  <span key={id} style={{ background: "#f6f1e4", color: SIGN_COLORS[suit!], borderRadius: 4, padding: "2px 0", width: 30, textAlign: "center", fontWeight: 700, fontSize: 13 }}>
                    {valueLetter(value)}
                    {SIGNS[suit!]}
                  </span>
                );
              })}
            </span>
          </div>
        )).reverse()}
      </div>
    </Dialog>
  );
}

/** What is happening and what the player can do, in the strip under the table. */
function Controls(props: Props & Ask) {
  const { view, me, canAct, act, player, result, dark, askDark, setOpen } = props;
  const name = (id: string) => (id === me ? "you" : mention(player(id)));
  const { phase, round, ready, order, choosing, specialist } = view;
  const chips = view.chips[round - 1]!;
  const color = CHIP_COLORS[round - 1]!;
  const mine = me ? view.seats[me] : null;
  const has = mine?.hand ? `You have: ${handName(mine.hand).toLowerCase()}.` : "";
  const ranks = (
    <Button icon={faListOl} onClick={() => setOpen("ranks")}>
      Hands
    </Button>
  );
  const readiness = (label: string) => (
    <Button kind={me && ready.includes(me) ? "normal" : "primary"} icon={me && ready.includes(me) ? faXmark : faCheck} onClick={() => void act({ type: "ready", ready: !me || !ready.includes(me) })}>
      {me && ready.includes(me) ? `Wait (${ready.length}/${order.length})` : `${label} (${ready.length}/${order.length})`}
    </Button>
  );

  if (result) return <Tray title={result.winners.length > 0 ? "You got away with it!" : "Busted!"} text={result.reason ?? ""} />;

  switch (phase) {
    case "mix":
      return (
        <Tray title="Con Artist" text="Remember your pocket cards. They are about to be shuffled and dealt again.">
          {canAct && readiness("Shuffle")}
        </Tray>
      );
    case "pass": {
      const waiting = view.passing.filter((id) => id !== me).map(name);
      const left = me ? name(order[(order.indexOf(me) + 1) % order.length]!) : "";
      return canAct ? (
        <Tray title={`Pass a card to ${left}`} text="Everyone passes one to the left. Tap a card, or drag it over." />
      ) : (
        <Tray title="Passing cards" text={`Waiting for ${list(waiting)}.`} />
      );
    }
    case "chips": {
      if (dark !== null && canAct)
        return (
          <Tray title="A dark chip" text="You cannot put it back, and nobody can take it from you.">
            <Button
              kind="primary"
              icon={faHand}
              onClick={() => {
                askDark(null);
                void act({ type: "take", stars: dark });
              }}
            >
              Take it
            </Button>
            <Button icon={faXmark} onClick={() => askDark(null)}>
              Leave it
            </Button>
          </Tray>
        );
      if (choosing)
        return choosing === me ? (
          <Tray title="Discard a card" text={`${has} Tap a card, or drag it to the discard pile.`} />
        ) : (
          <Tray title={`${name(choosing)} got an extra card`} text="They are choosing one to discard." />
        );
      const without = order.filter((id) => !chips.includes(id));
      const everyone = without.length === 0;
      const waiting = order.filter((id) => !ready.includes(id) && id !== me).map(name);
      const todo = !canAct
        ? everyone ? "They all have a chip." : "They are taking chips."
        : !everyone
          ? without.includes(me!) ? `Take the ${color} chip that fits: more stars for a better hand.` : `Waiting for ${list(without.map(name))} to take a chip.`
          : ready.includes(me!) ? `Waiting for ${list(waiting)}.` : "Happy with the chips? You can still swap.";
      return (
        <Tray title={`Round ${round} of ${LAST_ROUND}: ${color} chips`} text={`${has} ${todo}`.trim()}>
          {canAct && everyone && readiness("Ready")}
          {canUse(props) && (
            <Button icon={faUserSecret} onClick={() => setOpen("specialist")}>
              {jobCard("specialist", specialist!).name}
            </Button>
          )}
          {ranks}
        </Tray>
      );
    }
    case "showdown": {
      const next = view.chips[LAST_ROUND - 1]![view.revealed.length]!;
      const last = winningCards(view);
      const text = last ? `${last.player === me ? "You have" : `${name(last.player)} has`}: ${handName(view.seats[last.player]!.hand!).toLowerCase()}.` : "From the fewest red stars to the most. Every hand must be at least as good as the one before.";
      return (
        <Tray title={canAct ? "Show your hand" : `${mention(player(next))} shows next`} text={text}>
          {canAct && (
            <Button kind="primary" icon={faEye} onClick={() => void act({ type: "reveal" })}>
              Show my cards
            </Button>
          )}
          {ranks}
        </Tray>
      );
    }
    case "guess": {
      const top = view.chips[LAST_ROUND - 1]!.at(-1)!;
      return canAct ? (
        <Tray title="Agree on an answer" text={`It is about the hand of ${name(top)}.`}>
          <Button kind="primary" icon={faEye} onClick={() => setOpen("guess")}>
            Answer
          </Button>
        </Tray>
      ) : (
        <Tray title="A scan" text={top === me ? "The others are guessing what you have. Do not give it away!" : "They are agreeing on an answer."} />
      );
    }
    case "result": {
      const { success } = view.outcome!;
      const last = view.gold >= GOLD_TO_WIN || view.alarms >= view.alarmLimit;
      return (
        <Tray title={success ? "You got the gold!" : "The alarm went off!"} text={outcomeText(view, (id) => mention(player(id)))}>
          {canAct && readiness(last ? "Finish" : "Next heist")}
          {ranks}
        </Tray>
      );
    }
  }
}

/** After a heist: whether this player's hand was in the right place. */
function Verdict({ view, id, position }: { view: View; id: string; position: Vec3 }) {
  if (!view.outcome) return null;
  const wrong = view.outcome.wrong.includes(id);
  if (!wrong && !view.outcome.success) return null;
  return <Badge icon={wrong ? faXmark : faCheck} color={wrong ? "#e0705f" : "#86cf97"} size={0.42} position={position} />;
}

function Everything(props: Props & Ask) {
  const { view, me, canAct, act, player, look, lookAt, askDark } = props;
  const { phase, round, shared, order, specialist } = view;
  const layout = layoutOf(props, useWide());
  const { bottom, others } = around(props);
  const chips = view.chips[round - 1]!;
  const taking = canAct && phase === "chips" && !view.choosing;
  const mine = me ? chips.indexOf(me) + 1 : 0;
  const jobs: Job[] = [
    ...[view.permanent, ...view.challenges].filter((id) => id !== null).map((id) => ({ kind: "challenge" as const, id })),
    ...(specialist === null ? [] : [{ kind: "specialist" as const, id: specialist }]),
  ];
  const last = phase === "showdown" || phase === "guess" ? winningCards(view) : null;

  /** Why this player cannot have a chip, or null. */
  const refusal = (stars: number): string | null => {
    if (!taking) return phase === "chips" ? "Somebody is choosing a card first" : "Not now";
    if (chips[stars - 1] && view.dark.includes(stars)) return "A dark chip stays where it is";
    return mine && view.dark.includes(mine) ? "You have to keep your dark chip" : null;
  };
  const take = (stars: number): Promise<boolean> | boolean => {
    if (!view.dark.includes(stars)) return act({ type: "take", stars });
    askDark(stars);
    return false;
  };

  const card = (id: string): LitArea[] => {
    const at = shared.indexOf(id);
    if (at >= 0) return [{ position: plus(layout.shared(at), [0, 0.03, 0]), size: [CARD_WIDTH + 0.06, CARD_HEIGHT + 0.06] }];
    if (!last || last.player === me) return [];
    const pocket = sorted(view.seats[last.player]!.pocket!);
    const place = plus(placeOf(props, layout, last.player), inSeat.card(pocket.indexOf(id), pocket.length));
    return pocket.includes(id) ? [{ position: plus(place, [0, 0.03, 0]), size: [CARD_WIDTH * inSeat.cardScale + 0.06, CARD_HEIGHT * inSeat.cardScale + 0.06] }] : [];
  };

  const freeChips = chips.flatMap((owner, i): LitArea[] =>
    owner ? [] : [{ position: plus(layout.pool(i, chips.length), [0, 0.01, 0]), size: [CHIP.radius * 2 + 0.24, CHIP.radius * 2 + 0.24], shape: "round" }],
  );
  const left = me && order[(order.indexOf(me) + 1) % order.length]!;
  const isMine = (item: Item) => item.kind === "card" && !!me && !!view.seats[me]?.pocket?.includes(item.id);

  return (
    <>
      <Sheet {...layout.sheet} face={planFace} />
      {/* The only lamp, swinging a little over the plan. */}
      <Lamp position={[0.6, 5.4, layout.sheet.position[2] - 0.6]} color="#ffdca6" intensity={15} distance={21} flicker={0.02} swing={0.35} shadow />
      <Lamp position={plus(layout.alarm(0, 1), [0, 1.4, 0])} color="#ff3a2a" intensity={22} distance={13} on={view.outcome?.success === false} flicker={0.6} />
      <Highlight areas={last ? last.cards.flatMap(card) : taking && !mine ? freeChips : null} />

      <Vault position={layout.vault} gold={view.gold} goal={GOLD_TO_WIN} />
      <Label
        text={`Gold: ${view.gold}/${GOLD_TO_WIN}`}
        note="Every heist that goes well opens the vault a little further. Three gold bars and you win."
        width={2}
        height={0.34}
        color={INK}
        tag={PAPER}
        position={plus(layout.vault, [0, 0.02, 1.52])}
      />
      {Array.from({ length: view.alarmLimit }, (_, i) => (
        <Alarm key={i} position={layout.alarm(i, view.alarmLimit)} on={i < view.alarms} flashing={i === view.alarms - 1 && view.outcome?.success === false} />
      ))}
      <Label
        text={`Alarms: ${view.alarms}/${view.alarmLimit}`}
        note={`Every heist that goes wrong sets off an alarm. After ${view.alarmLimit}, you lose.`}
        width={1.7}
        height={0.3}
        color={INK}
        tag={PAPER}
        position={plus(layout.alarm(0, 1), [0, 0.02, view.alarmLimit === 3 ? 1.52 : 1.16])}
      />

      {jobs.map(({ kind, id }, i) => (
        <CardThing
          key={`${kind} ${id}`}
          id={`${kind} ${id}`}
          kind="look"
          face={jobFace(kind, id)}
          back={jobBack(kind)}
          scale={layout.jobScale}
          position={layout.job(i)}
          from={plus(layout.job(i), [4, 1, 3])}
          grab
          onTap={() => look({ kind, id })}
        />
      ))}
      {jobs.map(({ kind, id }, i) => (
        <Label
          key={`label ${kind} ${id}`}
          text={kind === "challenge" ? (id === view.permanent ? "All game" : "Challenge") : view.used ? "Used" : "Specialist"}
          note={kind === "challenge" ? (id === view.permanent ? "This challenge stays for the whole game. Tap the card to read it." : "Makes this heist harder. Tap the card to read it.") : "Helps with this heist. Tap the card to read it."}
          width={1.5}
          height={0.3}
          color={INK}
          tag={PAPER}
          position={plus(layout.job(i), [0, 0, (CARD_HEIGHT * layout.jobScale) / 2 + 0.22])}
        />
      ))}

      <Pile count={view.deck} position={layout.deck} scale={0.62} back={BACK} topId="deck" toy />
      {shared.map((id, i) => (
        <CardThing key={id} id={id} face={playingFace(id)} back={BACK} from="deck" wait={i < 3 ? drawWait(i, 3) : 0} position={layout.shared(i)} toy />
      ))}
      <Pile count={view.discards} position={layout.discards} scale={0.62} back={BACK} topId="discards" toy />

      <DropZone
        id="discard"
        position={layout.discards}
        size={[1.6, 1.9]}
        glow={{ position: plus(layout.discards, [0, 0.05, 0]), size: [0.9, 1.2] }}
        label="Discard"
        accepts={(item) => isMine(item) && canAct && view.choosing === me}
        onDrop={(item) => act({ type: "giveUp", card: item.id })}
      />
      <DropZone
        id="pool"
        {...layout.poolArea}
        label="Put back"
        accepts={(item) => item.kind === "chip" && taking && item.data === mine && (view.dark.includes(mine) ? "You have to keep your dark chip" : true)}
        onDrop={() => act({ type: "putBack" })}
      />
      {me && (
        <>
          <Slab size={layout.mine.size} thickness={0.01} radius={0.25} color={FELT} position={[layout.mine.position[0], 0, layout.mine.position[2]]} />
          {CHIPS.map((color, i) => (
            <Slot key={color} color={color} position={layout.chip(i + 1)} crossed={view.skipped[i]!} />
          ))}
          <Verdict view={view} id={me} position={plus(layout.facts, [2.45, 0.02, 0])} />
          <DropZone
            id="mine"
            {...layout.mine}
            label="Take"
            accepts={(item) => item.kind === "chip" && item.data !== mine && (refusal(item.data as number) ?? true)}
            onDrop={(item) => take(item.data as number)}
          />
          {placeText(view, me, (id) => player(id).name) && (
            <Label text={placeText(view, me, (id) => player(id).name)} width={4.4} height={0.34} color={INK} tag={PAPER} position={layout.facts} />
          )}
        </>
      )}

      {[...others, ...(me ? [] : [bottom])].map((id) => (
        <Seat key={id} {...props} id={id} info={player(id)} place={placeOf(props, layout, id)}>
          <DropZone
            id={`seat-${id}`}
            position={placeOf(props, layout, id)}
            size={[SEAT.width, SEAT.depth]}
            label={phase === "pass" ? "Pass" : "Show"}
            accepts={(item) => isMine(item) && canAct && (phase === "pass" ? id === left : canUse(props) && specialist === 1)}
            onDrop={(item) => act(phase === "pass" ? { type: "giveUp", card: item.id } : { type: "show", card: item.id, to: id })}
          />
        </Seat>
      ))}

      {view.chips.slice(0, round).flatMap((row, r) =>
        row.map((owner, i) => {
          const now = r === round - 1;
          const stars = i + 1;
          // Chips of other rounds without an owner were put away.
          if (!owner && (!now || phase === "pass" || phase === "mix")) return null;
          const dark = now && view.dark.includes(stars);
          const place = !owner ? layout.pool(i, row.length) : owner === me ? layout.chip(r + 1) : plus(placeOf(props, layout, owner), inSeat.chip(r + 1));
          const free = now && taking;
          const tap = () => {
            if (stars === mine) {
              if (view.dark.includes(stars)) return playSound("refuse");
              return void act({ type: "putBack" });
            }
            // The game explains why not.
            return void (refusal(stars) ? act({ type: "take", stars }) : take(stars));
          };
          return (
            <Piece
              key={`${view.deal} ${r} ${stars}`}
              id={`chip-${r + 1}-${stars}`}
              kind={now ? "chip" : "toy"}
              data={stars}
              position={place}
              solid={CHIP}
              sound="clink"
              {...(free && { onTap: tap })}
            >
              <Chip color={dark ? DARK_CHIP : CHIPS[r]!} {...(dark && { spots: CHIPS[r]!, middle: "#3a3d46", ink: "#f4ead0" })} value={stars} stars={stars} />
            </Piece>
          );
        }),
      )}

      {me && view.seats[me]!.pocket && (
        <Hand
          back={BACK}
          onTap={({ id }) => lookAt(id)}
          cards={view.seats[me]!.pocket!.map((id) => ({ id, face: playingFace(id), from: "deck" }))}
        />
      )}
    </>
  );
}

/** Where a chip of this colour goes. Crossed out if this heist has none. */
function Slot({ color, position, crossed }: { color: string; position: Vec3; crossed: boolean }) {
  const [x, y, z] = position;
  return (
    <>
      <mesh position={[x, y + 0.008, z]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[CHIP.radius - 0.02, CHIP.radius + 0.03, 40]} />
        <meshBasicMaterial color={color} transparent opacity={crossed ? 0.25 : 0.75} />
      </mesh>
      {crossed && <Mark icon={faXmark} color="#8a7a6a" size={0.36} position={[x, y + 0.015, z]} />}
    </>
  );
}

/** Another player's place: their name, pocket cards, chips, and what everyone knows about them. */
function Seat({ view, me, id, info, player, place, children }: Props & { id: string; info: PlayerInfo; place: Vec3; children: React.ReactNode }) {
  const seat = view.seats[id]!;
  const at = (offset: Vec3) => plus(place, offset);
  const words = placeText(view, id, (other) => player(other).name);
  const done = !view.outcome && (view.phase === "pass" ? !view.passing.includes(id) : view.ready.includes(id));
  const told = view.informed?.from === id && view.informed.to === me ? view.informed.card : null;
  const first = inSeat.card(0, seat.cards);
  const spacing = inSeat.card(1, seat.cards)[0] - first[0];
  const faceUp = (card: string) => ({ id: card, face: playingFace(card) });
  return (
    <>
      <Slab size={[SEAT.width, SEAT.depth]} thickness={0.02} radius={0.25} color={FELT} position={place} />
      <Nameplate player={info} size={[2.5, 0.44]} position={at(inSeat.name)} />
      {done && <Badge icon={faCheck} color="#86cf97" size={0.36} position={at(inSeat.ready)} />}
      <Verdict view={view} id={id} position={at(inSeat.ready)} />
      {told && <CardThing {...faceUp(told)} back={BACK} scale={inSeat.cardScale} position={at(plus(first, [0, 0.05, 0]))} from={at([0, 1, 0])} toy />}
      <OtherHand
        player={id}
        count={told ? seat.cards - 1 : seat.cards}
        cards={seat.pocket && sorted(seat.pocket).map(faceUp)}
        back={BACK}
        position={at(told ? inSeat.card(1, seat.cards) : first)}
        spacing={spacing}
        scale={inSeat.cardScale}
        arriving={{ from: "deck" }}
      />
      {CHIPS.map((chip, i) => (
        <Slot key={chip} color={chip} position={at(inSeat.chip(i + 1))} crossed={view.skipped[i]!} />
      ))}
      {words && <Label text={words} width={SEAT.width - 0.3} height={0.36} color={INK} tag={PAPER} position={at(inSeat.words)} />}
      {children}
    </>
  );
}
