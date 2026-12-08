export const OUTLINE_DEFAULT_WIDTH = 220;
export const OUTLINE_MIN_WIDTH = 160;
export const OUTLINE_MAX_WIDTH = 480;
export const OUTLINE_DEFAULT_EXPAND_TO_LEVEL = 6;

export function clampOutlineWidth(width: number): number {
  if (!Number.isFinite(width)) return OUTLINE_DEFAULT_WIDTH;
  return Math.min(OUTLINE_MAX_WIDTH, Math.max(OUTLINE_MIN_WIDTH, Math.round(width)));
}

/** Clamp expand-to heading level to 1–6. */
export function clampOutlineExpandToLevel(level: number): number {
  if (!Number.isFinite(level)) return OUTLINE_DEFAULT_EXPAND_TO_LEVEL;
  return Math.min(6, Math.max(1, Math.round(level)));
}
