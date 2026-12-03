/** Builtin editor themes mirrored from g:\\Inimark packages/theme. */
export const BUILTIN_THEMES = [
  "light",
  "grey",
  "slate",
  "claude-code",
  "mint",
  "purple",
  "hermes",
  "ocean",
  "dark-modern",
  "rider-dark",
  "cursor",
  "dracula",
] as const;

export type BuiltinThemeId = (typeof BUILTIN_THEMES)[number];

export const DEFAULT_THEME: BuiltinThemeId = "ocean";

export const THEME_LABELS: Record<BuiltinThemeId, string> = {
  light: "Light",
  grey: "Grey",
  slate: "Slate",
  "claude-code": "Claude Code",
  mint: "Mint",
  purple: "Purple",
  hermes: "Hermes",
  ocean: "Ocean",
  "dark-modern": "Dark Modern",
  "rider-dark": "Rider Dark",
  cursor: "Cursor",
  dracula: "Dracula",
};

/** Light themes first, then dark — matches Inimark settings grouping. */
export const LIGHT_THEMES: BuiltinThemeId[] = [
  "light",
  "grey",
  "slate",
  "claude-code",
  "mint",
  "purple",
  "hermes",
];

export const DARK_THEMES: BuiltinThemeId[] = [
  "ocean",
  "dark-modern",
  "rider-dark",
  "cursor",
  "dracula",
];

export function isBuiltinTheme(id: string): id is BuiltinThemeId {
  return (BUILTIN_THEMES as readonly string[]).includes(id);
}

export function normalizeThemeId(id: string | undefined): BuiltinThemeId {
  if (id && isBuiltinTheme(id)) {
    return id;
  }
  // Migrate old extension values.
  if (id === "typora" || id === "github") {
    return id === "github" ? "light" : "ocean";
  }
  return DEFAULT_THEME;
}

export function setThemeCommandId(theme: BuiltinThemeId): string {
  return `inimark.setTheme.${theme}`;
}
