import { useCallback, useEffect, useRef, type CSSProperties, type KeyboardEvent } from "react";
import { playSound } from "../sound.js";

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
  return (
    <span className="bg-segments" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <label key={option.value} style={option.color ? ({ "--segment": option.color } as CSSProperties) : undefined}>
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

export interface AnswerListProps {
  questions: string[];
  answers: string[];
  /** Why an answer does not count, or null if it does or is empty. */
  problem?: (index: number) => string | null;
  disabled?: boolean;
  onChange: (answers: string[]) => void;
}

/** A sheet of numbered questions to type answers to. Enter jumps to the next one that needs an answer. */
export function AnswerList({ questions, answers, problem, disabled, onChange }: AnswerListProps) {
  const list = useRef<HTMLOListElement>(null);
  const goTo = (index: number) => {
    const count = questions.length;
    list.current!.querySelectorAll("input")[(index + count) % count]!.focus();
  };
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown") goTo(index + 1);
    else if (event.key === "ArrowUp") goTo(index - 1);
    else if (event.key === "Enter") {
      const after = questions.map((_, i) => (index + 1 + i) % questions.length);
      goTo(after.find((i) => i !== index && (!answers[i]?.trim() || problem?.(i))) ?? index + 1);
    } else return;
    event.preventDefault();
  };
  return (
    <ol className="bg-answers" ref={list}>
      {questions.map((question, index) => {
        const answer = answers[index] ?? "";
        const wrong = problem?.(index) ?? null;
        const state = wrong ? "bg-answer-wrong" : answer.trim() ? "bg-answer-good" : "";
        return (
          <li key={index} className={state}>
            <label>
              <span className="bg-answer-question">
                <b>{index + 1}</b> {question}
              </span>
              <input
                value={answer}
                maxLength={200}
                disabled={disabled}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                aria-invalid={wrong !== null}
                onKeyDown={(event) => onKeyDown(event, index)}
                onChange={(event) => onChange(questions.map((_, i) => (i === index ? event.target.value : (answers[i] ?? ""))))}
              />
              <small>{wrong}</small>
            </label>
          </li>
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
