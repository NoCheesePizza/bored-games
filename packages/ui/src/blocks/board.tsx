import type { CSSProperties, ReactNode } from "react";
import { playSound } from "../sound.js";

/** Keeps its children in the largest box of one shape that fits. `shape` is width divided by height. */
export function FitBoard({ shape = 1, children }: { shape?: number; children: ReactNode }) {
  return (
    <div className="bg-fit-area">
      <div className="bg-fit" style={{ "--shape": shape } as CSSProperties}>
        {children}
      </div>
    </div>
  );
}

export interface GridProps {
  rows: number;
  columns: number;
  /** Draw what is inside a cell. In CSS, `cqmin` units are relative to the cell. */
  renderCell: (index: number) => ReactNode;
  /** Describe a cell for screen readers. */
  label: (index: number) => string;
  onPick?: (index: number) => void;
  canPick?: (index: number) => boolean;
  /** Draw attention to a cell, such as the last move. */
  isMarked?: (index: number) => boolean;
  gap?: string;
}

/** A board of square cells, counted from the top left, row by row. */
export function Grid({ rows, columns, renderCell, label, onPick, canPick, isMarked, gap = "2%" }: GridProps) {
  return (
    <FitBoard shape={columns / rows}>
      <div
        className="bg-grid"
        style={
          {
            "--grid-gap": gap,
            gridTemplate: `repeat(${rows}, minmax(0, 1fr)) / repeat(${columns}, minmax(0, 1fr))`,
          } as CSSProperties
        }
      >
        {Array.from({ length: rows * columns }, (_, index) => (
          <button
            key={index}
            type="button"
            className={`bg-cell ${isMarked?.(index) ? "bg-cell-marked" : ""}`}
            aria-label={label(index)}
            disabled={!onPick || canPick?.(index) === false}
            onClick={() => {
              playSound("place");
              onPick?.(index);
            }}
          >
            {renderCell(index)}
          </button>
        ))}
      </div>
    </FitBoard>
  );
}
