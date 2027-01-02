import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons";
import type { ReactNode } from "react";
import { playSound } from "../sound.js";
import { Icon } from "./icon.js";
import { withNames } from "./players.js";

export interface TabsProps<T extends string> {
  label: string;
  tabs: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

/** Switches between a few pages of one dialog or board. */
export function Tabs<T extends string>({ label, tabs, value, onChange }: TabsProps<T>) {
  return (
    <div className="bg-tabs" role="group" aria-label={label}>
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          aria-pressed={tab.value === value}
          onClick={() => {
            playSound("click");
            onChange(tab.value);
          }}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export interface ToggleChipsProps<T extends string> {
  label: string;
  options: { value: T; label: string }[];
  values: T[];
  disabled?: boolean;
  /** For names and other words, instead of a letter or a number. */
  wide?: boolean;
  onChange: (values: T[]) => void;
}

/** Turns any number of short options on or off, all in view at once. The last one cannot be turned off. */
export function ToggleChips<T extends string>({ label, options, values, disabled, wide, onChange }: ToggleChipsProps<T>) {
  return (
    <div className={wide ? "bg-chips bg-chips-wide" : "bg-chips"} role="group" aria-label={label}>
      {options.map((option) => {
        const on = values.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            disabled={disabled || (on && values.length === 1)}
            onClick={() => {
              playSound("pick");
              onChange(options.map((o) => o.value).filter((v) => (v === option.value ? !on : values.includes(v))));
            }}
          >
            {withNames(option.label)}
          </button>
        );
      })}
    </div>
  );
}

export interface SearchBoxProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

/** A search field with its label inside, for tight spaces. */
export function SearchBox({ label, value, onChange }: SearchBoxProps) {
  return (
    <span className="bg-search">
      <Icon icon={faMagnifyingGlass} />
      <input type="search" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} />
    </span>
  );
}

export interface CycleState<S extends string> {
  value: S;
  /** What it means, such as "Always". Also explained above the list. */
  label: string;
  icon: IconDefinition;
  color: string;
}

export interface CycleListProps<S extends string> {
  /** Pressing an item moves it to the next of these. */
  states: CycleState<S>[];
  items: {
    id: string;
    label: string;
    /** Shown after the label, such as tags or a count. */
    extra?: ReactNode;
    number: number;
    state: S;
    /** Has no effect right now, so it is greyed out. */
    faded?: boolean;
  }[];
  disabled?: boolean;
  onChange: (id: string, state: S) => void;
}

/** A long numbered list where pressing each item goes through a few states, such as on, off and never. */
export function CycleList<S extends string>({ states, items, disabled, onChange }: CycleListProps<S>) {
  return (
    <ol className="bg-cycle bg-fill">
      {items.map(({ id, label, extra, number, state, faded }) => {
        const index = states.findIndex((s) => s.value === state);
        const now = states[index]!;
        return (
          <li key={id}>
            <button
              type="button"
              disabled={disabled}
              className={faded ? "bg-cycle-faded" : ""}
              aria-label={`${label}: ${now.label}`}
              onClick={() => {
                playSound("pick");
                onChange(id, states[(index + 1) % states.length]!.value);
              }}
            >
              <CycleMark state={now} />
              <span className="bg-cycle-number">{number}</span>
              <span className="bg-cycle-text">
                {label} {extra}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** The circle that shows an item's state. */
export function CycleMark<S extends string>({ state }: { state: CycleState<S> }) {
  return (
    <span className="bg-cycle-mark" style={{ color: state.color }}>
      <Icon icon={state.icon} />
    </span>
  );
}
