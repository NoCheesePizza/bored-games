import { faHashtag } from "@fortawesome/free-solid-svg-icons";
import { defineGameUI, Grid, type BoardProps } from "@bored/ui";
import type { Action, View } from "./rules.js";

function Board({ view, canAct, act, player }: BoardProps<View, Action>) {
  const mark = (index: number) => {
    const owner = view.cells[index];
    return owner ? (owner === view.first ? "X" : "O") : null;
  };
  return (
    <Grid
      rows={3}
      columns={3}
      label={(i) => `Row ${Math.floor(i / 3) + 1}, column ${(i % 3) + 1}: ${mark(i) ?? "empty"}`}
      renderCell={(i) =>
        mark(i) && (
          <span style={{ fontSize: "75cqmin", lineHeight: 1, fontWeight: 800, color: player(view.cells[i]!).color }}>
            {mark(i)}
          </span>
        )
      }
      canPick={(i) => canAct && !view.cells[i]}
      onPick={(cell) => void act({ cell })}
      isMarked={(i) => (view.line ? view.line.includes(i) : view.last === i)}
    />
  );
}

export const tictactoeUI = defineGameUI<View, Action, object>({
  id: "tictactoe",
  cover: new URL("./cover.webp", import.meta.url).href,
  icon: faHashtag,
  Board,
  howToPlay: <p>Take turns marking a square. Get three in a row, in any direction, to win.</p>,
});
