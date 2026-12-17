// The three theme choices, shared by the segmented ThemeToggle (wide
// spaces) and the icon ThemeMenu (the storefront header), so both offer the
// same options in the same order with the same words.
export const THEME_CHOICES = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
] as const;

export type ThemeChoice = (typeof THEME_CHOICES)[number]["value"];

/** next-themes returns a plain string; this narrows it to one of ours. */
export function isThemeChoice(value: unknown): value is ThemeChoice {
  return THEME_CHOICES.some((choice) => choice.value === value);
}
