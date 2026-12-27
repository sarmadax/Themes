import { useEffect, useState } from 'react';
import { Crown, Heart, X } from 'lucide-react';
import { MEN_THEMES, WOMEN_THEMES } from '../themes/registry';
import { getContrastingInk, getThemeThumbnailUrl } from '../scene/imagePlacement';
import type { ThemeConfig, ThemeId, ThemeSection } from '../themes/types';

interface ThemeCatalogDrawerProps {
  open: boolean;
  activeTheme: ThemeConfig;
  onSelect: (id: ThemeId) => void;
  onClose: () => void;
}

const FAV_STORAGE_KEY = 'alphapips-favorite-themes-v1';

function loadFavorites(): Set<string> {
  try {
    const raw = window.localStorage.getItem(FAV_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function saveFavorites(favs: Set<string>): void {
  try {
    window.localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(Array.from(favs)));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/**
 * Frosted-glass gallery listing all 40 themes (Men 1-20, Women 1-20, Favorites).
 * - Uses lightweight ~6KB lazy-loaded WebP thumbnails (zero full-res fetches on open)
 * - Hover preview shows lightweight thumbnail backdrop tint without loading full artwork
 * - Remembers favorites in localStorage
 * - Zero inaccurate "4K" labels
 */
export function ThemeCatalogDrawer({ open, activeTheme, onSelect, onClose }: ThemeCatalogDrawerProps) {
  const [section, setSection] = useState<ThemeSection | 'favorites'>(activeTheme.section);
  const [favorites, setFavorites] = useState<Set<string>>(() =>
    typeof window !== 'undefined' ? loadFavorites() : new Set()
  );
  const [hoveredTheme, setHoveredTheme] = useState<ThemeConfig | null>(null);

  useEffect(() => {
    if (open) {
      setHoveredTheme(null);
    }
  }, [open]);

  if (!open) return null;

  const isLight = activeTheme.isLight;
  const allItems = [...MEN_THEMES, ...WOMEN_THEMES];
  const items =
    section === 'favorites'
      ? allItems.filter((t) => favorites.has(t.id))
      : section === 'men'
        ? MEN_THEMES
        : WOMEN_THEMES;

  const toggleFavorite = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveFavorites(next);
      return next;
    });
  };

  const previewTheme = hoveredTheme ?? activeTheme;
  const surfaceBg = isLight ? 'rgba(250, 251, 253, 0.90)' : `rgba(${activeTheme.palette.baseRgb}, 0.88)`;
  const borderCol = isLight
    ? `rgba(${activeTheme.palette.coreRgb}, 0.28)`
    : `rgba(${activeTheme.palette.lightRgb}, 0.22)`;
  const textMain = isLight ? '#141821' : '#F6F7FA';
  const textMuted = isLight ? 'rgba(20, 24, 33, 0.68)' : 'rgba(246, 247, 250, 0.64)';
  const tabActiveInk = getContrastingInk(activeTheme.palette.core);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Theme gallery"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        backgroundColor: isLight ? 'rgba(18, 22, 28, 0.26)' : 'rgba(0, 0, 0, 0.50)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
      }}
    >
      {/* Hover preview ambient backdrop using ONLY lightweight thumbnail (~6KB) */}
      {hoveredTheme && (
        <img
          src={getThemeThumbnailUrl(hoveredTheme.id)}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="fixed inset-0 w-full h-[100dvh] object-cover opacity-20 blur-2xl scale-110 pointer-events-none transition-opacity duration-300"
        />
      )}

      <div
        className="relative w-full max-w-5xl max-h-[86dvh] flex flex-col overflow-hidden"
        style={{
          borderRadius: activeTheme.section === 'men' ? '12px' : '26px',
          backgroundColor: surfaceBg,
          border: `1px solid ${borderCol}`,
          backdropFilter: 'blur(28px) saturate(1.2)',
          WebkitBackdropFilter: 'blur(28px) saturate(1.2)',
          boxShadow: isLight
            ? '0 32px 80px -20px rgba(0,0,0,0.22)'
            : `0 36px 90px -20px rgba(0,0,0,0.75), 0 0 60px -24px ${previewTheme.palette.core}55`,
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
              Themes
            </h2>
            <div
              className="flex items-center gap-1 p-1 rounded-lg"
              role="tablist"
              aria-label="Theme sections"
              style={{
                backgroundColor: isLight
                  ? `rgba(${activeTheme.palette.coreRgb}, 0.12)`
                  : `rgba(${activeTheme.palette.lightRgb}, 0.10)`,
              }}
            >
              {(['men', 'women', 'favorites'] as const).map((sec) => {
                const selected = section === sec;
                const label =
                  sec === 'men'
                    ? 'Men · 1–20'
                    : sec === 'women'
                      ? 'Women · 1–20'
                      : `Favorites · ${favorites.size}`;
                return (
                  <button
                    key={sec}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setSection(sec)}
                    className="px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: selected ? activeTheme.palette.core : 'transparent',
                      color: selected ? tabActiveInk : textMuted,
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
            className="inline-flex items-center justify-center rounded-full cursor-pointer transition-opacity hover:opacity-100 opacity-80"
            style={{
              inlineSize: '36px',
              blockSize: '36px',
              border: `1px solid ${borderCol}`,
              color: textMain,
            }}
          >
            <X size={16} strokeWidth={1.7} />
          </button>
        </div>

        {/* Grid of theme cards with real lazy-loaded thumbnails */}
        <div className="overflow-y-auto p-4 sm:p-5">
          {items.length === 0 ? (
            <div className="py-16 text-center text-sm" style={{ color: textMuted }}>
              No favorites saved yet. Tap the heart icon on any theme to pin it here.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {items.map((item) => {
                const isSelected = activeTheme.id === item.id;
                const isFav = favorites.has(item.id);
                const cardBorder = isSelected
                  ? item.palette.core
                  : isLight
                    ? 'rgba(0,0,0,0.12)'
                    : 'rgba(255,255,255,0.12)';
                const cardBg = isSelected
                  ? isLight
                    ? `rgba(${item.palette.coreRgb}, 0.14)`
                    : `rgba(${item.palette.coreRgb}, 0.24)`
                  : isLight
                    ? 'rgba(255,255,255,0.72)'
                    : 'rgba(255,255,255,0.05)';

                return (
                  <div
                    key={item.id}
                    className="group relative flex flex-col overflow-hidden transition-transform duration-200 hover:-translate-y-0.5"
                    onPointerEnter={() => setHoveredTheme(item)}
                    onPointerLeave={() => setHoveredTheme(null)}
                    style={{
                      borderRadius: item.section === 'men' ? '10px' : '18px',
                      border: `1px solid ${cardBorder}`,
                      backgroundColor: cardBg,
                      boxShadow: isSelected ? `0 0 0 1.5px ${item.palette.core}` : 'none',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(item.id);
                        onClose();
                      }}
                      className="text-start flex flex-col w-full h-full cursor-pointer focus-visible:outline-none"
                    >
                      {/* Real lazy-loaded thumbnail */}
                      <div
                        className="relative w-full aspect-[16/10] overflow-hidden"
                        style={{ backgroundColor: item.palette.base }}
                      >
                        <img
                          src={getThemeThumbnailUrl(item.id)}
                          alt={`${item.section === 'men' ? 'Men' : 'Women'} Level ${item.level} ${item.name}`}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                          style={{
                            objectPosition: `${(item.landmarks?.desktop?.focusX ?? 0.5) * 100}% ${(item.landmarks?.desktop?.focusY ?? 0.42) * 100}%`,
                          }}
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-x-0 bottom-0 h-1.5 grid grid-cols-4"
                        >
                          <span style={{ backgroundColor: item.palette.light }} />
                          <span style={{ backgroundColor: item.palette.core }} />
                          <span style={{ backgroundColor: item.palette.deep }} />
                          <span style={{ backgroundColor: item.palette.base }} />
                        </div>
                      </div>

                      {/* Level & Name */}
                      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                        <div className="min-w-0">
                          <div
                            className="text-[11px] tabular-nums leading-tight"
                            style={{ color: textMuted }}
                          >
                            {item.section === 'men' ? 'M' : 'W'}
                            {item.level} · Level {item.level}
                          </div>
                          <div className="text-xs font-semibold truncate mt-0.5" style={{ color: textMain }}>
                            {item.name}
                          </div>
                        </div>
                        {item.isMaxPower && (
                          <Crown
                            size={14}
                            strokeWidth={1.7}
                            aria-hidden="true"
                            style={{ color: item.isLight ? item.palette.core : item.palette.light, flexShrink: 0 }}
                          />
                        )}
                      </div>
                    </button>

                    {/* Favorite pin button */}
                    <button
                      type="button"
                      aria-label={isFav ? `Remove ${item.name} from favorites` : `Add ${item.name} to favorites`}
                      aria-pressed={isFav}
                      onClick={(e) => toggleFavorite(e, item.id)}
                      className="absolute top-2 right-2 inline-flex items-center justify-center rounded-full cursor-pointer transition-transform hover:scale-110"
                      style={{
                        inlineSize: '28px',
                        blockSize: '28px',
                        backgroundColor: 'rgba(10, 14, 22, 0.56)',
                        backdropFilter: 'blur(8px)',
                        WebkitBackdropFilter: 'blur(8px)',
                        color: isFav ? '#FF6B81' : '#FFFFFF',
                        border: '1px solid rgba(255,255,255,0.22)',
                      }}
                    >
                      <Heart size={13} strokeWidth={1.8} fill={isFav ? '#FF6B81' : 'none'} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
