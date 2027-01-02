import { Button, Dialog, Icon, Stepper, type PlayerInfo } from "@bored/ui";
import { faBullhorn, faCheck, faHandHoldingHand, faRightLeft, faTrash, faWarehouse } from "@fortawesome/free-solid-svg-icons";
import { useState, type ReactNode } from "react";
import { GOOD_LOOK, NAMES, CARD_LOOK } from "./look.js";
import { GOODS, type Good } from "./map.js";
import { countGoods, covers, emptyBag, rateOf, type Action, type Bag, type View } from "./rules.js";
import { goodsText, listGoods, only } from "./words.js";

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
      {NAMES[good]} <small className="bg-muted">{children}</small>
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

/** One place to trade with the others and with the supply. */
export function TradeDialog({ view, me, start, actor, act, onClose }: {
  view: View; me: string; start: Swap; actor: PlayerInfo; act: (action: Action) => Promise<boolean>; onClose: () => void;
}) {
  const [swap, setSwap] = useState(start);
  const mine = view.seats[me]!.goods!;
  const { give, want } = split(swap);
  const some = countGoods(give) + countGoods(want) > 0;
  const acting = view.actor === me;
  const withOthers = view.actor === view.turn;
  const rates = Object.fromEntries(GOODS.map((good) => [good, rateOf(view, me, good)])) as Bag;
  const whole = GOODS.every((good) => give[good] % rates[good] === 0);
  const swaps = GOODS.reduce((sum, good) => sum + give[good] / rates[good], 0);
  const supply = acting && some && whole && swaps > 0 && swaps === countGoods(want) && covers(view.supply, want);
  const swapAll = async () => {
    onClose();
    const gives = GOODS.flatMap((good) => Array.from({ length: give[good] / rates[good] }, () => good));
    for (const [i, take] of listGoods(want).entries()) if (!(await act({ type: "market", give: gives[i]!, take }))) return;
  };
  const sum = !some
    ? "Use − for what you give, and + for what you want."
    : countGoods(give) === 0
      ? `You ask for ${goodsText(want)}, and give nothing now. Maybe you owe them a favour.`
      : countGoods(want) === 0 ? `You give away ${goodsText(give)}. Maybe they owe you a favour.` : `You give ${goodsText(give)} for ${goodsText(want)}.`;
  return (
    <Dialog title={acting ? "Trade" : `A deal for ${actor.name}`} onClose={onClose}>
      <div style={{ display: "grid", gap: "0.45rem" }}>
        {GOODS.map((good) => (
          <div key={good} style={ROW}>
            <GoodName good={good}>
              you have {mine[good]}
              {acting && `, ${rates[good]}:1`}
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
        {withOthers && (
          <Button
            kind="primary"
            icon={acting ? faBullhorn : faHandHoldingHand}
            disabled={!some}
            onClick={() => {
              onClose();
              void act({ type: acting ? "offer" : "propose", give, want });
            }}
          >
            {acting ? "Ask everyone" : "Propose"}
          </Button>
        )}
        {acting && (
          <Button icon={faWarehouse} disabled={!supply} onClick={() => void swapAll()}>
            Swap with the supply
          </Button>
        )}
      </div>
      {acting && (
        <p className="bg-muted" style={PLAIN}>
          The supply takes as many as the number beside each good for one of another. Villages at a harbour make that cheaper.
          {!withOthers && " In this half of the turn, you cannot trade with the others."}
        </p>
      )}
    </Dialog>
  );
}

/** What everyone says to an offer, with the deals that can be closed. */
export function AnswersDialog({ view, player, act, onClose }: { view: View; player: (id: string) => PlayerInfo; act: (action: Action) => Promise<boolean>; onClose: () => void }) {
  const mine = view.seats[view.actor]!.goods ?? emptyBag();
  return (
    <Dialog title="Answers" onClose={onClose}>
      {view.offer && (
        <p style={PLAIN}>
          You offer <Swapped give={view.offer.give} want={view.offer.want} />
        </p>
      )}
      {view.order
        .filter((id) => id !== view.actor)
        .map((id) => {
          const reply = view.replies[id];
          const able = reply?.kind === "yes" || (reply?.kind === "deal" && covers(mine, reply.want));
          return (
            <div key={id} style={{ ...ROW, minHeight: "2.75rem" }}>
              <span>
                <strong style={{ color: player(id).color }}>{player(id).name}</strong>{" "}
                {!reply ? (view.offer ? "is thinking" : "has nothing to say") : reply.kind === "yes" ? "says yes" : reply.kind === "no" ? "says no" : (
                  <>
                    gives <Swapped give={reply.give} want={reply.want} />
                  </>
                )}
              </span>
              {reply && reply.kind !== "no" && (
                <Button
                  small
                  kind="primary"
                  icon={faRightLeft}
                  disabled={!able}
                  onClick={() => {
                    onClose();
                    void act({ type: "trade", with: id, reply: reply.id });
                  }}
                >
                  Trade
                </Button>
              )}
            </div>
          );
        })}
    </Dialog>
  );
}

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
