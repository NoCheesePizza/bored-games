import { ToggleChips } from "../blocks/choices.js";
import type { Setting, SettingsProps } from "./context.js";

/** Draws a game's list of settings. Add new kinds of setting here, not in a game. */
export function SettingsForm({ settings, config, disabled, onChange }: SettingsProps & { settings: Setting[] }) {
  return settings.map(({ key, label, help, options, many }) =>
    options && many ? (
      <div key={key} className="bg-many">
        <strong>{label}</strong>
        {help && <small>{help}</small>}
        <ToggleChips
          label={label}
          options={options as { value: string; label: string }[]}
          values={config[key]}
          disabled={disabled}
          onChange={(values) => onChange({ ...config, [key]: values })}
        />
      </div>
    ) : options ? (
      <label key={key} className="bg-select">
        {label}
        <select
          value={String(config[key])}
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
        {help && <small>{help}</small>}
      </label>
    ) : (
      <label key={key} className="bg-check">
        <input
          type="checkbox"
          checked={config[key]}
          disabled={disabled}
          onChange={(event) => onChange({ ...config, [key]: event.target.checked })}
        />
        {label}
        {help && <small>{help}</small>}
      </label>
    ),
  );
}
