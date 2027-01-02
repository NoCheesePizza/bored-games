import { faArrowRight, faBan, faEye, faForwardStep, faGraduationCap, faHandPointer, faRightFromBracket } from "@fortawesome/free-solid-svg-icons";
import type { RoomSnapshot } from "@bored/client";
import { NOT_NOW, Practice, RuleError, type Walkthrough as Lessons } from "@bored/engine";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Button } from "../blocks/basics.js";
import { Icon } from "../blocks/icon.js";
import { LessonContext, type LessonHelp } from "../lesson.js";
import { mention, Names, playerColor, PlayerTag, type PlayerInfo } from "../blocks/players.js";
import { playSound } from "../sound.js";
import { looksOf, playerInfo, themeStyle, useAttempt, useClient, useClientState, type BoardProps, type GameUI } from "./context.js";
import { usePrefs } from "../prefs.js";
import { Curtain, CurtainText } from "./Curtain.js";
import { GestureProvider, type GestureLink } from "./gestures.js";
import { BoardGuard, listNames, MuteButton } from "./Play.js";

/** Long enough to see what each pretend player does. */
const OTHERS_MS = 1300;
/** Long enough to read the title of a part. */
const TITLE_MS = 1300;

const pointedAt = (id: string) => `[data-lesson=${JSON.stringify(id)}]`;

/** Everyone learns the game at the same time, each on a board of their own. People who only watch see someone else's. */
export function Walkthrough({ room, ui }: { room: RoomSnapshot; ui: GameUI }) {
  const attempt = useAttempt();
  const client = useClient();
  const { playerId } = useClientState();
  const [lessons, setLessons] = useState<Lessons | null>(null);
  useEffect(() => {
    let gone = false;
    void attempt(async () => {
      const loaded = await ui.walkthrough!();
      if (!gone) setLessons(loaded);
    });
    return () => void (gone = true);
  }, [ui]);
  const { chapter } = room.walkthrough!;
  const isHost = room.hostId === playerId;

  const spectating = room.members.find((m) => m.id === playerId)?.spectating ?? false;
  /** Who can be watched. */
  const learners = spectating ? room.members.filter((m) => m.connected && !m.bot && !m.spectating && !room.walkthrough!.skipped.includes(m.id)) : [];
  /** Someone watching may also try it. */
  const [choice, setChoice] = useState<string | null>(null);
  const now = learners.findIndex((m) => m.id === choice);
  const learner = choice === playerId ? playerId! : (learners[Math.max(0, now)]?.id ?? playerId!);
  const next = learner === playerId ? learners[0] : learners[(Math.max(0, now) + 1) % learners.length];

  return (
    <div className={`bg-play bg-play-lesson ${ui.edgeToEdge ? "bg-play-edge" : ""}`} style={themeStyle(ui)}>
      <header className="bg-bar">
        <div className="bg-bar-status" role="status">
          Learning {room.gameInfo.name}
        </div>
        <MuteButton />
        {next && next.id !== learner && (
          <Button icon={faEye} onClick={() => setChoice(next.id)}>
            {`Watch ${mention(playerInfo(room, playerId)(next.id))}`}
          </Button>
        )}
        {learner !== playerId && (
          <Button icon={faGraduationCap} onClick={() => setChoice(playerId)}>
            Try it myself
          </Button>
        )}
        {isHost && room.members.length > 1 && (
          <Button
            icon={faBan}
            onClick={() => {
              if (confirm("End the walkthrough for everyone?")) void attempt(() => client.endWalkthrough());
            }}
          >
            End for all
          </Button>
        )}
        <Button icon={faRightFromBracket} onClick={() => void attempt(() => client.skipWalkthrough(true))}>
          Skip
        </Button>
      </header>
      {lessons ? <ChapterBoard key={`${chapter} ${learner}`} room={room} ui={ui} lessons={lessons} me={learner} /> : <main className="bg-stage"><CurtainText icon={ui.icon} title={room.gameInfo.name} /></main>}
    </div>
  );
}

/** The board of `me`, who may be someone else. Their steps are then repeated here. */
function ChapterBoard({ room, ui, lessons, me }: { room: RoomSnapshot; ui: GameUI; lessons: Lessons; me: string }) {
  const client = useClient();
  const { playerId, status } = useClientState();
  const following = me !== playerId;
  const attempt = useAttempt();
  const [changes, redraw] = useReducer((n: number) => n + 1, 0);
  const { chapter, done, waitingFor } = room.walkthrough!;
  const theirs = following ? room.walkthrough!.steps[me] : undefined;
  const [restarts, restart] = useReducer((n: number) => n + 1, 0);
  const practice = useMemo(() => {
    const fresh = new Practice(lessons, chapter, me);
    for (const step of theirs ?? []) fresh.repeat(step);
    return fresh;
  }, [lessons, chapter, me, restarts]);
  useEffect(() => {
    if (!following) return;
    const steps = theirs ?? [];
    // They started this part again, such as after reloading the page.
    if (steps.length < practice.steps.length) return restart();
    for (const step of steps.slice(practice.steps.length)) practice.repeat(step);
    redraw();
  }, [theirs, practice]);
  const isWatched = !following && room.members.some((m) => m.connected && m.spectating && m.id !== me);
  useEffect(() => {
    // If this fails, the next step brings everything.
    if (isWatched && status === "online") void client.shareSteps(chapter, practice.steps).catch(() => {});
  }, [isWatched, status, practice, changes]);
  /** Whether the board can be seen. Nothing happens before that, so that nobody misses it. */
  const [ready, setReady] = useState(false);
  const onUp = useCallback(() => setReady(true), []);
  const count = useMemo(() => lessons.chapters(me).length, [lessons, me]);
  const last = chapter + 1 === count;
  const { lesson, at, watching } = practice;
  const game = useMemo(() => practice.snapshot, [practice, changes]);
  const finished = lesson === null;

  useEffect(() => {
    if (!watching || following || !ready) return;
    const timer = setTimeout(() => {
      practice.playOther();
      redraw();
    }, OTHERS_MS);
    return () => clearTimeout(timer);
  });
  useEffect(() => {
    // Also tells the room again if it forgot, such as after the server restarted.
    if (finished && !following && !done.includes(me)) void attempt(() => client.finishChapter(chapter, last));
  }, [finished, done.includes(me)]);
  const before = useRef(at);
  useEffect(() => {
    if (before.current !== at) playSound("chime");
    before.current = at;
  }, [at]);

  useEffect(() => {
    // Only flat games have these. On a phone they may be further down.
    document.querySelector(pointedAt(lesson?.focus?.[0] ?? ""))?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [lesson]);

  const inRoom = playerInfo(room, playerId!);
  const learner = { ...inRoom(me), team: null };
  const free = Array.from({ length: 8 }, (_, i) => playerColor(i)).filter((color) => color !== learner.color);
  const people = new Map<string, PlayerInfo>([
    [me, learner],
    ...(lessons.others ?? []).map(({ id, name }, i) => [id, { id, name, color: free[i]!, connected: true, isMe: false, team: null }] as const),
  ]);
  const player = (id: string) => people.get(id) ?? inRoom(id);
  const players = game.players.map(player);
  const board: BoardProps = {
    view: game.view,
    config: practice.config,
    me,
    players,
    player,
    // Moves that come too early are refused with an explanation, which is clearer than a dead board.
    canAct: game.canAct && ready && !watching && !following,
    active: game.active,
    hosts: !following,
    host: learner,
    act: (action) =>
      attempt(async () => {
        if (following) throw new RuleError(`You are watching ${mention(learner)}`);
        practice.act(action);
        redraw();
      }),
    result: game.result,
    totals: null,
    looks: looksOf(ui, usePrefs()),
  };
  const names = listNames(waitingFor.filter((id) => id !== playerId).map((id) => mention(inRoom(id))));
  /** Lessons call the made-up players by their names. */
  const mentioning = (text: string) =>
    (lessons.others ?? []).reduce((all, { id, name }) => all.replace(new RegExp(`\\b${name}\\b`, "g"), mention(player(id))), text);
  const help = useMemo((): LessonHelp => {
    const { focus = [], cards, hint = NOT_NOW } = lesson ?? {};
    return { focus, refuse: (card) => (!cards || cards.includes(card) ? null : hint) };
  }, [lesson]);
  const { focus } = help;
  const gestures: GestureLink = {
    share: isWatched ? client.shareGesture : null,
    watched: following ? () => new Map([...client.getGestures()].filter(([id]) => id === me)) : null,
    players,
    active: game.result ? [] : game.active,
  };

  return (
    <LessonContext value={help}>
      <div className="bg-alerts">
        <section className="bg-lesson" aria-label="Walkthrough">
          <div className="bg-lesson-next">
            <progress max={practice.chapter.lessons.length} value={at} aria-label="Progress in this part" />
            {finished ? (
              room.hostId === playerId && names && (
                <Button icon={faForwardStep} onClick={() => void attempt(() => client.finishChapter(chapter, last, true))}>
                  Don't wait
                </Button>
              )
            ) : following ? (
              <span className="bg-lesson-try">
                <Icon icon={faEye} /> Watching <PlayerTag player={learner} />
              </span>
            ) : practice.reading ? (
              <Button
                kind="primary"
                icon={faArrowRight}
                disabled={watching || !ready}
                onClick={() => {
                  practice.read();
                  redraw();
                }}
              >
                {at + 1 < practice.chapter.lessons.length ? "Continue" : last ? "Finish" : "Next part"}
              </Button>
            ) : (
              <span className="bg-lesson-try">
                <Icon icon={faHandPointer} /> {!ready ? "Setting up" : watching ? "Watch" : "Your move"}
              </span>
            )}
          </div>
          <div className="bg-lesson-text" role="status" key={finished ? "done" : at}>
            <small>
              Part {chapter + 1} of {count}: {practice.chapter.title}
            </small>
            <strong><Names>{finished ? (following ? `${mention(learner)} has finished this part` : "Well done!") : mentioning(lesson.title)}</Names></strong>
            <span><Names>{finished ? (names ? `Waiting for ${names} to finish this part.` : "On to the next part...") : mentioning(lesson.text)}</Names></span>
          </div>
        </section>
      </div>
      <style>{focus.map(pointedAt).join()}{focus.length > 0 && "{outline:3px solid var(--bg-accent);outline-offset:-1px;border-radius:var(--bg-radius)}"}</style>
      <main className={`bg-stage ${board.canAct && lesson && !practice.reading ? "bg-my-turn" : ""}`}>
        <BoardGuard>
          <Curtain heavy={ui.edgeToEdge} icon={ui.icon} title={practice.chapter.title} least={TITLE_MS} onUp={onUp}>
            <GestureProvider value={gestures}>
              <ui.Board {...board} />
            </GestureProvider>
          </Curtain>
        </BoardGuard>
      </main>
    </LessonContext>
  );
}
