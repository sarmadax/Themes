import { blueGazeTheme } from './blueGaze';
import { emberCoilTheme } from './emberCoil';
import { MEN_PROCEDURAL_THEMES, WOMEN_PROCEDURAL_THEMES } from './catalog';
import type { ThemeConfig, ThemeId } from './types';

/** Ordered Men Levels 1 -> 20 */
export const MEN_THEMES: ThemeConfig[] = [
  ...MEN_PROCEDURAL_THEMES,
  blueGazeTheme,
].sort((a, b) => a.level - b.level);

/** Ordered Women Levels 1 -> 20 */
export const WOMEN_THEMES: ThemeConfig[] = [
  ...WOMEN_PROCEDURAL_THEMES,
  emberCoilTheme,
].sort((a, b) => a.level - b.level);

/** Complete catalog of all 40 themes (20 Men + 20 Women) */
export const THEME_LIST: ThemeConfig[] = [...MEN_THEMES, ...WOMEN_THEMES];

/** Quick-switch hero pair for dots & keys 1 / 2 */
export const HERO_THEMES: ThemeConfig[] = [blueGazeTheme, emberCoilTheme];

export const THEME_REGISTRY: Record<ThemeId, ThemeConfig> = Object.fromEntries(
  THEME_LIST.map((t) => [t.id, t])
);

export function getThemeConfig(id: ThemeId): ThemeConfig {
  return THEME_REGISTRY[id] ?? blueGazeTheme;
}

export function getAdjacentThemeId(currentId: ThemeId, delta: 1 | -1): ThemeId {
  const idx = THEME_LIST.findIndex((t) => t.id === currentId);
  if (idx === -1) return blueGazeTheme.id;
  const nextIdx = (idx + delta + THEME_LIST.length) % THEME_LIST.length;
  return THEME_LIST[nextIdx].id;
}
