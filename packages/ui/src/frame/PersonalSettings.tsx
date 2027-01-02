import { Dialog, Field } from "../blocks/basics.js";
import { setPref, usePrefs } from "../prefs.js";
import { looksOf, type GameUI } from "./context.js";
import { SettingsForm } from "./SettingsForm.js";

/** Choices for one person on one device. Add new ones here, so every game gets them. */
export function PersonalSettingsDialog({ ui, onClose }: { ui?: GameUI | undefined; onClose: () => void }) {
  const prefs = usePrefs();
  return (
    <Dialog title="Your settings" onClose={onClose}>
      <NameField />
      <SettingsForm
        settings={[
          { key: "sound", label: "Sound" },
          { key: "simpleGraphics", label: "Simple graphics", help: "Try this if a 3D table is slow or drains your battery." },
          {
            key: "drawSpeed", label: "Drawing cards", help: "How fast cards come from the deck, in every game.",
            options: [{ value: "slow", label: "Slow" }, { value: "normal", label: "Normal" }, { value: "fast", label: "Fast" }],
          },
        ]}
        config={{ sound: !prefs.muted, simpleGraphics: prefs.simpleGraphics, drawSpeed: prefs.drawSpeed }}
        disabled={false}
        onChange={({ sound, simpleGraphics, drawSpeed }) => {
          if (sound === prefs.muted) setPref("muted", !sound);
          if (simpleGraphics !== prefs.simpleGraphics) setPref("simpleGraphics", simpleGraphics);
          if (drawSpeed !== prefs.drawSpeed) setPref("drawSpeed", drawSpeed);
        }}
      />
      {ui?.looks && (
        <SettingsForm
          settings={ui.looks}
          config={looksOf(ui, prefs)}
          disabled={false}
          onChange={(looks) => setPref("looks", { ...prefs.looks, [ui.id]: looks })}
        />
      )}
      <p className="bg-muted">These are only for you, on this device.</p>
    </Dialog>
  );
}

export function NameField() {
  const { name } = usePrefs();
  return (
    <Field label="Your name">
      <input value={name} maxLength={24} autoComplete="nickname" onChange={(e) => setPref("name", e.target.value)} />
    </Field>
  );
}
