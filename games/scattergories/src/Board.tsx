import { AnswerList, Button, Icon, PlayerBadge, Segmented, TotalsTable, useAnswerSheet, useSoundWhen, type BoardProps } from "@bored/ui";
import { faArrowRight, faCheck, faPen } from "@fortawesome/free-solid-svg-icons";
import { useEffect, useState } from "react";
import { instructions, problem, sameness } from "./answers.js";
import type { Action, Config, View } from "./rules.js";

type Props = BoardProps<View, Action, Config>;

const VOTES = [
  { value: -2, label: "-2", color: "var(--bg-danger)" },
  { value: -1, label: "-1", color: "var(--bg-danger)" },
  { value: 0, label: "0", color: "var(--bg-muted)" },
  { value: 1, label: "+1", color: "var(--bg-good)" },
  { value: 2, label: "+2", color: "var(--bg-good)" },
];

export function Board(props: Props) {
  const { phase, question } = props.view;
  useSoundWhen("chime", phase === "collect");
  useSoundWhen("card", question);

  if (phase === "write" || phase === "collect") return <Writing {...props} />;
  if (phase === "vote") {
    return (
      <Page>
        <Voting {...props} />
        {props.me && (
          <Footer>
            <Next key={question} {...props} />
          </Footer>
        )}
      </Page>
    );
  }
  return (
    <Page>
      {props.totals && <TotalsTable totals={props.totals} player={props.player} />}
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
function Next({ view: { question }, active, canAct, act }: Props) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timeout = setTimeout(() => setReady(true), 1000);
    return () => clearTimeout(timeout);
  }, []);
  return (
    <Button
      kind={active.length === 0 ? "primary" : "normal"}
      icon={faArrowRight}
      disabled={!canAct || !ready}
      onClick={() => void act({ type: "next", question })}
    >
      {active.length === 0 ? "Next" : "Next, without waiting"}
    </Button>
  );
}

const names = new Intl.ListFormat("en", { type: "conjunction" });

function Writing({ view, me, player, canAct, act }: Props) {
  const { sheet, phase } = view;
  const [done, setDone] = useState(view.iAmDone);
  const collecting = phase === "collect";
  const inTeam = view.team.length > 1;
  const teammateOn = (index: number) => view.editing.find((e) => e.question === index)?.player;
  // `phase` makes everyone send once more when time runs out, even halfway through a word.
  const { answers, ...editing } = useAnswerSheet({
    answers: view.answers,
    isTaken: (index) => teammateOn(index) !== undefined,
    done: done || collecting,
    phase,
    send: async (changes) => (me ? act({ type: "write", ...changes }) : true),
  });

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
      {inTeam && (
        <p className="bg-muted">
          Sharing this sheet with {names.format(view.team.filter((id) => id !== me).map((id) => player(id).name))}.
        </p>
      )}
      {done && !collecting && <p className="bg-muted">Waiting for the others. You can still edit your answers.</p>}
      <AnswerList
        questions={sheet.questions}
        answers={answers}
        problem={(index) => problem(sheet, answers, index)}
        disabled={!me || !canAct || done || collecting}
        takenBy={(index) => {
          const teammate = teammateOn(index);
          return teammate && !collecting && (
            <>
              <Icon icon={faPen} /> {player(teammate).name} is answering
            </>
          );
        }}
        {...editing}
      />
    </Page>
  );
}

function Voting({ view, config, me, player, canAct, act }: Props) {
  const inTeams = config.teams;
  const { sheet, entries, question } = view;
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
          const { mine } = entry;
          const twins = same.filter((s) => s === same[index]).length;
          return (
            <li key={index} className="bg-panel" style={{ display: "flex" }}>
              <span style={{ flex: "1 1 12rem", minWidth: 0, overflowWrap: "anywhere" }}>
                {entry.players && (
                  <span className="bg-row">
                    {entry.players.map((id) => (
                      <PlayerBadge key={id} player={player(id)} />
                    ))}
                  </span>
                )}
                <strong style={{ display: "block", fontSize: "1.3rem" }}>{entry.text}</strong>
                {twins > 1 && <small className="bg-muted">{twins} {inTeams ? "teams" : "players"} wrote this</small>}
              </span>
              <span className="bg-row">
                {mine ? (
                  <span className="bg-muted">{view.team.length > 1 ? "Your team's answer" : "Your answer"}</span>
                ) : (
                  me && (
                    <Segmented
                      label={`Vote for ${entry.text}`}
                      options={VOTES}
                      value={entry.myVote}
                      disabled={!canAct}
                      onChange={(vote) => void act({ type: "vote", question, entry: index, vote })}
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
