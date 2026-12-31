import { Button, CycleList, CycleMark, Dialog, SearchBox, Tabs, type CycleState, type SettingsProps } from "@bored/ui";
import { faCheck, faQuestion, faXmark } from "@fortawesome/free-solid-svg-icons";
import { useState, type CSSProperties } from "react";
import { CATEGORIES, WORDS } from "./bank.js";
import { categoriesInPlay, topicsOf, wordsInPlay } from "./pool.js";
import type { Config } from "./rules.js";

type Tab = "topics" | "categories" | "words";
type Choice = "on" | "auto" | "never";

const TOPICS = new Map<string, number>();
for (const topic of CATEGORIES.flatMap(topicsOf)) TOPICS.set(topic, (TOPICS.get(topic) ?? 0) + 1);

const nameOf = (topic: string) => topic.replace(/([a-z])([A-Z])/g, "$1 $2");
/** Spread round the colour wheel, all equally bright so that each is readable. */
const colorOf = (topic: string) => `oklch(0.82 0.11 ${([...TOPICS.keys()].indexOf(topic) * 137.5) % 360})`;

const ON: CycleState<Choice> = { value: "on", label: "Always", icon: faCheck, color: "var(--bg-good)" };
const AUTO: CycleState<Choice> = { value: "auto", label: "Depends on its topics", icon: faQuestion, color: "var(--bg-muted)" };
const NEVER: CycleState<Choice> = { value: "never", label: "Never", icon: faXmark, color: "var(--bg-danger)" };

const TABS: Record<Tab, { states: CycleState<Choice>[]; search: string }> = {
  topics: { states: [{ ...ON, label: "On" }, { ...AUTO, label: "Off, unless another topic is on" }, NEVER], search: "Search topics" },
  categories: { states: [AUTO, ON, NEVER], search: "Search categories or topics" },
  words: { states: [{ ...ON, label: "On" }, NEVER], search: "Search words" },
};

/** Chooses which questions can come up. */
export default function QuestionBank({ config, disabled, onChange, onClose }: SettingsProps<Config> & { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>(config.kind);
  const [wanted, setWanted] = useState("");
  const [topic, setTopic] = useState("");
  const { states, search } = TABS[tab];

  const [off, banned, always, never] = [config.topicsOff, config.topicsNever, config.always, config.never].map(
    (list) => new Set(list),
  ) as [Set<string>, Set<string>, Set<string>, Set<string>];
  const categories = new Set(categoriesInPlay(CATEGORIES, config));
  const words = new Set(wordsInPlay(WORDS, config));

  const all: { id: string; label: string; topics: string[]; state: Choice; faded: boolean; count?: number }[] =
    tab === "topics"
      ? [...TOPICS].map(([id, count]) => {
          const state = banned.has(id) ? "never" : off.has(id) ? "auto" : "on";
          return { id, label: nameOf(id), topics: [], state, faded: state !== "on", count };
        })
      : tab === "categories"
        ? CATEGORIES.map((category) => {
            const id = category[0];
            const state = never.has(id) ? "never" : always.has(id) ? "on" : "auto";
            return { id, label: id, topics: topicsOf(category), state, faded: !categories.has(id) };
          })
        : WORDS.map((id) => ({ id, label: id, topics: [], state: words.has(id) ? "on" : "never", faded: !words.has(id) }));

  const text = wanted.trim().toLowerCase();
  const shown = all
    .map((item, i) => ({ ...item, number: i + 1 }))
    .filter(
      (item) =>
        [item.label, ...item.topics.map(nameOf)].some((part) => part.toLowerCase().includes(text)) &&
        (tab !== "categories" || !topic || item.topics.includes(topic)),
    );

  const set = (ids: string[], state: Choice) => {
    const without = (list: string[]) => list.filter((id) => !ids.includes(id));
    const add = (list: string[], when: Choice) => [...without(list), ...(state === when ? ids : [])];
    if (tab === "topics") {
      onChange({ ...config, topicsOff: add(config.topicsOff, "auto"), topicsNever: add(config.topicsNever, "never") });
    } else {
      onChange({
        ...config,
        always: tab === "words" ? config.always : add(config.always, "on"),
        never: add(config.never, "never"),
      });
    }
  };

  return (
    <Dialog title="Question bank" size="full" onClose={onClose}>
      <Tabs
        label="Kind of question"
        value={tab}
        tabs={[
          { value: "topics", label: `Topics (${TOPICS.size})` },
          { value: "categories", label: `Categories (${categories.size})` },
          { value: "words", label: `Compound words (${words.size})` },
        ]}
        onChange={(next) => {
          setTab(next);
          setWanted("");
          setTopic("");
        }}
      />
      <div className="bg-toolbar">
        <SearchBox label={search} value={wanted} onChange={setWanted} />
        {tab === "categories" && (
          <select aria-label="Filter by topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
            <option value="">All topics</option>
            {[...TOPICS.keys()].map((id) => (
              <option key={id} value={id}>
                {nameOf(id)}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="bg-legend">
        {disabled ? (
          states.map((state) => (
            <span key={state.value}>
              <CycleMark state={state} /> {state.label}
            </span>
          ))
        ) : (
          <>
            <span className="bg-muted">Tap one to change it, or set all {shown.length} below to:</span>
            {states.map((state) => (
              <Button
                key={state.value}
                small
                disabled={shown.length === 0}
                onClick={() => set(shown.map((item) => item.id), state.value)}
              >
                <CycleMark state={state} /> {state.label}
              </Button>
            ))}
          </>
        )}
      </div>
      {shown.length === 0 && <p className="bg-muted">Nothing matches.</p>}
      <CycleList
        key={tab}
        states={states}
        disabled={disabled}
        items={shown.map(({ topics, count, ...item }) => ({
          ...item,
          extra: (
            <>
              {count !== undefined && <small className="bg-muted">({count})</small>}
              {topics.map((t) => (
                <small key={t} style={{ color: colorOf(t) } as CSSProperties}>
                  #{nameOf(t)}{" "}
                </small>
              ))}
            </>
          ),
        }))}
        onChange={(id, state) => set([id], state)}
      />
    </Dialog>
  );
}
