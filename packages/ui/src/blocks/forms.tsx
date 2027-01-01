import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { faCheck, faMinus, faPlus } from "@fortawesome/free-solid-svg-icons";
import { playSound } from "../sound.js";
import { Button } from "./basics.js";
import { TurnOver } from "./effects.js";
import { Icon } from "./icon.js";

export interface SegmentedProps<T extends string | number> {
  /** Read out by screen readers. */
  label: string;
  options: { value: T; label: string; color?: string }[];
  value: T | null;
  disabled?: boolean;
  onChange: (value: T) => void;
}

/** Picks one of a few short options, such as a vote. */
export function Segmented<T extends string | number>({ label, options, value, disabled, onChange }: SegmentedProps<T>) {
  const name = useRef(`segmented-${Math.random()}`).current;
  const chosen = options.findIndex((option) => option.value === value);
  return (
    <span className="bg-segments" role="radiogroup" aria-label={label}>
      {/* Slides from the old choice to the new one. */}
      {chosen >= 0 && (
        <i style={{ width: `${100 / options.length}%`, translate: `${chosen * 100}%`, ...(options[chosen]!.color && { background: options[chosen]!.color }) }} />
      )}
      {options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            disabled={disabled}
            onChange={() => {
              playSound("pick");
              onChange(option.value);
            }}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </span>
  );
}

/** A whole number with a button on either side, such as how many of something to trade. */
export function Stepper({ label, value, least, most, show = String, onChange }: {
  /** What is being counted, for the names of the buttons. */
  label: string;
  value: number;
  least: number;
  most: number;
  /** How to write the number. */
  show?: (value: number) => ReactNode;
  onChange: (value: number) => void;
}) {
  return (
    <span className="bg-stepper" role="group" aria-label={label}>
      <Button small iconOnly icon={faMinus} disabled={value <= least} onClick={() => onChange(value - 1)}>
        {`Less ${label}`}
      </Button>
      <output>{show(value)}</output>
      <Button small iconOnly icon={faPlus} disabled={value >= most} onClick={() => onChange(value + 1)}>
        {`More ${label}`}
      </Button>
    </span>
  );
}

export interface AnswerListProps {
  questions: string[];
  answers: string[];
  /** Why an answer does not count, or null if it does or is empty. */
  problem?: (index: number) => string | null;
  disabled?: boolean;
  /** Who else is on a question right now, which stops it being changed here. */
  takenBy?: (index: number) => ReactNode;
  onChange: (index: number, answer: string) => void;
  /** Called with the question being answered, or null after leaving it. */
  onEditing?: (index: number | null) => void;
}

/** Quick, as everyone wants to start writing. */
const QUESTION_PACE = 0.08;

/** A sheet of numbered questions to type answers to, which turn over one after another at first. Enter jumps to the next one that needs an answer. */
export function AnswerList({ questions, answers, problem, disabled, takenBy, onChange, onEditing }: AnswerListProps) {
  const list = useRef<HTMLOListElement>(null);
  /** The one being typed in, and the one left last. Nobody needs to hear that half a word is wrong. */
  const [at, setAt] = useState<number | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const goTo = (index: number) => {
    const count = questions.length;
    list.current!.querySelectorAll("input")[(index + count) % count]!.focus();
  };
  /** The nearest question in this direction that nobody else is on. */
  const step = (from: number, by: number) => {
    let index = from + by;
    while (index !== from && takenBy?.((index + questions.length) % questions.length)) {
      index = (index + by + questions.length) % questions.length;
    }
    return index;
  };
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown") goTo(step(index, 1));
    else if (event.key === "ArrowUp") goTo(step(index, -1));
    else if (event.key === "Enter") {
      const after = questions.map((_, i) => (index + 1 + i) % questions.length);
      goTo(after.find((i) => i !== index && !takenBy?.(i) && (!answers[i]?.trim() || problem?.(i))) ?? step(index, 1));
    } else return;
    event.preventDefault();
  };
  return (
    <ol className="bg-answers" ref={list}>
      {questions.map((question, index) => {
        const answer = answers[index] ?? "";
        const wrong = problem?.(index) ?? null;
        const taken = takenBy?.(index);
        const state = taken ? "bg-answer-taken" : wrong ? "bg-answer-wrong" : answer.trim() ? "bg-answer-good" : "";
        return (
          <TurnOver key={index} order={index} pace={QUESTION_PACE} className={`${state} ${left === index && at !== index ? "bg-answer-left" : ""}`} data-lesson={`question ${index}`}>
            <label>
              <span className="bg-answer-question">
                <b>{index + 1}</b> {question}
              </span>
              <input
                value={answer}
                maxLength={200}
                disabled={disabled || !!taken}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                aria-invalid={wrong !== null}
                onKeyDown={(event) => onKeyDown(event, index)}
                onChange={(event) => onChange(index, event.target.value)}
                onFocus={() => {
                  setAt(index);
                  onEditing?.(index);
                }}
                onBlur={() => {
                  setAt(null);
                  setLeft(index);
                  onEditing?.(null);
                }}
              />
              {state === "bg-answer-good" && at !== index && (
                <span className="bg-answer-tick">
                  <Icon icon={faCheck} />
                </span>
              )}
              <small>{taken || wrong}</small>
            </label>
          </TurnOver>
        );
      })}
    </ol>
  );
}

/**
 * Sends what a player is working on every so often, so it survives a crash or running out of time.
 * Returns a function that sends the latest right away.
 */
export function useDraft<T>(value: T, send: (value: T) => Promise<unknown>, everyMs = 700): () => void {
  const json = JSON.stringify(value);
  const draft = useRef({ value, json, send, sent: json, timer: undefined as number | undefined });
  Object.assign(draft.current, { value, json, send });

  const save = async () => {
    const d = draft.current;
    window.clearTimeout(d.timer);
    d.timer = undefined;
    if (d.json === d.sent) return;
    const sending = d.json;
    d.sent = sending;
    const worked = await d.send(d.value);
    if (worked === false && d.sent === sending) d.sent = "";
  };
  // Returns nothing, so it is safe to use directly as an effect.
  const flush = useCallback(() => void save(), []);

  useEffect(() => {
    const d = draft.current;
    if (d.json !== d.sent) d.timer ??= window.setTimeout(flush, everyMs);
  }, [json]);
  // The last few letters, if the screen changes first.
  useEffect(() => flush, []);
  return flush;
}

export interface AnswerChanges {
  /** Only the answers that changed, by question. */
  answers: Record<number, string>;
  /** The question being answered, so that teammates can keep off it. */
  editing: number | null;
  /** Nothing more is coming. */
  done: boolean;
}

export interface AnswerSheetOptions {
  /** The latest from the game, including what teammates wrote. */
  answers: string[];
  /** Whether someone else is on this question. */
  isTaken?: (index: number) => boolean;
  done: boolean;
  /** Changing this sends everything at once, for example when time runs out. */
  phase: string;
  /** Resolves to false if the changes were not accepted. */
  send: (changes: AnswerChanges) => Promise<boolean>;
}

/** Someone who stops typing for this long lets their teammates have the question. */
const IDLE_MS = 20_000;

/**
 * Keeps an `AnswerList` in step with the game, for one player or for teammates who fill it in together.
 * Shows what is typed right away and sends it soon after. Spread the result on an `AnswerList`.
 */
export function useAnswerSheet({ answers, isTaken, done, phase, send }: AnswerSheetOptions) {
  /** What was typed here and has not come back from the game yet. */
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [editing, setEditing] = useState<number | null>(null);
  const mine = Object.fromEntries(Object.entries(typed).filter(([index]) => !isTaken?.(Number(index))));
  const current = editing !== null && !done && !isTaken?.(editing) ? editing : null;
  const latest = useRef(current);
  latest.current = current;
  const status = useRef("");

  const flush = useDraft({ answers: mine, editing: current, done, phase }, async (draft) => {
    const { phase, ...changes } = draft;
    const now = JSON.stringify([changes.editing, changes.done, phase]);
    if (now === status.current && Object.keys(changes.answers).length === 0) return true;
    status.current = now;
    const worked = await send(changes);
    if (worked) {
      setTyped((typed) =>
        Object.fromEntries(
          Object.entries(typed).filter(([i, text]) => changes.answers[Number(i)] !== text || Number(i) === latest.current),
        ),
      );
    } else status.current = "";
    return worked;
  });
  useEffect(flush, [current, done, phase]);

  // Someone else got there first, so what they write is what counts.
  const lost = Object.keys(typed).length > Object.keys(mine).length;
  useEffect(() => {
    if (lost) setTyped(mine);
  }, [lost]);
  useEffect(() => {
    if (editing !== null && current === null) setEditing(null);
  }, [current]);
  useEffect(() => {
    if (current === null) return;
    const timeout = setTimeout(() => setEditing(null), IDLE_MS);
    return () => clearTimeout(timeout);
  }, [current, typed]);

  return {
    answers: Array.from({ length: Math.max(answers.length, ...Object.keys(mine).map((i) => Number(i) + 1)) }, (_, i) =>
      mine[i] ?? answers[i] ?? "",
    ),
    onChange: (index: number, answer: string) => {
      setTyped((typed) => ({ ...typed, [index]: answer }));
      setEditing(index);
    },
    onEditing: setEditing,
  };
}
