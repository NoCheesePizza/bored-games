import { Button, Dialog, Icon, mention, Names, PlayerTag, Stepper, ToggleChips, type PlayerInfo } from "@bored/ui";
import { faBullhorn, faCheck, faComments, faHandshake, faRightLeft, faTrash, faWarehouse, faXmark } from "@fortawesome/free-solid-svg-icons";
import { useState, type ReactNode } from "react";
import { GOOD_LOOK, NAMES, CARD_LOOK } from "./look.js";
import { GOODS, type Good } from "./map.js";
import { countGoods, covers, emptyBag, isFor, rateOf, type Action, type Bag, type Deal, type View } from "./rules.js";
import { clampBag, goodsText, listGoods, only } from "./words.js";

const PLAIN = { margin: 0 };
const ROW = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.6rem" } as const;

/** Small signs for goods, one for each card. */
export const GoodsRow = ({ goods }: { goods: Bag }) => (
  <span style={{ display: "inline-flex", flexWrap: "wrap", gap: "0.2rem" }} role="img" aria-label={goodsText(goods)}>
    {listGoods(goods).map((good, i) => (
      <span key={i} style={{ color: GOOD_LOOK[good].bright }}>
        <Icon icon={GOOD_LOOK[good].icon} />
      </span>
    ))}
  </span>
);

/** Both sides of a deal. */
const Swapped = ({ give, want }: { give: Bag; want: Bag }) => (
  <>
    {countGoods(give) > 0 ? <GoodsRow goods={give} /> : "nothing"} {countGoods(want) > 0 ? <>for <GoodsRow goods={want} /></> : "as a gift"}
  </>
);

const GoodName = ({ good, children }: { good: Good; children?: ReactNode }) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem", minWidth: 0 }}>
    <span style={{ color: GOOD_LOOK[good].bright, width: "1.4rem", textAlign: "center" }}>
      <Icon icon={GOOD_LOOK[good].icon} />
    </span>
    <span>
      {NAMES[good]} <small className="bg-muted" style={{ display: "block" }}>{children}</small>
    </span>
  </span>
);

/** Less than 0 to give some away, and more to get some. */
type Swap = Bag;
const split = (swap: Swap): { give: Bag; want: Bag } => ({
  give: Object.fromEntries(GOODS.map((good) => [good, Math.max(0, -swap[good])])) as Bag,
  want: Object.fromEntries(GOODS.map((good) => [good, Math.max(0, swap[good])])) as Bag,
});
export const swapOf = (give: Bag, want: Bag): Swap => Object.fromEntries(GOODS.map((good) => [good, want[good] - give[good]])) as Swap;

/** What the player starts with in the window for deals. */
export interface DealStart {
  swap: Swap;
  /** Who it is for, or null for everyone. */
  to: string[] | null;
}

/** One place for offers, trades, and swaps with the supply. */
export function DealDialog({ view, me, start, others, act, onClose, onOffered }: {
  view: View; me: string; start: DealStart; others: PlayerInfo[]; act: (action: Action) => Promise<boolean>; onClose: () => void;
  /** After an offer, to see what the others say. */
  onOffered: () => void;
}) {
  const [swap, setSwap] = useState(start.swap);
  const [chosen, setChosen] = useState(start.to ?? others.map(({ id }) => id));
  const mine = view.seats[me]!.goods!;
  const { give, want } = split(swap);
  // They may have lost some of it since the window opened.
  const some = countGoods(give) + countGoods(want) > 0 && covers(mine, give);
  const acting = view.actor === me;
  const building = acting && view.phase.name === "build";
  const actor = others.find(({ id }) => id === view.actor);
  const rates = Object.fromEntries(GOODS.map((good) => [good, rateOf(view, me, good)])) as Bag;
  const whole = GOODS.every((good) => give[good] % rates[good] === 0);
  const swaps = GOODS.reduce((sum, good) => sum + give[good] / rates[good], 0);
  const supply = building && some && whole && swaps > 0 && swaps === countGoods(want) && covers(view.supply, want);
  const to = chosen.length === others.length ? null : chosen;
  const swapAll = async () => {
    onClose();
    const gives = GOODS.flatMap((good) => Array.from({ length: give[good] / rates[good] }, () => good));
    for (const [i, take] of listGoods(want).entries()) if (!(await act({ type: "market", give: gives[i]!, take }))) return;
  };
  const sum = !some
    ? "Use − for what you give, and + for what you want."
    : countGoods(give) === 0
      ? `You want ${goodsText(want)}. They can say what they would like for it.`
      : countGoods(want) === 0 ? `You have ${goodsText(give)} to spare. In a trade, that is a gift.` : `You give ${goodsText(give)} for ${goodsText(want)}.`;
  const why = view.actor !== view.turn
    ? "Nobody can trade in an extra turn, but you can make offers."
    : view.phase.name !== "build"
      ? `You can make offers now. Trades are possible once ${acting ? "you have" : `${mention(actor!)} has`} thrown the dice${view.phase.name === "roll" ? "" : " and finished with them"}.`
      : acting || chosen.includes(view.actor) ? null : `Only ${mention(actor!)} can trade with you now, because it is their turn.`;
  return (
    <Dialog title="Make a deal" onClose={onClose}>
      <ToggleChips wide label="Who it is for" options={others.map((player) => ({ value: player.id, label: mention(player) }))} values={chosen} onChange={setChosen} />
      <div style={{ display: "grid", gap: "0.45rem" }}>
        {GOODS.map((good) => (
          <div key={good} style={ROW}>
            <GoodName good={good}>
              you have {mine[good]}
              {building && `, ${rates[good]}:1`}
            </GoodName>
            <Stepper
              label={good}
              value={swap[good]}
              least={-mine[good]}
              most={19}
              show={(n) => <span className={n === 0 ? "bg-muted" : undefined}>{n === 0 ? "–" : n < 0 ? `give ${-n}` : `get ${n}`}</span>}
              onChange={(n) => setSwap((now) => ({ ...now, [good]: n }))}
            />
          </div>
        ))}
      </div>
      <p style={PLAIN} role="status">
        {sum}
      </p>
      <div className="bg-row">
        <Button
          icon={faBullhorn}
          disabled={!some}
          onClick={() => {
            onOffered();
            void act({ type: "idea", give, want, to });
          }}
        >
          Offer
        </Button>
        <Button
          kind="primary"
          icon={faHandshake}
          disabled={!some || why !== null}
          onClick={() => {
            onClose();
            void act(acting ? { type: "offer", give, want, to } : { type: "propose", give, want });
          }}
        >
          {acting || !actor ? "Trade" : `Trade with ${mention(actor)}`}
        </Button>
        {building && (
          <Button icon={faWarehouse} disabled={!supply} onClick={() => void swapAll()}>
            Swap with the supply
          </Button>
        )}
      </div>
      <p className="bg-muted" style={PLAIN}>
        <Names>{why ?? ("An offer is only to hear what they say. " + (acting ? "A trade is real: if somebody says yes, you can close it." : "A trade is real: if they say yes, it happens at once."))}</Names>
        {building && " The supply takes as many as the number beside each good for one of another."}
      </p>
    </Dialog>
  );
}

const SAYS = { yes: "would do that", no: "says no", ask: "asks what you would give", refused: "was turned down" };

/** Everything that is on offer: the player's own deals with what the others say, and the deals of others. */
export function TalkDialog({ view, me, player, act, onClose, onEdit }: {
  view: View; me: string; player: (id: string) => PlayerInfo; act: (action: Action) => Promise<boolean>; onClose: () => void; onEdit: (start: DealStart) => void;
}) {
  const mine = view.seats[me]!.goods!;
  const acting = view.actor === me;
  const others = view.order.filter((id) => id !== me);
  const canTrade = (id: string) => view.phase.name === "build" && view.actor === view.turn && (acting || view.actor === id);
  const idea = view.ideas[me];
  const theirs = others.flatMap((id) => (view.ideas[id] && isFor(view.ideas[id], me) ? [{ id, idea: view.ideas[id] }] : []));
  const trading = acting && (view.offer !== null || Object.keys(view.replies).length > 0);
  const Name = ({ id }: { id: string }) => <PlayerTag player={player(id)} />;
  const Line = ({ id, children, buttons }: { id: string; children: ReactNode; buttons?: ReactNode }) => (
    <div style={{ ...ROW, minHeight: "2.75rem", flexWrap: "wrap" }}>
      <span>
        <Name id={id} /> {children}
      </span>
      {buttons && <span className="bg-row">{buttons}</span>}
    </div>
  );
  /** Makes a real trade out of what somebody said. */
  const tradeIt = (id: string, { give, want }: Deal) => (
    <Button
      small
      kind="primary"
      icon={faHandshake}
      disabled={!canTrade(id) || !covers(mine, give)}
      onClick={() => {
        onClose();
        void act(acting ? { type: "offer", to: [id], give, want } : { type: "propose", give, want });
      }}
    >
      Trade this
    </Button>
  );
  const waits = idea && view.phase.name !== "over" && Object.entries(idea.replies).some(([id, { kind }]) => (kind === "deal" || kind === "yes") && !canTrade(id));
  return (
    <Dialog title="Deals" onClose={onClose}>
      {trading && (
        <section>
          <p style={PLAIN}>{view.offer ? <>Your trade: <Swapped {...view.offer} /></> : "Proposed to you:"}</p>
          {others.filter((id) => view.replies[id] || (view.offer && isFor(view.offer, id))).map((id) => {
            const reply = view.replies[id];
            if (reply?.kind !== "yes" && reply?.kind !== "deal") return <Line key={id} id={id}>{reply ? SAYS[reply.kind] : "is thinking"}</Line>;
            const buttons = (
              <>
                {reply.kind === "deal" && !view.offer && (
                  <Button small iconOnly icon={faXmark} onClick={() => void act({ type: "refuse", with: id })}>
                    No thanks
                  </Button>
                )}
                <Button
                  small
                  kind="primary"
                  icon={faHandshake}
                  disabled={!canTrade(id) || (reply.kind === "deal" && !covers(mine, reply.want))}
                  onClick={() => {
                    onClose();
                    void act({ type: "trade", with: id, reply: reply.id });
                  }}
                >
                  Trade
                </Button>
              </>
            );
            return (
              <Line key={id} id={id} buttons={buttons}>
                {reply.kind === "deal" ? <>gives <Swapped {...reply} /></> : "says yes"}
              </Line>
            );
          })}
        </section>
      )}
      {idea && (
        <section>
          <p style={PLAIN}>
            Your offer: <Hint {...idea} />
          </p>
          {others.filter((id) => isFor(idea, id)).map((id) => {
            const reply = idea.replies[id];
            if (reply?.kind === "deal") return <Line key={id} id={id} buttons={tradeIt(id, { give: reply.want, want: reply.give })}>would give <Swapped {...reply} /></Line>;
            const buttons = reply?.kind === "yes" ? tradeIt(id, idea) : reply?.kind === "ask" ? (
              <Button small icon={faComments} onClick={() => onEdit({ swap: swapOf(clampBag(idea.give, mine), idea.want), to: [id] })}>
                Say what
              </Button>
            ) : undefined;
            return <Line key={id} id={id} buttons={buttons}>{reply ? SAYS[reply.kind] : "is thinking"}</Line>;
          })}
          {waits && <p className="bg-muted" style={PLAIN}>You can trade with somebody once one of you has the turn and has thrown the dice.</p>}
          <div className="bg-row">
            <Button small icon={faXmark} onClick={() => void act({ type: "drop" })}>
              Take it back
            </Button>
          </div>
        </section>
      )}
      {theirs.length > 0 && (
        <section>
          <p style={PLAIN}>Offers of others:</p>
          {theirs.map(({ id, idea }) => {
            const reply = idea.replies[me];
            const say = (answer: "yes" | "no" | "ask") => () => void act({ type: "reply", to: id, idea: idea.id, say: answer });
            const open = countGoods(idea.give) === 0;
            const buttons = (
              <>
                {open ? (
                  <Button small icon={faComments} onClick={say("ask")}>
                    What for?
                  </Button>
                ) : countGoods(idea.want) > 0 && (
                  <Button small icon={faCheck} disabled={!covers(mine, idea.want)} onClick={say("yes")}>
                    Yes
                  </Button>
                )}
                <Button small icon={faXmark} onClick={say("no")}>
                  No
                </Button>
                <Button small kind="primary" icon={faRightLeft} onClick={() => onEdit({ swap: swapOf(clampBag(idea.want, mine), idea.give), to: [id] })}>
                  Make a deal
                </Button>
              </>
            );
            const said = reply && (reply.kind === "deal" ? <>. You: <Swapped {...reply} /></> : `. You said ${reply.kind === "ask" ? "“what for?”" : reply.kind}`);
            return <Line key={id} id={id} buttons={!reply && buttons}><Hint {...idea} theirs />{said}</Line>;
          })}
        </section>
      )}
      <div className="bg-row">
        <Button icon={faRightLeft} onClick={() => onEdit({ swap: emptyBag(), to: null })}>
          New deal
        </Button>
      </div>
    </Dialog>
  );
}
/** What somebody has in mind, which can leave one side open. */
const Hint = ({ give, want, theirs = false }: Deal & { theirs?: boolean }) =>
  countGoods(give) === 0 ? <>{theirs ? "wants" : "you want"} <GoodsRow goods={want} /></>
  : countGoods(want) === 0 ? <>{theirs ? "has" : "you have"} <GoodsRow goods={give} /> to spare</>
  : <>{theirs && "would give "}<Swapped give={give} want={want} /></>;

export function DiscardDialog({ goods, count, act, onClose }: { goods: Bag; count: number; act: (action: Action) => Promise<boolean>; onClose: () => void }) {
  const [lost, setLost] = useState(emptyBag);
  const left = count - countGoods(lost);
  return (
    <Dialog title={`Give up ${count} cards`} onClose={onClose}>
      <p style={PLAIN}>A 7 was thrown, and you have more than seven cards. Choose which half you lose.</p>
      <div style={{ display: "grid", gap: "0.45rem" }}>
        {GOODS.filter((good) => goods[good] > 0).map((good) => (
          <div key={good} style={ROW}>
            <GoodName good={good}>you have {goods[good]}</GoodName>
            <Stepper label={good} value={lost[good]} least={0} most={Math.min(goods[good], lost[good] + left)} onChange={(n) => setLost((now) => ({ ...now, [good]: n }))} />
          </div>
        ))}
      </div>
      <div className="bg-row">
        <Button
          kind="primary"
          icon={faTrash}
          disabled={left !== 0}
          onClick={() => {
            onClose();
            void act({ type: "discard", goods: lost });
          }}
        >
          {left === 0 ? "Give these up" : `${left} more to choose`}
        </Button>
      </div>
    </Dialog>
  );
}

/** Which goods a Good Harvest or a Tax Collector brings. */
export function PickDialog({ card, supply, act, onClose }: { card: "harvest" | "collector"; supply: Bag; act: (action: Action) => Promise<boolean>; onClose: () => void }) {
  const [take, setTake] = useState(emptyBag);
  const { name, text } = CARD_LOOK[card];
  const play = (action: Action) => {
    onClose();
    void act(action);
  };
  const left = 2 - countGoods(take);
  return (
    <Dialog title={name} onClose={onClose}>
      <p style={PLAIN}>{text}</p>
      {card === "collector" ? (
        <div className="bg-row">
          {GOODS.map((good) => (
            <Button key={good} icon={GOOD_LOOK[good].icon} onClick={() => play({ type: "play", card, good })}>
              {NAMES[good]}
            </Button>
          ))}
        </div>
      ) : (
        <>
          <div style={{ display: "grid", gap: "0.45rem" }}>
            {GOODS.map((good) => (
              <div key={good} style={ROW}>
                <GoodName good={good}>{supply[good]} left</GoodName>
                <Stepper label={good} value={take[good]} least={0} most={Math.min(supply[good], take[good] + left)} onChange={(n) => setTake((now) => ({ ...now, [good]: n }))} />
              </div>
            ))}
          </div>
          <div className="bg-row">
            <Button kind="primary" icon={faCheck} disabled={left !== 0} onClick={() => play({ type: "play", card, take: listGoods(take) })}>
              {left === 0 ? "Take them" : `${left} more to choose`}
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
export const giving = (good: Good): Swap => swapOf(only(good), emptyBag());
