export const OUTLINE_DEFAULT_WIDTH = 220;
export const OUTLINE_MIN_WIDTH = 160;
export const OUTLINE_MAX_WIDTH = 480;

export function clampOutlineWidth(width: number): number {
  if (!Number.isFinite(width)) return OUTLINE_DEFAULT_WIDTH;
  return Math.min(OUTLINE_MAX_WIDTH, Math.max(OUTLINE_MIN_WIDTH, Math.round(width)));
}
