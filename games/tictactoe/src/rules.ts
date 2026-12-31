import { defineGame, RuleError, type PlayerId } from "@bored/engine";
import { z } from "zod";

const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

interface State {
  players: PlayerId[];
  cells: (PlayerId | null)[];
  turn: number;
  last: number | null;
}

const winningLine = (cells: State["cells"]) =>
  LINES.find(([a, b, c]) => cells[a!] && cells[a!] === cells[b!] && cells[a!] === cells[c!]) ?? null;

export const tictactoe = defineGame({
  id: "tictactoe",
  name: "Tic-tac-toe",
  minPlayers: 2,
  maxPlayers: 2,
  saveVersion: 2,
  defaultConfig: {},
  config: z.object({}),
  action: z.object({ cell: z.number().int().min(0).max(8) }),

  setup: ({ players, random }): State => ({
    players: random.shuffle(players),
    cells: Array(9).fill(null),
    turn: 0,
    last: null,
  }),
  activePlayers: (state) => [state.players[state.turn % 2]!],
  act: (state, player, { cell }) => {
    if (state.cells[cell]) throw new RuleError("That square is taken");
    state.cells[cell] = player;
    state.last = cell;
    ++state.turn;
  },
  onSkip: (state) => void ++state.turn,
  view: ({ players, cells, last }) => ({ cells, last, first: players[0]!, line: winningLine(cells) }),
  result: ({ cells }) => {
    const line = winningLine(cells);
    if (line) return { winners: [cells[line[0]!]!] };
    return cells.every(Boolean) ? { winners: [], reason: "The board is full" } : null;
  },
});

export type View = ReturnType<typeof tictactoe.view>;
export type Action = ReturnType<typeof tictactoe.action.parse>;
