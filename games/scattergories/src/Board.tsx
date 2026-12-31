import { AnswerList, Button, Icon, PlayerBadge, Segmented, useDraft, useSoundWhen, type BoardProps } from "@bored/ui";
import { faArrowRight, faCheck, faPen, faPlay } from "@fortawesome/free-solid-svg-icons";
import { useEffect, useState } from "react";
import { instructions, problem, sameness } from "./answers.js";
import type { Action, Config, View } from "./rules.js";
import { Standings } from "./Standings.js";

type Props = BoardProps<View, Action, Config>;

const VOTES = [
  { value: -2, label: "-2", color: "var(--bg-danger)" },
  { value: -1, label: "-1", color: "var(--bg-danger)" },
  { value: 0, label: "0", color: "var(--bg-muted)" },
  { value: 1, label: "+1", color: "var(--bg-good)" },
  { value: 2, label: "+2", color: "var(--bg-good)" },
];

export function Board(props: Props) {
  const { view } = props;
  const { phase, round, rounds, question } = view;
  useSoundWhen("chime", phase === "collect");
  useSoundWhen("card", round * 100 + question);

  const next = <Next key={`${phase} ${round} ${question}`} {...props} />;

  if (phase === "write" || phase === "collect") return <Writing key={round} {...props} />;
  if (phase === "vote") {
    return (
      <Page>
        <Voting {...props} />
        {props.me && <Footer>{next}</Footer>}
      </Page>
    );
  }
  return (
    <Page>
      <h2>{phase === "over" ? "Final scores" : `After round ${round + 1} of ${rounds}`}</h2>
      <Standings {...props} />
      {phase === "scores" && props.me && <Footer>{next}</Footer>}
    </Page>
  );
}

const Page = ({ children }: { children: React.ReactNode }) => (
  <div className="bg-stack" style={{ width: "min(64rem, 100%)", marginInline: "auto" }}>
    {children}
  </div>
);

const Footer = ({ children }: { children: React.ReactNode }) => (
  <div className="bg-row" style={{ position: "sticky", bottom: 0, justifyContent: "end", paddingBlock: "0.5rem" }}>
    {children}
  </div>
);

/** Moves everyone on. It waits a moment first, so that two presses at once do not skip a question. */
function Next({ view: { phase, round, question }, active, canAct, act }: Props) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timeout = setTimeout(() => setReady(true), 1000);
    return () => clearTimeout(timeout);
  }, []);
  return (
    <Button
      kind={active.length === 0 ? "primary" : "normal"}
      icon={phase === "scores" ? faPlay : faArrowRight}
      disabled={!canAct || !ready}
      onClick={() => void act({ type: "next", round, question })}
    >
      {phase === "scores" ? `Start round ${round + 2}` : active.length === 0 ? "Next" : "Next, without waiting"}
    </Button>
  );
}

function Writing({ view, me, canAct, act }: Props) {
  const { sheet, round, phase } = view;
  const [answers, setAnswers] = useState(view.myAnswers);
  const [done, setDone] = useState(view.iAmDone);
  const collecting = phase === "collect";
  // `phase` makes everyone send once more when time runs out.
  const flush = useDraft({ answers, done: done || collecting, phase }, async ({ answers, done }) =>
    me ? act({ type: "write", round, answers, done }) : true,
  );
  useEffect(flush, [done, phase]);

  return (
    <Page>
      <header
        style={{
          position: "sticky",
          top: "-0.75rem",
          zIndex: 1,
          display: "flex",
          alignItems: "center",
          gap: "0.75rem",
          paddingBlock: "0.4rem",
          background: "var(--bg-table)",
        }}
      >
        <strong
          style={{
            flex: "none",
            display: "grid",
            placeItems: "center",
            width: "3.5rem",
            height: "3.5rem",
            fontSize: "2.5rem",
            lineHeight: 1,
            borderRadius: "var(--bg-radius)",
            background: "var(--bg-accent)",
            color: "var(--bg-on-accent)",
          }}
        >
          {sheet.letter}
        </strong>
        <h2 style={{ flex: 1 }}>{collecting ? "Time is up!" : instructions(sheet)}</h2>
        {me && !collecting && (
          <Button
            kind={done ? "normal" : "primary"}
            icon={done ? faPen : faCheck}
            disabled={!canAct}
            onClick={() => setDone(!done)}
          >
            {done ? "Edit" : "Done"}
          </Button>
        )}
      </header>
      {done && !collecting && <p className="bg-muted">Waiting for the others. You can still edit your answers.</p>}
      <AnswerList
        questions={sheet.questions}
        answers={answers}
        problem={(index) => problem(sheet, answers, index)}
        disabled={!me || !canAct || done || collecting}
        onChange={setAnswers}
      />
    </Page>
  );
}

function Voting({ view, me, player, canAct, act }: Props) {
  const { sheet, entries, question, round } = view;
  const title = sheet.questions[question]!;
  const same = entries.map((entry) => sameness(sheet, title, entry.text));
  return (
    <>
      <div>
        <span className="bg-muted">
          Question {question + 1} of {sheet.questions.length}
        </span>
        <h1>{title}</h1>
        <span className="bg-muted">{instructions(sheet)}</span>
      </div>
      {entries.length === 0 && <p className="bg-panel">Nobody has an answer that counts.</p>}
      <ul className="bg-list">
        {entries.map((entry, index) => {
          const mine = me !== null && entry.player === me;
          const twins = same.filter((s) => s === same[index]).length;
          return (
            <li key={index} className="bg-panel" style={{ display: "flex" }}>
              <span style={{ flex: "1 1 12rem", minWidth: 0, overflowWrap: "anywhere" }}>
                {entry.player && <PlayerBadge player={player(entry.player)} />}
                <strong style={{ display: "block", fontSize: "1.3rem" }}>{entry.text}</strong>
                {twins > 1 && <small className="bg-muted">{twins} players wrote this</small>}
              </span>
              <span className="bg-row">
                {mine ? (
                  <span className="bg-muted">Your answer</span>
                ) : (
                  me && (
                    <Segmented
                      label={`Vote for ${entry.text}`}
                      options={VOTES}
                      value={entry.myVote}
                      disabled={!canAct}
                      onChange={(vote) => void act({ type: "vote", round, question, entry: index, vote })}
                    />
                  )
                )}
                <span style={{ minWidth: "4.5rem", textAlign: "right" }}>
                  <strong style={{ color: entry.score > 0 ? "var(--bg-good)" : "var(--bg-muted)" }}>
                    {entry.score > 0 ? (
                      <>
                        <Icon icon={faCheck} /> 1 point
                      </>
                    ) : (
                      "No point"
                    )}
                  </strong>
                  <small className="bg-muted" style={{ display: "block" }}>
                    {entry.votes} of {entry.voters} voted
                  </small>
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
