import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { themeAccentOptions, useThemeAccent } from "./theme-accent-provider";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme !== "light";
  const label = dark ? "Switch to light theme" : "Switch to dark theme";
  return (
    <button
      aria-label={label}
      title={label}
      className="wh-icon-button"
      onClick={() => setTheme(dark ? "light" : "dark")}
      type="button"
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}

export function AccentPicker() {
  const { accent, setAccent } = useThemeAccent();
  return (
    <fieldset className="flex flex-wrap gap-3">
      <legend className="mb-2 font-medium">Accent color</legend>
      {themeAccentOptions.map(({ value, label }) => (
        <label key={value} className="inline-flex items-center gap-2">
          <input
            name="accent"
            type="radio"
            checked={value === accent}
            aria-label={`Use ${label} accent`}
            onChange={() => setAccent(value)}
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
}
