import { defineWalkthrough, type Chapter } from "@bored/engine";
import { problem, type Sheet } from "./answers.js";
import { scattergories, type Action, type View } from "./rules.js";

type State = ReturnType<typeof scattergories.setup>;

const ROBIN = "practice-robin";
const SAM = "practice-sam";

const sheet: Sheet = { task: "starts", letter: "S", questions: ["An animal", "Something cold", "Something in a kitchen"] };
const inside: Sheet = { task: "inside", letter: "A", questions: ["A fruit", "An animal"] };

/** Once the player has written a good answer and gone on to something else. */
const answered = (question: number, on = sheet) => ({
  focus: [`question ${question}`],
  allow: (action: Action) => action.type === "write",
  until: ({ answers }: View, action: Action) =>
    action.type === "write" && action.editing !== question && !!answers[question] && !problem(on, answers, question),
});
const write = (question: number, text: string) => (): Action[] => [{ type: "write", answers: { [question]: text }, editing: null, done: false }];

export const walkthrough = defineWalkthrough({
  rules: scattergories,
  others: [{ id: ROBIN, name: "Robin" }, { id: SAM, name: "Sam" }],
  // What is being typed is sent all the time, whatever the lesson is about.
  anytime: (action) => action.type === "write",
  chapters: (me): Chapter<State, Action, View>[] => [
    {
      title: "Writing answers",
      prepare: (state) => {
        state.sheet = sheet;
        state.answers = { [ROBIN]: ["Salmon", "Snow", ""], [SAM]: ["Sofa", "", ""] };
      },
      lessons: [
        {
          title: "One letter, many questions",
          text: "Everyone gets the same questions and the same letter. Here every answer must start with S. Type an animal that starts with S, then press Enter or tap the next line.",
          ...answered(0),
          example: write(0, "Snake"),
        },
        {
          title: "Be quick",
          text: "In a real game there is a time limit, so skip a question if you are stuck. Now write something cold that starts with S. You cannot use the same answer twice.",
          ...answered(1),
          example: write(1, "Snow"),
        },
      ],
    },
    {
      title: "The other rule",
      prepare: (state) => {
        state.sheet = inside;
        state.answers = { [ROBIN]: ["Pear", ""], [SAM]: ["Grape", "Cat"] };
      },
      lessons: [
        {
          title: "Not at the start",
          text: "Some rounds, like your first real one, have another rule: answers must contain the letter, but not start with it. The top of the sheet says which. Write a fruit with an A in it, not an apple.",
          ...answered(0, inside),
          example: write(0, "Banana"),
        },
        {
          title: "Time is up",
          text: "Everyone stops when the time runs out. Until then, you can change your answers. One in red breaks a rule and will not count. The dots next to each name show which questions they have filled in.",
        },
      ],
    },
    {
      title: "Voting",
      prepare: (state) => {
        state.sheet = { ...sheet, questions: sheet.questions.slice(0, 2) };
        state.phase = "vote";
        state.entries = [
          [
            { team: me, text: "Snake", votes: { [ROBIN]: 2, [SAM]: 1 } },
            { team: ROBIN, text: "Salmon", votes: { [SAM]: 1 } },
            { team: SAM, text: "Sofa", votes: { [ROBIN]: -1 } },
          ],
          [
            { team: me, text: "Snow", votes: { [ROBIN]: 1, [SAM]: 1 } },
            { team: ROBIN, text: "Snow", votes: { [SAM]: 1 } },
            { team: SAM, text: "Soup", votes: { [ROBIN]: -2 } },
          ],
        ];
      },
      lessons: [
        {
          title: "Do you agree?",
          text: "You all vote on each other's answers, from -2 to +2. A salmon is an animal, so give Robin a +1 or +2.",
          focus: ["entry 1"],
          allow: (action) => action.type === "vote" && action.entry === 1 && action.vote > 0,
          example: () => [{ type: "vote", question: 0, entry: 1, vote: 2 }],
          hint: "Start with Salmon, and give it +1 or +2",
        },
        {
          title: "Nice try, Sam",
          text: "A sofa is no animal, however much it may look like one. Vote it down with a -1 or -2.",
          focus: ["entry 2"],
          allow: (action) => action.type === "vote" && action.entry === 2 && action.vote < 0,
          example: () => [{ type: "vote", question: 0, entry: 2, vote: -1 }],
          hint: "Vote Sofa down, with -1 or -2",
        },
        {
          title: "Who gets a point?",
          text: "An answer earns one point if its votes add up to more than 0, as shown next to it. You can change your votes until the host goes on. This time that is you, so press Next.",
          focus: ["next"],
          moves: [{ type: "next", question: 0 }],
          hint: "You can still change your votes in a real game, but press Next now",
        },
        {
          title: "You decide together",
          text: "Robin had the same answer as you. Whether that counts is up to your group, and so is anything else you can argue about. Vote on both of their answers as you like.",
          focus: ["entry 1", "entry 2"],
          allow: (action) => action.type === "vote" && action.question === 1,
          until: ({ entries }) => entries.every((entry) => entry.mine || entry.myVote !== null),
          example: () => [1, 2].map((entry) => ({ type: "vote" as const, question: 1, entry, vote: entry === 1 ? 1 : -1 })),
          hint: "Vote on the other two answers first",
        },
        {
          title: "That is all",
          text: "Whoever has the most points after the last question wins. Argue nicely, and good luck!",
        },
      ],
    },
  ],
});
