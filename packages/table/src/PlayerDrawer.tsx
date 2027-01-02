import { Button, Icon, useGestures } from "@bored/ui";
import { faChevronLeft, faExpand, faMagnifyingGlass, faPlugCircleXmark, faRobot, faUser } from "@fortawesome/free-solid-svg-icons";
import { useState, type CSSProperties } from "react";
import { useTable, useTableState } from "./store.js";

/** The buttons in the corner of a table: one resets the view, and an arrow slides out everyone who plays. */
export function PlayerDrawer() {
  const table = useTable();
  const { plates } = useTableState();
  const { players, active } = useGestures();
  const [open, setOpen] = useState(false);
  const some = players.length > 1 && Object.keys(plates).length > 0;
  return (
    <div className="bg-drawer" data-open={(open && some) || undefined}>
      {some && (
        <>
          <div className="bg-drawer-view">
            <ul>
              {players.map(({ id, name, color, isMe, bot, connected }) => (
                <li key={id}>
                  <button
                    type="button"
                    className="bg-drawer-player"
                    data-turn={active.includes(id) || undefined}
                    title={`Look at ${name}${active.includes(id) ? ", whose turn it is" : ""}`}
                    style={{ "--player": color } as CSSProperties}
                    onClick={() => table.focus(plates[id]?.area ?? null)}
                  >
                    {/* Names can be in any script, also from right to left. */}
                    <bdi>{name}</bdi>
                    {isMe && <Icon icon={faUser} />}
                    {bot && <Icon icon={faRobot} />}
                    {!connected && <Icon icon={faPlugCircleXmark} />}
                    {plates[id]?.stats.map(({ icon, value }) => (
                      <span key={icon.iconName}>
                        <Icon icon={icon} /> {value}
                      </span>
                    ))}
                    <span className="bg-drawer-look"><Icon icon={faMagnifyingGlass} /></span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <Button small iconOnly icon={faChevronLeft} className="bg-drawer-arrow" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Hide players" : "Show players"}
          </Button>
        </>
      )}
      <Button
        small
        iconOnly
        icon={faExpand}
        onClick={() => {
          setOpen(false);
          table.focus(null);
        }}
      >
        Reset view
      </Button>
    </div>
  );
}
