import { Button, Dialog, Field, Segmented, type SettingsProps } from "@bored/ui";
import { faCheckDouble, faXmark } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { CATEGORIES, WORDS } from "./bank.js";
import { categoriesInPlay, topicsOf, wordsInPlay } from "./pool.js";
import type { Config } from "./rules.js";

const SHOWN = 40;
const TOPICS = new Map<string, number>();
for (const topic of CATEGORIES.flatMap(topicsOf)) TOPICS.set(topic, (TOPICS.get(topic) ?? 0) + 1);

const without = (list: string[], item: string) => list.filter((other) => other !== item);
const search = (text: string, wanted: string) => text.toLowerCase().includes(wanted.trim().toLowerCase());

/** Chooses which questions can come up. */
export default function QuestionBank({ config, disabled, onChange, onClose }: SettingsProps<Config> & { onClose: () => void }) {
  // Kept here as well, so that quick changes do not wait for the server.
  const [mine, setMine] = useState(config);
  const [wanted, setWanted] = useState("");
  const now = disabled ? config : mine;
  const change = (part: Partial<Config>) => {
    setMine({ ...mine, ...part });
    onChange({ ...mine, ...part });
  };

  const words = now.kind === "words";
  const all = words ? WORDS : CATEGORIES.map(([text]) => text);
  const inPlay = new Set(words ? wordsInPlay(WORDS, now) : categoriesInPlay(CATEGORIES, now));
  const found = all.filter((text) => search(text, wanted));

  return (
    <Dialog title="Question bank" onClose={onClose}>
      <p>
        <strong>
          {inPlay.size} of {all.length}
        </strong>{" "}
        {words ? "words" : "categories"} can come up.
      </p>
      {!words && (
        <>
          <h3>Topics</h3>
          <p className="bg-muted">
            A category can come up if any of its topics is on. Never keeps it out, even if it has other topics.
          </p>
          {!disabled && (
            <div className="bg-row">
              <Button small icon={faCheckDouble} onClick={() => change({ topicsOff: [], topicsNever: [] })}>
                All on
              </Button>
              <Button small icon={faXmark} onClick={() => change({ topicsOff: [...TOPICS.keys()], topicsNever: [] })}>
                All off
              </Button>
            </div>
          )}
          <ul className="bg-list">
            {[...TOPICS].map(([topic, count]) => (
              <li key={topic}>
                <span>
                  {topic.replace(/([a-z])([A-Z])/g, "$1 $2")} <small className="bg-muted">{count}</small>
                </span>
                <Segmented
                  label={topic}
                  disabled={disabled}
                  options={[
                    { value: "on", label: "On" },
                    { value: "off", label: "Off", color: "var(--bg-muted)" },
                    { value: "never", label: "Never", color: "var(--bg-danger)" },
                  ]}
                  value={now.topicsNever.includes(topic) ? "never" : now.topicsOff.includes(topic) ? "off" : "on"}
                  onChange={(value) =>
                    change({
                      topicsOff: [...without(now.topicsOff, topic), ...(value === "off" ? [topic] : [])],
                      topicsNever: [...without(now.topicsNever, topic), ...(value === "never" ? [topic] : [])],
                    })
                  }
                />
              </li>
            ))}
          </ul>
        </>
      )}
      <h3>{words ? "Words" : "Single categories"}</h3>
      <Field label="Search">
        <input type="search" value={wanted} onChange={(event) => setWanted(event.target.value)} />
      </Field>
      <ul className="bg-list">
        {found.slice(0, SHOWN).map((text) => (
          <li key={text}>
            <span style={{ flex: "1 1 10rem", opacity: inPlay.has(text) ? 1 : 0.55 }}>{text}</span>
            <Segmented
              label={text}
              disabled={disabled}
              options={
                words
                  ? [
                      { value: "auto", label: "On" },
                      { value: "never", label: "Never", color: "var(--bg-danger)" },
                    ]
                  : [
                      { value: "auto", label: "By topic", color: "var(--bg-muted)" },
                      { value: "always", label: "Always" },
                      { value: "never", label: "Never", color: "var(--bg-danger)" },
                    ]
              }
              value={now.never.includes(text) ? "never" : now.always.includes(text) && !words ? "always" : "auto"}
              onChange={(value) =>
                change({
                  always: [...without(now.always, text), ...(value === "always" ? [text] : [])],
                  never: [...without(now.never, text), ...(value === "never" ? [text] : [])],
                })
              }
            />
          </li>
        ))}
      </ul>
      {found.length === 0 && <p className="bg-muted">Nothing matches.</p>}
      {found.length > SHOWN && <p className="bg-muted">{found.length - SHOWN} more. Search to find them.</p>}
    </Dialog>
  );
}
