import { faRotateLeft, faXmark, type IconDefinition } from "@fortawesome/free-solid-svg-icons";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";

import { plainNames } from "@bored/engine";
import { playSound } from "../sound.js";
import { Icon } from "./icon.js";
import { withNames } from "./players.js";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  kind?: "normal" | "primary" | "danger";
  icon?: IconDefinition;
  /** Shows only the icon. The text is still read out by screen readers and shown on hover. */
  iconOnly?: boolean;
  small?: boolean;
  wide?: boolean;
}

export function Button({ kind = "normal", icon, iconOnly, small, wide, className = "", onClick, children, ...props }: ButtonProps) {
  const classes = [
    "bg-button",
    kind !== "normal" && `bg-button-${kind}`,
    small && "bg-button-small",
    iconOnly && "bg-button-icon",
    wide && "bg-button-wide",
    className,
  ];
  return (
    <button
      type="button"
      className={classes.filter(Boolean).join(" ")}
      {...(iconOnly && typeof children === "string" && { "aria-label": plainNames(children), title: plainNames(children) })}
      onClick={(event) => {
        playSound("click");
        onClick?.(event);
      }}
      {...props}
    >
      {icon && <Icon icon={icon} />}
      {!iconOnly && withNames(children)}
    </button>
  );
}

/** Takes back the last move. The same in every game that has it. */
export function UndoButton(props: Pick<ButtonProps, "onClick" | "iconOnly">) {
  return (
    <Button icon={faRotateLeft} {...props}>
      Undo
    </Button>
  );
}

export interface PanelProps {
  title: ReactNode;
  /** A few quiet words after the title. */
  note?: ReactNode;
  /** A button on the right of the title. */
  action?: ReactNode;
  children: ReactNode;
}

/** A box with its title on a strip along the top, for one kind of thing each. */
export function Panel({ title, note, action, children }: PanelProps) {
  return (
    <section className="bg-panel bg-panel-titled">
      <header>
        <h2>{title}</h2>
        {note && <small className="bg-muted">{note}</small>}
        {action}
      </header>
      {children}
    </section>
  );
}

/** A label around any input, select or textarea. */
export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <label className="bg-field">
      {label}
      {children}
    </label>
  );
}

export interface DialogProps {
  title: ReactNode;
  /** `full` uses the whole window. Its content scrolls by itself, in whatever has the class `bg-fill`. */
  size?: "normal" | "wide" | "full";
  onClose: () => void;
  children: ReactNode;
}

/** A pop-up. Render it to open it. Escape and the close button both call `onClose`. */
export function Dialog({ title, size = "normal", onClose, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`bg-dialog bg-dialog-${size}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="bg-dialog-body">
        <div className="bg-row bg-spread">
          <h2 id={titleId}>{withNames(title)}</h2>
          <Button icon={faXmark} iconOnly onClick={onClose}>
            Close
          </Button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

const ToastContext = createContext<(message: string) => void>(() => {});

/** Show a short message that disappears by itself. */
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; message: string }[]>([]);
  const nextId = useRef(0);
  const show = useCallback((message: string) => {
    const id = nextId.current++;
    // The same message again replaces the old one instead of piling up.
    setToasts((all) => [...all.filter((t) => t.message !== message), { id, message }].slice(-3));
    setTimeout(() => setToasts((all) => all.filter((t) => t.id !== id)), 4000);
  }, []);
  return (
    <ToastContext value={show}>
      {children}
      <div className="bg-toasts" role="status">
        {toasts.map(({ id, message }) => (
          <div key={id} className="bg-toast">
            {withNames(message)}
          </div>
        ))}
      </div>
    </ToastContext>
  );
}
