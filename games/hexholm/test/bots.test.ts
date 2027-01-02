import { decide, GameSession, seededRandom } from "@bored/engine";
import { expect, it } from "vitest";
import { hexholmWithBots as game } from "../src/bots.js";
import { GOODS } from "../src/map.js";
import { emptyBag, type Action, type Bag, type View } from "../src/rules.js";
import { level, play } from "./play.js";

it("does better on hard than on easy", () => {
  let won = 0;
  // Each seat in turn, and an even share would be 6 of 24.
  for (let seed = 0; seed < 24; ++seed) won += Number(play(Array.from({ length: 4 }, (_, i) => (i === seed % 4 ? "hard" : "easy")), seed).winner === seed % 4);
  expect(won).toBeGreaterThan(9);
}, 180_000);

it("always takes a gift", () => {
  const session = new GameSession(game, { players: ["a", "b", "c"], config: { goal: 10 }, random: seededRandom(3) });
  const view = () => session.snapshot(null).view as View;
  const move = (me: string) => session.act(me, decide(level("easy"), { me, view: session.snapshot(me).view as View, config: { goal: 10 }, random: seededRandom(1) }));
  while (view().phase.name !== "build") move(session.snapshot(null).active[0]!);
  const me = view().actor;
  const mine = (session.snapshot(me).view as View).seats[me]!.goods!;
  const good = GOODS.find((name) => mine[name] > 0)!;
  session.act(me, { type: "offer", to: null, give: { ...emptyBag(), [good]: 1 }, want: emptyBag() });
  for (const other of view().order.filter((id) => id !== me)) {
    for (const { id } of game.bots!) {
      const answer = decide(level(id), { me: other, view: session.snapshot(other).view as View, config: { goal: 10 }, random: seededRandom(1) });
      expect(answer).toMatchObject({ type: "answer", yes: true });
    }
  }
});

/** Everyone has villages, and it is somebody's turn to build. */
function building(seed: number) {
  const session = new GameSession(game, { players: ["a", "b", "c", "d"], config: { goal: 10 }, random: seededRandom(seed) });
  const view = (me: string | null = null) => session.snapshot(me).view as View;
  const choose = (me: string, people: string[], id = "hard") => decide(level(id), { me, view: view(me), config: { goal: 10 }, random: seededRandom(1), people }) as Action | null;
  for (let i = 0; view().phase.name !== "build" || view().rolls < 12; ++i) {
    const me = session.snapshot(null).active[i % session.snapshot(null).active.length]!;
    const action = choose(me, []);
    if (action) session.act(me, action);
  }
  const { actor, order } = view();
  return { session, view, choose, actor, others: order.filter((id) => id !== actor) };
}
const some = (goods: Partial<Bag>): Bag => ({ ...emptyBag(), ...goods });

it("says something to every offer of a person, in anyone's turn, and only once", () => {
  const said = new Set<string>();
  for (let seed = 1; seed <= 8; ++seed) {
    const { session, view, choose, actor, others } = building(seed);
    for (const maker of [actor, others[0]!]) {
      for (const good of GOODS) {
        session.act(maker, { type: "idea", to: null, give: emptyBag(), want: some({ [good]: 1 }) });
        for (const id of ["easy", "medium", "hard"]) {
          for (const me of view().order.filter((each) => each !== maker)) {
            const reply = choose(me, [maker], id);
            if (view().ideas[maker]!.replies[me]) expect(reply?.type).not.toBe("reply");
            else {
              expect(reply).toMatchObject({ type: "reply", to: maker });
              session.act(me, reply);
              said.add(view().ideas[maker]!.replies[me]!.kind);
            }
          }
        }
      }
    }
  }
  expect([...said].sort()).toEqual(["ask", "deal", "no"]);
});

it("leaves offers of other bots alone", () => {
  const { session, view, choose, actor, others } = building(2);
  session.act(actor, { type: "idea", to: null, give: emptyBag(), want: some({ wool: 1 }) });
  for (const me of others) expect(choose(me, [])?.type).not.toBe("reply");
  expect(view().ideas[actor]!.replies).toEqual({});
});

it("waits while a person works on a deal, but still answers them", () => {
  const { session, choose, actor, others } = building(3);
  const [person] = others;
  session.act(person!, { type: "prepare", busy: true });
  expect(choose(actor, [person!])).toBeNull();
  session.act(person!, { type: "idea", to: [actor], give: emptyBag(), want: some({ timber: 1 }) });
  expect(choose(actor, [person!])).toMatchObject({ type: "reply", to: person });
  session.act(person!, { type: "prepare", busy: false });
  session.act(person!, { type: "drop" });
  expect(choose(actor, [person!])).not.toBeNull();
});

it("takes or turns down whatever a person proposes in its turn", () => {
  const ends = new Set<string>();
  for (let seed = 1; seed <= 20; ++seed) {
    const { session, view, choose, actor, others } = building(seed);
    const person = others[0]!;
    const mine = view(person).seats[person]!.goods!;
    const give = GOODS.find((good) => mine[good] > 0);
    const want = GOODS.find((good) => good !== give && view(actor).seats[actor]!.goods![good] > 0);
    if (!give || !want || view().offer) continue;
    session.act(person, { type: "propose", give: some({ [give]: 1 }), want: some({ [want]: 1 }) });
    for (let i = 0; i < 12 && view().replies[person]?.kind === "deal"; ++i) {
      const action = choose(actor, [person]);
      if (!action) break;
      ends.add(action.type);
      session.act(actor, action);
    }
    expect(view().replies[person]?.kind).not.toBe("deal");
  }
  expect([...ends]).toEqual(expect.arrayContaining(["trade", "refuse"]));
});

it("only trades with whoever has the turn, in whole games with talk", () => {
  // The rules refuse anything else, so this would throw.
  for (let seed = 50; seed < 54; ++seed) expect([...play(["hard", "hard", "medium", "hard"], seed).actions]).toEqual(expect.arrayContaining(["idea", "reply", "propose", "offer", "trade"]));
}, 180_000);

it("answers at once when it has to hurry", () => {
  const session = new GameSession(game, { players: ["a", "b", "c"], config: { goal: 10 }, random: seededRandom(1) });
  while ((session.snapshot(null).view as View).phase.name === "start") session.act(session.snapshot(null).active[0]!, { type: "roll" });
  const me = session.snapshot(null).active[0]!;
  const thinking = level("hard").choose({ me, view: session.snapshot(me).view as View, config: { goal: 10 }, random: seededRandom(1), hurry: true });
  let steps = 0;
  let step = thinking.next();
  while (!step.done) {
    step = thinking.next();
    ++steps;
  }
  expect(steps).toBeLessThan(15);
  session.act(me, step.value);
});
