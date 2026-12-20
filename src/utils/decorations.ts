/**
 * Profile decorations: avatar frames, banner effects and badges.
 *
 * Every item lives on the server (collection "decorations") and is either
 *  - a built-in animated style (`style`, drawn by CSS in decor.css, tinted by `colors`), or
 *  - an uploaded file (`fileUrl`): a PNG / GIF / WebP / short WebM laid over the avatar,
 *    over the banner, or shown as a small picture badge.
 * What someone wears is saved into their profile as a small snapshot, so anyone viewing the
 * profile can draw it without loading the catalogue.
 */

export type DecorKind = 'frame' | 'banner' | 'badge';

export interface DecorLayer {
  scale: number;
  x: number;
  y: number;
  rotation: number;
  opacity: number;
  blend: 'normal' | 'screen' | 'multiply' | 'overlay' | 'lighten';
  fit: 'cover' | 'contain';
}
export interface DecorDesign {
  media: DecorLayer;
  effect: DecorLayer;
  speed: number;
  thickness: number;
  radius: number;
}
export const defaultLayer = (): DecorLayer => ({ scale: 1, x: 0, y: 0, rotation: 0, opacity: 1, blend: 'normal', fit: 'contain' });
export const defaultDesign = (): DecorDesign => ({ media: defaultLayer(), effect: defaultLayer(), speed: 1, thickness: 4.5, radius: 50 });
const bounded = (n: unknown, fallback: number, low: number, high: number) => typeof n === 'number' && Number.isFinite(n) ? Math.max(low, Math.min(high, n)) : fallback;
export const normalizeDesign = (value: any): DecorDesign => {
  const layer = (v: any): DecorLayer => ({
    scale: bounded(v?.scale, 1, .25, 3), x: bounded(v?.x, 0, -100, 100), y: bounded(v?.y, 0, -100, 100),
    rotation: bounded(v?.rotation, 0, -180, 180), opacity: bounded(v?.opacity, 1, 0, 1),
    blend: ['normal', 'screen', 'multiply', 'overlay', 'lighten'].includes(v?.blend) ? v.blend : 'normal',
    fit: v?.fit === 'cover' ? 'cover' : 'contain',
  });
  return { media: layer(value?.media), effect: layer(value?.effect), speed: bounded(value?.speed, 1, .25, 3), thickness: bounded(value?.thickness, 4.5, 1, 12), radius: bounded(value?.radius, 50, 0, 50) };
};

export interface DecorItem {
  id: string;
  key?: string;
  kind: DecorKind;
  name: string;
  description?: string;
  price: number;
  style?: string;
  colors?: string[];
  fileUrl?: string;
  effectUrl?: string;
  design?: DecorDesign;
  sort?: number;
  active: boolean;
}

/** What is saved into the profile for each worn item */
export interface DecorSnapshot {
  id: string;
  kind: DecorKind;
  name: string;
  style?: string;
  colors?: string[];
  fileUrl?: string;
  effectUrl?: string;
  design?: DecorDesign;
}

export interface EquippedDecor {
  frame?: DecorSnapshot | null;
  banner?: DecorSnapshot | null;
  badges?: DecorSnapshot[];
}

export const equippedBadge = (decor?: EquippedDecor | null) => decor?.badges?.find(badge => !!badge?.id);

export const snapshotOf = (it: DecorItem): DecorSnapshot => ({
  id: it.id, kind: it.kind, name: it.name,
  ...(it.style ? { style: it.style } : {}),
  ...(it.colors?.length ? { colors: it.colors } : {}),
  ...(it.fileUrl ? { fileUrl: it.fileUrl } : {}),
  ...(it.effectUrl ? { effectUrl: it.effectUrl } : {}),
  ...(it.design ? { design: normalizeDesign(it.design) } : {}),
});

export const KIND_NAMES: Record<DecorKind, { one: string; many: string }> = {
  frame: { one: 'Рамка', many: 'Рамки' },
  banner: { one: 'Баннер', many: 'Баннеры' },
  badge: { one: 'Значок', many: 'Значки' },
};

/** Built-in animated styles per kind (the names shown in the workshop) */
export const STYLE_PRESETS: Record<DecorKind, Array<{ id: string; name: string; colors: string[] }>> = {
  frame: [
    { id: 'halo', name: 'Гало (вращение)', colors: ['#a855f7', '#ec4899', '#6366f1'] },
    { id: 'neon', name: 'Неон (пульс)', colors: ['#34d399'] },
    { id: 'gold', name: 'Металл с бликом', colors: ['#fde68a', '#d97706', '#fffbeb'] },
    { id: 'fire', name: 'Пламя', colors: ['#f97316', '#ef4444', '#fde047'] },
    { id: 'frost', name: 'Иней', colors: ['#67e8f9', '#e0f2fe', '#3b82f6'] },
    { id: 'aurora', name: 'Сияние', colors: ['#22d3ee', '#a855f7', '#34d399'] },
    { id: 'orbit', name: 'Орбита', colors: ['#60a5fa', '#f472b6'] },
    { id: 'rainbow', name: 'Спектр', colors: ['#ff0040'] },
    { id: 'pulse', name: 'Волны', colors: ['#f43f5e'] },
  ],
  banner: [
    { id: 'flow', name: 'Перелив', colors: ['#6366f1', '#ec4899'] },
    { id: 'aurora', name: 'Сияние', colors: ['#22d3ee', '#a855f7', '#34d399'] },
    { id: 'stars', name: 'Звёзды', colors: ['#ffffff'] },
    { id: 'snow', name: 'Снег', colors: ['#ffffff'] },
    { id: 'rain', name: 'Дождь', colors: ['#93c5fd'] },
    { id: 'sparkles', name: 'Блёстки', colors: ['#fde68a', '#f472b6'] },
    { id: 'hearts', name: 'Сердечки', colors: ['#fb7185'] },
    { id: 'fireflies', name: 'Светлячки', colors: ['#facc15'] },
    { id: 'waves', name: 'Волны', colors: ['#38bdf8', '#818cf8'] },
    { id: 'scan', name: 'Ретро-ТВ', colors: ['#a3e635'] },
  ],
  badge: [
    { id: 'gradient', name: 'Градиент', colors: ['#6366f1', '#ec4899'] },
    { id: 'holo', name: 'Голограмма', colors: ['#67e8f9', '#f0abfc', '#fde68a'] },
    { id: 'glow', name: 'Свечение', colors: ['#a855f7'] },
    { id: 'chrome', name: 'Хром', colors: ['#f1f5f9', '#94a3b8'] },
    { id: 'fire', name: 'Огонь', colors: ['#f97316', '#ef4444', '#fde047'] },
    { id: 'outline', name: 'Контур', colors: ['#22d3ee'] },
  ],
};

export const presetColors = (kind: DecorKind, style?: string) =>
  STYLE_PRESETS[kind].find(p => p.id === style)?.colors || ['#a855f7', '#ec4899', '#6366f1'];

/** The starter set the workshop can put on the server in one click (matched by `key`) */
export const STARTER_SET: Array<Omit<DecorItem, 'id' | 'active' | 'fileUrl'>> = [
  // frames
  { key: 'f_neon', kind: 'frame', name: 'Неон', price: 60, style: 'neon', colors: ['#34d399'], sort: 10 },
  { key: 'f_halo', kind: 'frame', name: 'Сумеречное гало', price: 150, style: 'halo', colors: ['#a855f7', '#ec4899', '#6366f1'], sort: 20 },
  { key: 'f_pulse', kind: 'frame', name: 'Пульс', price: 180, style: 'pulse', colors: ['#f43f5e'], sort: 25 },
  { key: 'f_orbit', kind: 'frame', name: 'Орбита', price: 220, style: 'orbit', colors: ['#60a5fa', '#f472b6'], sort: 30 },
  { key: 'f_gold', kind: 'frame', name: 'Золотой венец', price: 420, style: 'gold', colors: ['#fde68a', '#d97706', '#fffbeb'], sort: 40 },
  { key: 'f_frost', kind: 'frame', name: 'Иней', price: 450, style: 'frost', colors: ['#67e8f9', '#e0f2fe', '#3b82f6'], sort: 50 },
  { key: 'f_fire', kind: 'frame', name: 'Пламя', price: 950, style: 'fire', colors: ['#f97316', '#ef4444', '#fde047'], sort: 60 },
  { key: 'f_aurora', kind: 'frame', name: 'Северное сияние', price: 1100, style: 'aurora', colors: ['#22d3ee', '#a855f7', '#34d399'], sort: 70 },
  { key: 'f_rainbow', kind: 'frame', name: 'Спектр', price: 2500, style: 'rainbow', colors: ['#ff0040'], sort: 80 },
  { key: 'f_lvl5', kind: 'frame', name: 'Первые шаги', price: 150, style: 'neon', colors: ['#60a5fa'], sort: 5 },
  { key: 'f_lvl20', kind: 'frame', name: 'Знаток', price: 150, style: 'halo', colors: ['#f59e0b', '#ef4444', '#ec4899'], sort: 6 },
  { key: 'f_lvl50', kind: 'frame', name: 'Легенда', price: 150, style: 'aurora', colors: ['#f43f5e', '#f59e0b', '#a855f7'], sort: 7 },
  // banners
  { key: 'b_flow', kind: 'banner', name: 'Перелив', price: 60, style: 'flow', colors: ['#6366f1', '#ec4899'], sort: 10 },
  { key: 'b_snow', kind: 'banner', name: 'Снегопад', price: 80, style: 'snow', colors: ['#ffffff'], sort: 20 },
  { key: 'b_rain', kind: 'banner', name: 'Ливень', price: 80, style: 'rain', colors: ['#93c5fd'], sort: 25 },
  { key: 'b_stars', kind: 'banner', name: 'Звёздная ночь', price: 160, style: 'stars', colors: ['#ffffff'], sort: 30 },
  { key: 'b_sparkles', kind: 'banner', name: 'Блёстки', price: 190, style: 'sparkles', colors: ['#fde68a', '#f472b6'], sort: 40 },
  { key: 'b_waves', kind: 'banner', name: 'Прибой', price: 210, style: 'waves', colors: ['#38bdf8', '#818cf8'], sort: 45 },
  { key: 'b_hearts', kind: 'banner', name: 'Сердечки', price: 360, style: 'hearts', colors: ['#fb7185'], sort: 50 },
  { key: 'b_scan', kind: 'banner', name: 'Ретро-ТВ', price: 380, style: 'scan', colors: ['#a3e635'], sort: 55 },
  { key: 'b_aurora', kind: 'banner', name: 'Сияние', price: 850, style: 'aurora', colors: ['#22d3ee', '#a855f7', '#34d399'], sort: 60 },
  { key: 'b_fireflies', kind: 'banner', name: 'Светлячки', price: 900, style: 'fireflies', colors: ['#facc15'], sort: 70 },
  { key: 'b_lvl10', kind: 'banner', name: 'Ночное небо', price: 150, style: 'stars', colors: ['#c4b5fd'], sort: 5 },
  { key: 'b_lvl30', kind: 'banner', name: 'Полярная ночь', price: 150, style: 'aurora', colors: ['#f472b6', '#818cf8', '#22d3ee'], sort: 6 },
  // badges
  { key: 'g_love', kind: 'badge', name: 'Love', price: 50, style: 'gradient', colors: ['#f43f5e', '#ec4899'], sort: 10 },
  { key: 'g_bass', kind: 'badge', name: 'BASS', price: 40, style: 'outline', colors: ['#22d3ee'], sort: 15 },
  { key: 'g_meloman', kind: 'badge', name: 'Меломан', price: 120, style: 'gradient', colors: ['#6366f1', '#22d3ee'], sort: 20 },
  { key: 'g_fire', kind: 'badge', name: 'В огне', price: 160, style: 'fire', colors: ['#f97316', '#ef4444', '#fde047'], sort: 30 },
  { key: 'g_night', kind: 'badge', name: 'Ночной', price: 300, style: 'glow', colors: ['#a855f7'], sort: 40 },
  { key: 'g_vinyl', kind: 'badge', name: 'Винил', price: 340, style: 'chrome', colors: ['#f1f5f9', '#94a3b8'], sort: 50 },
  { key: 'g_holo', kind: 'badge', name: 'Голограмма', price: 900, style: 'holo', colors: ['#67e8f9', '#f0abfc', '#fde68a'], sort: 60 },
  { key: 'g_crown', kind: 'badge', name: 'Король волны', price: 2200, style: 'holo', colors: ['#fde047', '#f59e0b', '#fb7185'], sort: 70 },
  { key: 'g_lvl10', kind: 'badge', name: 'Волна', price: 150, style: 'gradient', colors: ['#3b82f6', '#22d3ee'], sort: 5 },
  { key: 'g_lvl25', kind: 'badge', name: 'Ритм', price: 150, style: 'glow', colors: ['#ec4899'], sort: 6 },
  { key: 'g_lvl50', kind: 'badge', name: 'Пульсар', price: 150, style: 'holo', colors: ['#ef4444', '#f97316', '#fde047'], sort: 7 },
];
