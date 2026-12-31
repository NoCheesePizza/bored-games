import type { ReactNode } from "react";
import { playSound } from "../sound.js";
import { Dialog } from "./basics.js";

export interface PictureInfo {
  id: string;
  src: string;
  /** What it shows, for screen readers. */
  name: string;
  /** Printed underneath, when the words in the picture are too small to read. */
  text?: string;
  /** Laid over the corner, such as the order it was picked in. */
  badge?: ReactNode;
}

/** Pictures to look through or choose from, such as a pile of cards. */
export function PictureGrid({ pictures, onPick }: { pictures: PictureInfo[]; onPick?: (id: string) => void }) {
  return (
    <ul className="bg-pictures">
      {pictures.map(({ id, src, name, text, badge }) => {
        const image = <img src={src} alt={name} loading="lazy" />;
        return (
          <li key={id}>
            {onPick ? (
              <button
                type="button"
                onClick={() => {
                  playSound("card");
                  onPick(id);
                }}
              >
                {image}
              </button>
            ) : (
              image
            )}
            {text && <p>{text}</p>}
            {badge !== undefined && <span className="bg-badge">{badge}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** One picture as large as fits, to read the small print. */
export const Picture = ({ src, name }: { src: string; name: string }) => <img className="bg-picture" src={src} alt={name} />;

/** A card up close, with what it does and buttons to use it. Open it when a card is tapped. */
export function CardDialog({ title, src, text, onClose, children }: {
  title: string; src: string; text?: string; onClose: () => void; children?: ReactNode;
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <Picture src={src} name={title} />
      {text && <p>{text}</p>}
      {children && <div className="bg-row">{children}</div>}
    </Dialog>
  );
}
