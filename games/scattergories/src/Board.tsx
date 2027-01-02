import { AnswerList, Button, Heading, Icon, mention, PlayerBadge, PlayerList, PlayerTag, Points, ProgressDots, ProgressRing, Segmented, SplitFlap, Stamps, TurnOver, useAnswerSheet, useSoundWhen, type BoardProps } from "@bored/ui";
import { faArrowRight, faCheck, faCrown, faPen } from "@fortawesome/free-solid-svg-icons";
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

const names = new Intl.ListFormat("en", { type: "conjunction" });

/** Every vote as a stamp, and a large one once everyone agrees. */
function Votes({ votes, voters, own }: { votes: number[]; voters: number; own?: number | null }) {
  const all = (test: (vote: number) => boolean) => voters > 1 && votes.length === voters && votes.every(test);
  const verdict = all((vote) => vote > 0)
    ? { text: "All agree", color: "var(--bg-good)" }
    : all((vote) => vote < 0)
      ? { text: "No way", color: "var(--bg-danger)" }
      : null;
  const stamps = votes.map((vote) => {
    const { label, color } = VOTES.find(({ value }) => value === vote)!;
    return { text: label, color };
  });
  return <Stamps label="Votes" stamps={stamps} verdict={verdict} {...(own !== undefined && { own })} />;
}

export function Board(props: Props) {
  const { phase, question } = props.view;
  useSoundWhen("chime", phase === "collect");

  if (phase === "over") return null; // the room shows the scores
  const writing = phase === "write" || phase === "collect";
  return (
    <Page>
      <Top {...props} />
      <PlayerList players={props.players} active={props.active}>{({ id }) => <PlayerStatus {...props} id={id} />}</PlayerList>
      {writing ? <Writing {...props} /> : phase === "vote" ? <Voting {...props} /> : <Best {...props} />}
      {!writing && props.me && props.hosts && (
        <Footer>
          <span data-lesson="next"><Next key={question} {...props} /></span>
        </Footer>
      )}
    </Page>
  );
}

/** Points, and while writing, how far everyone is. Teammates share a sheet, so only the first of them shows it. */
function PlayerStatus({ view, id, player, players }: Props & { id: string }) {
  const { team } = player(id);
  const done = team === null || players.find((p) => p.team === team)?.id === id ? view.filled?.[id] : undefined;
  return (
    <>
      <Points value={view.points[id] ?? 0} />
      {done && <ProgressRing done={done} />}
      {done && <ProgressDots done={done} />}
    </>
  );
}

/** The same through the whole game, so the letter only flips into place once. */
function Top({ view: { phase, sheet, question, team }, me, player }: Props) {
  const mates = team.filter((id) => id !== me).map((id) => mention(player(id)));
  const [title, more] =
    phase === "vote"
      ? [sheet.questions[question]!, `Question ${question + 1} of ${sheet.questions.length}. ${instructions(sheet)}.`]
      : phase === "best"
        ? ["Best answers", "What you all liked most"]
        : [phase === "collect" ? "Time is up!" : instructions(sheet), me && mates.length > 0 && `Sharing this sheet with ${names.format(mates)}.`];
  return (
    <Heading badge={<SplitFlap letter={sheet.letter} />} title={title}>
      {more}
    </Heading>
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
function Next({ view: { question, phase }, active, canAct, act }: Props) {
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
      {phase === "best" ? "Back to room" : active.length === 0 ? "Next" : "Next, without waiting"}
    </Button>
  );
}

function Writing({ view, me, player, canAct, act }: Props) {
  const { sheet, phase } = view;
  const collecting = phase === "collect";
  const teammateOn = (index: number) => view.editing.find((e) => e.question === index)?.player;
  // `phase` makes everyone send once more when time runs out, even halfway through a word.
  const { answers, ...editing } = useAnswerSheet({
    answers: view.answers,
    isTaken: (index) => teammateOn(index) !== undefined,
    done: collecting,
    phase,
    send: async (changes) => (me ? act({ type: "write", ...changes }) : true),
  });

  return (
    <AnswerList
      questions={sheet.questions}
      answers={answers}
      problem={(index) => problem(sheet, answers, index)}
      disabled={!me || !canAct || collecting}
      takenBy={(index) => {
        const teammate = teammateOn(index);
        return teammate && !collecting && (
          <>
            <Icon icon={faPen} /> <PlayerTag player={player(teammate)} /> is answering
          </>
        );
      }}
      {...editing}
    />
  );
}

function Voting({ view, config, me, player, canAct, act }: Props) {
  const inTeams = config.teams;
  const { sheet, entries, question } = view;
  const title = sheet.questions[question]!;
  const same = entries.map((entry) => sameness(sheet, title, entry.text));
  return (
    <>
      {entries.length === 0 && <p className="bg-panel">Nobody has an answer that counts.</p>}
      <ul className="bg-list">
        {entries.map((entry, index) => {
          const { mine } = entry;
          const twins = same.filter((s) => s === same[index]).length;
          return (
            <TurnOver key={`${question} ${index}`} order={index} className="bg-panel bg-vote" data-lesson={`entry ${index}`}>
              <span className="bg-lines">
                {entry.players && (
                  <span className="bg-row">
                    {entry.players.map((id) => (
                      <PlayerBadge key={id} player={player(id)} />
                    ))}
                  </span>
                )}
                <strong className="bg-vote-answer">{entry.text}</strong>
                {twins > 1 && (
                  <small className="bg-muted">
                    {twins} {inTeams ? "teams" : "players"} wrote this
                  </small>
                )}
                <Votes votes={entry.votes} voters={entry.voters} own={entry.myVote} />
              </span>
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
              <span className="bg-lines bg-vote-score">
                <strong key={`${entry.score > 0}`} className={entry.score > 0 ? "bg-pop" : "bg-fade"} style={{ color: entry.score > 0 ? "var(--bg-good)" : "var(--bg-muted)" }}>
                  {entry.score > 0 ? (
                    <>
                      <Icon icon={faCheck} /> 1 point
                    </>
                  ) : (
                    "No point"
                  )}
                </strong>
                <small className="bg-muted">
                  {entry.votes.length} of {entry.voters} voted
                </small>
              </span>
            </TurnOver>
          );
        })}
      </ul>
    </>
  );
}

/** A last look at what people liked most, before the game ends. The winner turns over last. */
function Best({ view: { best }, player }: Props) {
  return (
    <>
      <ol className="bg-list">
        {best.map((entry, index) => (
          <TurnOver key={index} order={best.length - index} pace={0.9} className="bg-panel bg-best">
            <span className="bg-lines">
              <span className="bg-muted">{entry.question}</span>
              <strong className="bg-vote-answer">
                {index === 0 && <Icon icon={faCrown} label="Favourite" />} {entry.text}
              </strong>
              {entry.players && (
                <span className="bg-row">
                  {entry.players.map((id) => (
                    <PlayerBadge key={id} player={player(id)} />
                  ))}
                </span>
              )}
            </span>
            <Votes votes={entry.votes} voters={0} />
          </TurnOver>
        ))}
      </ol>
    </>
  );
}
