import { ToggleChips } from "../blocks/choices.js";
import type { Setting, SettingsProps } from "./context.js";

/** Draws a game's list of settings. Add new kinds of setting here, not in a game. */
export function SettingsForm({ settings, config, disabled, onChange, players = 0 }: SettingsProps & { settings: Setting[]; players?: number }) {
  const rows = settings.filter(({ shown }) => shown?.(config) ?? true).map(({ key, label, help, options: choices, range, many }) => {
    const [lowest, highest] = range?.(players) ?? [0, 0];
    const options = range
      ? Array.from({ length: highest - lowest + 1 }, (_, i) => ({ value: lowest + i, label: String(lowest + i) }))
      : choices;
    // Too high a number stays as it is, in case more people join. The rules use the highest possible.
    const value = range ? Math.min(config[key], highest) : config[key];
    const text = (
      <span className="bg-setting-text">
        {label}
        {help && <small>{help}</small>}
      </span>
    );
    return options && many ? (
      <div key={key} className="bg-setting bg-setting-tall">
        {text}
        <ToggleChips
          label={label}
          options={options as { value: string; label: string }[]}
          values={config[key]}
          disabled={disabled}
          onChange={(values) => onChange({ ...config, [key]: values })}
        />
      </div>
    ) : options ? (
      <label key={key} className="bg-setting">
        {text}
        <select
          value={String(value)}
          disabled={disabled}
          onChange={(event) =>
            onChange({ ...config, [key]: options.find((o) => String(o.value) === event.target.value)!.value })
          }
        >
          {options.map((option) => (
            <option key={option.value} value={String(option.value)}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    ) : (
      <label key={key} className="bg-setting">
        {text}
        <input
          type="checkbox"
          checked={config[key]}
          disabled={disabled}
          onChange={(event) => onChange({ ...config, [key]: event.target.checked })}
        />
      </label>
    );
  });
  return <div className="bg-settings">{rows}</div>;
}
