import { defineWalkthrough, type Chapter } from "@bored/engine";
import { thegang, type Action, type View } from "./rules.js";

const ROBIN = "practice-robin";
const KIM = "practice-kim";

type State = ReturnType<typeof thegang.setup>;

/** Puts exactly these cards in the pockets and on top of the deck, soonest first. */
function deal(state: State, me: string, mine: string[], robins: string[], kims: string[], next: string[]): void {
  const used = [...mine, ...robins, ...kims, ...next];
  const rest = [...state.deck, ...Object.values(state.pockets).flat()].filter((id) => !used.includes(id));
  state.order = [me, ROBIN, KIM];
  state.pockets = { [me]: mine, [ROBIN]: robins, [KIM]: kims };
  state.deck = [...rest, ...next.toReversed()];
}

const take = (stars: number): Action => ({ type: "take", stars });
const ready: Action = { type: "ready", ready: true };
const both = (robin: Action, kim: Action) => [{ player: ROBIN, action: robin }, { player: KIM, action: kim }];

export const walkthrough = defineWalkthrough({
  rules: thegang,
  others: [{ id: ROBIN, name: "Robin" }, { id: KIM, name: "Kim" }],
  chapters: (me): Chapter<State, Action, View>[] => [
    {
      title: "Taking chips",
      prepare: (state) => deal(state, me, ["h13", "d13"], ["c7", "s2"], ["s14", "h10"], ["c4", "d9", "s12", "h6", "s3"]),
      lessons: [
        {
          title: "Your goal",
          text: "You win or lose together. Get 3 gold bars before 3 alarms go off. For each bar, line up your poker hands from weak to strong, without saying what you have.",
        },
        {
          title: "Your pocket cards",
          text: "Only you can see these two. You may talk about chips as much as you like, but never about your cards. And two kings are a very good start!",
          focus: ["h13", "d13"],
        },
        {
          title: "Take a chip",
          text: "More stars mean a better hand. Kim thinks theirs is the best, but it can hardly beat your kings. You can take any chip from anyone, so tap Kim's 3, or drag it to your place.",
          first: both(take(1), take(3)),
          focus: ["chip-1-3", "mine"],
          moves: [take(3)],
          hint: "With two kings, you want the chip with 3 stars",
        },
        {
          title: "Everyone agrees",
          text: "Kim takes the 2 instead. Chips can change hands until all of you have one and are ready. You are happy with this, so press Ready.",
          first: [{ player: KIM, action: take(2) }, { player: ROBIN, action: ready }, { player: KIM, action: ready }],
          moves: [ready],
          hint: "Keep your 3 and press Ready",
        },
        {
          title: "Shared cards",
          text: "These belong to everyone. Your hand is the best five of these and your own two. Nobody can see a better pair than your kings here, so take the yellow 3.",
          first: both(take(1), take(2)),
          focus: ["chip-2-3", "mine"],
          moves: [take(3)],
          hint: "Your kings still look best. Take the 3",
        },
        {
          title: "Old chips stay",
          text: "The white chips stay where they are. They tell you how sure everyone was before, which will be useful soon. Press Ready.",
          first: both(ready, ready),
          focus: ["chip-1-1", "chip-1-2", "chip-1-3"],
          moves: [ready],
          hint: "Keep your 3 and press Ready",
        },
      ],
    },
    {
      title: "The showdown",
      prepare: (state) => {
        deal(state, me, ["h13", "d13"], ["c5", "c7"], ["s14", "h10"], []);
        state.shared = ["c4", "d9", "s12", "h6", "s8"];
        state.deck = state.deck.filter((id) => !state.shared.includes(id));
        state.round = 4;
        for (const round of [0, 1, 2]) state.chips[round] = [ROBIN, KIM, me];
      },
      lessons: [
        {
          title: "Read the chips",
          text: "Robin always had 1 star, but takes the red 3 now that the 8 is out. With 4, 6 and 8 on the table, they may have a straight. That beats a pair, so trust them and take the 2.",
          first: both(take(3), take(1)),
          focus: ["chip-4-2", "mine"],
          moves: [take(2)],
          hint: "Robin must have a good reason. Take the 2",
        },
        {
          title: "Only red counts",
          text: "This is the last round, and only the red chips decide whether the heist works. Press Ready.",
          first: both(ready, ready),
          moves: [ready],
          hint: "Keep your 2 and press Ready",
        },
        {
          title: "Show your hand",
          text: "Hands are shown from the fewest red stars to the most, and each has to be at least as good as the one before. Kim only has an ace. Your kings beat that, so show them.",
          first: [{ player: KIM, action: { type: "reveal" } }],
          moves: [{ type: "reveal" }],
        },
        {
          title: "You got the gold!",
          text: "Robin's straight is best, so all three were in order. The vault opens a little, and with three gold bars you win. One hand out of order, and an alarm would have gone off instead.",
          first: [{ player: ROBIN, action: { type: "reveal" } }],
        },
      ],
    },
    {
      title: "Harder heists",
      prepare: (state) => {
        deal(state, me, ["s9", "d2"], ["c7", "s3"], ["s13", "h10"], ["h9", "c4", "d8", "s12", "h6", "s5"]);
        Object.assign(state, { mode: "professional", heist: 2, alarms: 1, permanent: 2, specialist: 5 } satisfies Partial<State>);
      },
      lessons: [
        {
          title: "Cards that change things",
          text: "Above the Basic difficulty, a heist that works makes the next one harder with a challenge. One that fails brings a specialist to help. Tap these cards whenever you want to read them.",
          focus: ["challenge 2", "specialist 5"],
        },
        {
          title: "Use a specialist",
          text: "The Hacker lets one of you draw a card and then discard one. Decide together who needs it most. Your cards are poor, so press Hacker, and then I will do it.",
          focus: ["specialist 5"],
          moves: [{ type: "use" }],
          hint: "Use the Hacker first",
        },
        {
          title: "Keep the best",
          text: "You drew another 9, so now you have a pair. Throw the 2 away: drag it to the glowing spot, or tap it and then press the button.",
          focus: ["d2", "discard"],
          moves: [{ type: "giveUp", card: "d2" }],
          hint: "Keep the two 9s and discard the 2",
        },
        {
          title: "A challenge",
          text: "Noise Sensors make the 1-star chip dark. Robin took it, and has to keep it this round, so be careful with dark chips. Your pair looks best, so take the 3.",
          first: both(take(1), take(2)),
          focus: ["challenge 2", "chip-1-3", "mine"],
          moves: [take(3)],
          hint: "With a pair of 9s, take the 3",
        },
        {
          title: "You are ready",
          text: "The button Hands shows what beats what. Talk about chips, watch what the others take, and never tell anyone your cards. Good luck with your first vault!",
        },
      ],
    },
  ],
});
