import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { createContext, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "../blocks/icon.js";

const CurtainContext = createContext<(() => () => void) | null>(null);

/**
 * For boards that take a moment to draw, such as a 3D table. Keeps the "Setting up the table..." message in front of
 * the board until the returned function is called.
 */
export function useCurtain(): () => void {
  const hold = useContext(CurtainContext);
  const release = useRef<(() => void) | undefined>(undefined);
  useLayoutEffect(() => {
    release.current = hold?.();
    return () => release.current?.();
  }, [hold]);
  return useCallback(() => release.current?.(), []);
}

const UpContext = createContext(true);
/** Whether players can see the board yet, for anything they should not miss at the start. */
export const useCurtainUp = (): boolean => useContext(UpContext);

/** Time for the message to appear, since the browser stands still while a big board is made. */
const HEAD_START_MS = 60;
/** Nobody should be stuck behind it if something goes wrong. */
const PATIENCE_MS = 15_000;
/** As long as `.bg-curtain` in the styles takes to fade. */
const FADE_MS = 400;

export interface CurtainLook {
  title?: string | undefined;
  icon?: IconDefinition | undefined;
}

/** The message in the middle. Its movement goes on while the browser is busy, since only transforms and opacity change. */
export function CurtainText({ title, icon, rising = false }: CurtainLook & { rising?: boolean }) {
  return (
    <div className={`bg-curtain ${rising ? "bg-curtain-rising" : ""}`} role="status">
      <div className="bg-curtain-sign">
        {icon && (
          <span className="bg-curtain-icon">
            <Icon icon={icon} />
          </span>
        )}
        {title && <strong>{title}</strong>}
        <span>
          Setting up the table
          {[0, 1, 2].map((i) => (
            <span key={i} className="bg-curtain-dot" style={{ animationDelay: `${i * 0.18}s` }}>
              .
            </span>
          ))}
        </span>
      </div>
    </div>
  );
}

/** Covers a board until it has been drawn, so that players never look at an empty or frozen table. */
export function Curtain({ heavy = false, title, icon, least = 0, onUp, children }: CurtainLook & {
  /** Whether the board takes a while. Others just appear. */
  heavy?: boolean | undefined;
  /** How long it stays at least, in milliseconds, so that a title can be read. */
  least?: number;
  /** Players can see the board now. Until then they cannot touch it either. */
  onUp?: () => void;
  children: ReactNode;
}) {
  const [stage, setStage] = useState<"waiting" | "making" | "rising" | "gone">(heavy ? "waiting" : "gone");
  const held = useRef(0);
  const mounted = useRef(false);
  const since = useRef(Date.now());
  const rise = useCallback(() => setStage((now) => (now === "making" ? "rising" : now)), []);
  /** Waits a little, in case something else is still being set up. */
  const check = useCallback(() => {
    setTimeout(() => {
      if (mounted.current && held.current === 0) rise();
    }, Math.max(0, since.current + least - Date.now()));
  }, [least, rise]);
  const hold = useMemo(
    () => () => {
      ++held.current;
      let done = false;
      return () => {
        if (done) return;
        done = true;
        --held.current;
        check();
      };
    },
    [check],
  );
  const isUp = stage === "rising" || stage === "gone";
  useEffect(() => {
    if (isUp) onUp?.();
  }, [isUp]);
  useEffect(() => {
    if (stage === "gone") return;
    const [next, ms] = ({ waiting: ["making", HEAD_START_MS], making: ["rising", PATIENCE_MS], rising: ["gone", FADE_MS] } as const)[stage];
    const timer = setTimeout(() => setStage(next), ms);
    return () => clearTimeout(timer);
  }, [stage]);

  return (
    <CurtainContext value={hold}>
      {stage !== "waiting" && (
        <Suspense fallback={heavy ? null : <CurtainText title={title} icon={icon} />}>
          <UpContext value={stage === "gone"}>
            <div style={{ display: "contents" }} inert={!isUp}>{children}</div>
          </UpContext>
          <Mounted
            onMount={() => {
              mounted.current = true;
              check();
            }}
          />
        </Suspense>
      )}
      {stage !== "gone" && <CurtainText title={title} icon={icon} rising={stage === "rising"} />}
    </CurtainContext>
  );
}

/** Tells when the board beside it has loaded. */
function Mounted({ onMount }: { onMount: () => void }) {
  useEffect(onMount, []);
  return null;
}
