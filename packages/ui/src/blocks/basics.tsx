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

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  kind?: "normal" | "primary" | "danger" | "quiet";
  wide?: boolean;
}

export function Button({ kind = "normal", wide, className = "", ...props }: ButtonProps) {
  const classes = ["bg-button", kind !== "normal" && `bg-button-${kind}`, wide && "bg-button-wide", className];
  return <button type="button" className={classes.filter(Boolean).join(" ")} {...props} />;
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
  onClose: () => void;
  children: ReactNode;
}

/** A pop-up. Render it to open it. Escape and the close button both call `onClose`. */
export function Dialog({ title, onClose, children }: DialogProps) {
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
      className="bg-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="bg-dialog-body">
        <div className="bg-row bg-spread">
          <h2 id={titleId}>{title}</h2>
          <Button kind="quiet" onClick={onClose}>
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
            {message}
          </div>
        ))}
      </div>
    </ToastContext>
  );
}
