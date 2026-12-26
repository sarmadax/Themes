import { useState } from 'react';
import { X, Sparkles, Crown } from 'lucide-react';
import { MEN_THEMES, WOMEN_THEMES } from '../themes/registry';
import type { ThemeConfig, ThemeId, ThemeSection } from '../themes/types';

interface ThemeCatalogDrawerProps {
  open: boolean;
  activeTheme: ThemeConfig;
  onSelect: (id: ThemeId) => void;
  onClose: () => void;
}

/**
 * Collapsible frosted-glass gallery listing all 40 Color Levels (20 Men + 20 Women).
 * Remains completely hidden until toggled via the palette icon button (or 'G' key),
 * preserving the clean icon-only main dashboard shell.
 */
export function ThemeCatalogDrawer({ open, activeTheme, onSelect, onClose }: ThemeCatalogDrawerProps) {
  const [section, setSection] = useState<'art' | ThemeSection>('art');

  if (!open) return null;

  const isLight = activeTheme.isLight;
  const artItems = [...MEN_THEMES, ...WOMEN_THEMES].filter((t) => t.isHeroArt);
  const items =
    section === 'art'
      ? artItems
      : section === 'men'
        ? MEN_THEMES
        : WOMEN_THEMES;
  const surfaceBg = isLight
    ? `rgba(${activeTheme.palette.baseRgb}, 0.86)`
    : `rgba(${activeTheme.palette.baseRgb}, 0.82)`;
  const borderCol = isLight
    ? `rgba(${activeTheme.palette.coreRgb}, 0.24)`
    : `rgba(${activeTheme.palette.lightRgb}, 0.22)`;
  const textMain = isLight ? '#181A1F' : '#F6F7FA';
  const textMuted = isLight ? 'rgba(24, 26, 31, 0.62)' : 'rgba(246, 247, 250, 0.58)';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Color level theme gallery"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        backgroundColor: isLight ? 'rgba(18, 22, 28, 0.22)' : 'rgba(0, 0, 0, 0.45)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
      }}
    >
      <div
        className="relative w-full max-w-4xl max-h-[84vh] flex flex-col overflow-hidden"
        style={{
          borderRadius: activeTheme.section === 'men' ? '12px' : '26px',
          backgroundColor: surfaceBg,
          border: `1px solid ${borderCol}`,
          backdropFilter: 'blur(28px) saturate(1.2)',
          WebkitBackdropFilter: 'blur(28px) saturate(1.2)',
          boxShadow: isLight
            ? '0 32px 80px -20px rgba(0,0,0,0.22)'
            : '0 36px 90px -20px rgba(0,0,0,0.72)',
          color: textMain,
        }}
      >
        {/* Header bar */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 shrink-0"
          style={{ borderBottom: `1px solid ${borderCol}` }}
        >
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-sm sm:text-base font-semibold tracking-tight whitespace-nowrap">
              Color Levels
            </h2>
            <div
              className="flex items-center gap-1 p-1 rounded-lg"
              style={{
                backgroundColor: isLight
                  ? `rgba(${activeTheme.palette.coreRgb}, 0.10)`
                  : `rgba(${activeTheme.palette.lightRgb}, 0.10)`,
              }}
            >
              {(['art', 'men', 'women'] as const).map((sec) => {
                const selected = section === sec;
                const label = sec === 'art' ? `4K Art · ${artItems.length}` : sec === 'men' ? 'Men · 1–20' : 'Women · 1–20';
                return (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setSection(sec)}
                    className="px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: selected ? activeTheme.palette.core : 'transparent',
                      color: selected ? '#FFFFFF' : textMuted,
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            aria-label="Close theme gallery"
            onClick={onClose}
            className="inline-flex items-center justify-center rounded-full cursor-pointer transition-opacity hover:opacity-100 opacity-75"
            style={{
              inlineSize: '34px',
              blockSize: '34px',
              border: `1px solid ${borderCol}`,
              color: textMain,
            }}
          >
            <X size={16} strokeWidth={1.6} />
          </button>
        </div>

        {/* Grid of 20 themes */}
        <div className="overflow-y-auto p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {items.map((item) => {
            const isSelected = activeTheme.id === item.id;
            const cardBorder = isSelected
              ? activeTheme.palette.core
              : isLight
                ? 'rgba(0,0,0,0.09)'
                : 'rgba(255,255,255,0.10)';
            const cardBg = isSelected
              ? isLight
                ? `rgba(${item.palette.coreRgb}, 0.14)`
                : `rgba(${item.palette.coreRgb}, 0.22)`
              : isLight
                ? 'rgba(255,255,255,0.58)'
                : 'rgba(255,255,255,0.04)';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item.id);
                  onClose();
                }}
                className="group text-start flex flex-col gap-2.5 p-3 transition-all cursor-pointer focus-visible:outline-none"
                style={{
                  borderRadius: item.section === 'men' ? '8px' : '18px',
                  border: `1px solid ${cardBorder}`,
                  backgroundColor: cardBg,
                  boxShadow: isSelected ? `0 0 0 1px ${item.palette.core}` : 'none',
                }}
              >
                {/* Exact 4-hex palette strip */}
                <div
                  className="grid grid-cols-4 w-full h-9 overflow-hidden"
                  style={{
                    borderRadius: item.section === 'men' ? '4px' : '10px',
                    border: `1px solid ${isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.12)'}`,
                  }}
                >
                  <span style={{ backgroundColor: item.palette.light }} />
                  <span style={{ backgroundColor: item.palette.core }} />
                  <span style={{ backgroundColor: item.palette.deep }} />
                  <span style={{ backgroundColor: item.palette.base }} />
                </div>

                {/* Level & Name */}
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div
                      className="text-[11px] tabular-nums leading-tight"
                      style={{ color: textMuted }}
                    >
                      Level {item.level}
                      {item.isHeroArt ? ' · 4K Art' : ''}
                    </div>
                    <div className="text-xs font-semibold truncate mt-0.5" style={{ color: textMain }}>
                      {item.name}
                    </div>
                  </div>
                  {item.isMaxPower ? (
                    <Crown size={14} strokeWidth={1.7} style={{ color: item.palette.light, flexShrink: 0 }} />
                  ) : item.isHeroArt ? (
                    <Sparkles size={14} strokeWidth={1.7} style={{ color: item.palette.light, flexShrink: 0 }} />
                  ) : null}
                </div>

                {/* Exact hex line */}
                <div
                  className="text-[10px] font-mono tabular-nums tracking-tight truncate"
                  style={{ color: textMuted }}
                >
                  {item.palette.light} · {item.palette.core} · {item.palette.deep} · {item.palette.base}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
