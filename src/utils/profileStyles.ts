import React from 'react';

/* ---------- nickname fonts ---------- */

/** Every font here has Cyrillic, so Russian nicknames keep the look too */
const FONT_DEFS = [
  { id: 'default', label: 'Default', family: 'var(--font-family, sans-serif)' },
  { id: 'caveat', label: 'Caveat', family: "'Caveat', cursive" },
  { id: 'spray', label: 'Spray', family: "'Permanent Marker', cursive" },
  { id: 'beastly', label: 'Beastly', family: "'Creepster', cursive" },
  { id: 'pixel', label: 'Pixel', family: "'Press Start 2P', monospace" },
  { id: 'retro', label: 'Retro', family: "'Righteous', cursive" },
  { id: 'glitch', label: 'Glitch', family: "'Rubik Glitch', sans-serif" },
  { id: 'wetpaint', label: 'Wet Paint', family: "'Rubik Wet Paint', sans-serif" },
  { id: 'moonrocks', label: 'Moonrocks', family: "'Rubik Moonrocks', sans-serif" },
  { id: 'burned', label: 'Burned', family: "'Rubik Burned', sans-serif" },
  { id: 'mono', label: 'Mono', family: "'Rubik Mono One', sans-serif" },
  { id: 'unbounded', label: 'Unbounded', family: "'Unbounded', sans-serif" },
  { id: 'russo', label: 'Russo', family: "'Russo One', sans-serif" },
  { id: 'pacifico', label: 'Pacifico', family: "'Pacifico', cursive" },
  { id: 'script', label: 'Script', family: "'Bad Script', cursive" },
] as const;

export type NicknameFont = typeof FONT_DEFS[number]['id'];

export const NICKNAME_FONTS: { id: NicknameFont; label: string; previewFont: string }[] =
  FONT_DEFS.map(f => ({ id: f.id, label: f.label, previewFont: f.family }));

export function getNicknameFontClass(font?: string): string {
  return FONT_DEFS.some(f => f.id === font) ? `font-nick-${font}` : 'font-nick-default';
}

export function getNicknameFontFamily(font?: string): string {
  const def = FONT_DEFS.find(f => f.id === font);
  return def && def.id !== 'default' ? def.family : 'inherit';
}

/* ---------- nickname effects ---------- */

const EFFECT_DEFS = [
  { id: 'none', label: 'Обычный' },
  { id: 'animated', label: 'Animated' },
  { id: 'neon', label: 'Neon' },
  { id: 'cartoon', label: 'Cartoon' },
  { id: 'highlight', label: 'Highlight' },
  { id: '3d', label: '3D' },
  { id: 'retro', label: 'Retro' },
  { id: 'glitch', label: 'Glitch' },
  { id: 'fire', label: 'Fire' },
  { id: 'gold', label: 'Gold' },
  { id: 'chrome', label: 'Chrome' },
  { id: 'holo', label: 'Holo' },
  { id: 'ice', label: 'Ice' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'vapor', label: 'Vapor' },
  { id: 'poster', label: 'Poster' },
  { id: 'outline', label: 'Outline' },
] as const;

export type NicknameEffect = typeof EFFECT_DEFS[number]['id'];

export const NICKNAME_EFFECTS: { id: NicknameEffect; label: string }[] = EFFECT_DEFS.map(e => ({ id: e.id, label: e.label }));

/** Text painted with a gradient (the letters show the gradient) */
const gradientText = (image: string, extra: React.CSSProperties = {}): React.CSSProperties => ({
  backgroundImage: image,
  WebkitBackgroundClip: 'text',
  backgroundClip: 'text',
  WebkitTextFillColor: 'transparent',
  display: 'inline-block',
  ...extra,
});

export function getNicknameEffectStyle(effect?: string): React.CSSProperties {
  switch (effect) {
    case 'animated':
      return gradientText('linear-gradient(90deg, #ec4899, #8b5cf6, #3b82f6, #06b6d4, #ec4899)', {
        backgroundSize: '250% 100%',
        animation: 'rainbow-text 3s linear infinite',
      });
    case 'neon':
      return {
        color: '#ffffff',
        textShadow: '0 0 5px #c084fc, 0 0 10px #a855f7, 0 0 20px #9333ea, 0 0 35px #7e22ce'
      };
    case 'cartoon':
      return {
        color: '#facc15',
        WebkitTextStroke: '1.2px #000000',
        textShadow: '2px 2px 0px #000000',
        fontWeight: 900
      };
    case 'highlight':
      return {
        display: 'inline-block',
        padding: '1px 8px',
        borderRadius: '8px',
        backgroundColor: 'rgba(59, 130, 246, 0.25)',
        border: '1px solid rgba(59, 130, 246, 0.5)',
        color: '#93c5fd'
      };
    case '3d':
      return {
        color: '#f8fafc',
        textShadow: '0 1px 0 #94a3b8, 0 2px 0 #64748b, 0 3px 0 #475569, 0 4px 6px rgba(0,0,0,0.6)'
      };
    case 'retro':
      return {
        textShadow: '2px 0 0 #06b6d4, -2px 0 0 #f43f5e'
      };
    // twitching red / cyan copies, like a broken screen
    case 'glitch':
      return {
        color: '#ffffff',
        display: 'inline-block',
        animation: 'nick-glitch 2.4s steps(1) infinite',
      };
    // yellow-to-red flame, flickering glow
    case 'fire':
      return gradientText('linear-gradient(0deg, #ff2d00 0%, #ff8a00 45%, #ffe600 100%)', {
        animation: 'nick-flicker 1.4s ease-in-out infinite',
      });
    // gold with a light running across
    case 'gold':
      return gradientText('linear-gradient(110deg, #9a6b12 0%, #f9e27d 22%, #c8952b 40%, #fff6c4 50%, #c8952b 60%, #f9e27d 78%, #9a6b12 100%)', {
        backgroundSize: '250% 100%',
        animation: 'nick-shine 3.5s linear infinite',
        filter: 'drop-shadow(0 1px 0 rgba(0,0,0,0.5))',
      });
    // polished metal
    case 'chrome':
      return gradientText('linear-gradient(180deg, #ffffff 0%, #e4e4e7 40%, #71717a 50%, #d4d4d8 58%, #ffffff 100%)', {
        filter: 'drop-shadow(0 1px 0 rgba(0,0,0,0.6)) drop-shadow(0 0 6px rgba(255,255,255,0.25))',
      });
    // holographic pastel, slowly shifting
    case 'holo':
      return gradientText('linear-gradient(90deg, #ff9ee6, #a0e9ff, #c1a0ff, #9effc5, #fff3a0, #ff9ee6)', {
        backgroundSize: '300% 100%',
        animation: 'rainbow-text 6s linear infinite',
        filter: 'drop-shadow(0 0 6px rgba(255,255,255,0.35))',
      });
    // frosty blue with a cold glow
    case 'ice':
      return gradientText('linear-gradient(180deg, #ffffff 0%, #bae6fd 45%, #38bdf8 100%)', {
        filter: 'drop-shadow(0 0 6px rgba(56,189,248,0.6))',
      });
    // a pink neon sign, breathing
    case 'pulse':
      return {
        color: '#ffffff',
        animation: 'nick-neon-pulse 1.8s ease-in-out infinite',
      };
    // vaporwave: pink with cyan and violet copies behind
    case 'vapor':
      return {
        color: '#ff71ce',
        textShadow: '3px 3px 0 #01cdfe, 6px 6px 0 #b967ff'
      };
    // a long hard shadow, like an old poster
    case 'poster':
      return {
        color: '#ffffff',
        textShadow: '1px 1px 0 #f43f5e, 2px 2px 0 #f43f5e, 3px 3px 0 #e11d48, 4px 4px 0 #e11d48, 5px 5px 0 #be123c, 6px 6px 0 #be123c, 7px 7px 10px rgba(0,0,0,0.5)'
      };
    // hollow letters, only the glowing outline
    case 'outline':
      return {
        color: 'transparent',
        WebkitTextFillColor: 'transparent',
        WebkitTextStroke: '1.3px #ffffff',
        textShadow: '0 0 10px rgba(255,255,255,0.45)'
      };
    default:
      return {};
  }
}

export const PROFILE_COLORS = [
  { id: 'none', label: 'По умолчанию', value: '' },
  { id: 'red', label: 'Красный', value: '#ef4444' },
  { id: 'orange', label: 'Оранжевый', value: '#ea580c' },
  { id: 'yellow', label: 'Желтый', value: '#eab308' },
  { id: 'green', label: 'Зеленый', value: '#22c55e' },
  { id: 'cyan', label: 'Бирюзовый', value: '#06b6d4' },
  { id: 'sky', label: 'Голубой', value: '#0ea5e9' },
  { id: 'blue', label: 'Синий', value: '#3b82f6' },
  { id: 'purple', label: 'Фиолетовый', value: '#6366f1' },
  { id: 'pink', label: 'Розовый', value: '#ec4899' },
  { id: 'coral', label: 'Коралл', value: '#fb7185' },
  { id: 'amber', label: 'Мёд', value: '#f59e0b' },
  { id: 'lime', label: 'Лайм', value: '#a3e635' },
  { id: 'mint', label: 'Мята', value: '#2dd4bf' },
  { id: 'lilac', label: 'Сирень', value: '#c084fc' },
  { id: 'silver', label: 'Серебро', value: '#94a3b8' },
];

export const DEFAULT_PROFILE_COLOR = '#6366f1';
export const normalizeProfileColor = (color?: string) =>
  typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : '';
