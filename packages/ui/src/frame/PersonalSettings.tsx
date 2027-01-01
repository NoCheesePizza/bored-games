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
        ]}
        config={{ sound: !prefs.muted, simpleGraphics: prefs.simpleGraphics }}
        disabled={false}
        onChange={({ sound, simpleGraphics }) => {
          if (sound === prefs.muted) setPref("muted", !sound);
          if (simpleGraphics !== prefs.simpleGraphics) setPref("simpleGraphics", simpleGraphics);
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
