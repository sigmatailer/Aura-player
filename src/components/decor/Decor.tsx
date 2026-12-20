import React, { useEffect, useId, useMemo, useRef } from 'react';
import type { CSSProperties } from 'react';
import { ProfileMedia } from '../ProfileMedia';
import { equippedBadge, normalizeDesign, presetColors, type DecorLayer, type DecorSnapshot, type EquippedDecor } from '../../utils/decorations';
import { levelTier } from '../../utils/levels';
import acoinPng from '../../assets/acoin.png';

const colorVars = (d: Pick<DecorSnapshot, 'kind' | 'style' | 'colors'>): CSSProperties => {
  const c = d.colors?.length ? d.colors : presetColors(d.kind, d.style);
  const c1 = c[0] || '#a855f7';
  const c2 = c[1] || c1;
  const c3 = c[2] || c2;
  return { ['--c1' as any]: c1, ['--c2' as any]: c2, ['--c3' as any]: c3 };
};

/**
 * An avatar frame. Put it inside the avatar's own box (position: relative, round); `size` is the
 * avatar's diameter in px and sets how thick the ring is.
 */
const BuiltinFrame: React.FC<{ decor?: DecorSnapshot | null; size: number }> = ({ decor, size }) => {
  if (!decor) return null;
  if (decor.fileUrl) return <ProfileMedia src={decor.fileUrl} className="df-file" />;
  const style = decor.style || 'halo';
  const t = Math.max(1, size * normalizeDesign(decor.design).thickness / 100);
  const parts: Record<string, string[]> = {
    halo: ['glow', 'ring'],
    neon: ['glow', 'ring'],
    gold: ['glow', 'ring', 'ring sheen'],
    fire: ['glow', 'ring', 'sparks'],
    frost: ['glow', 'ring', 'sparks'],
    aurora: ['glow', 'ring'],
    orbit: ['ring', 'moon1', 'moon2'],
    rainbow: ['glow', 'ring'],
    pulse: ['wave1', 'wave2', 'ring'],
  };
  return (
    <span className={`df df-${style}`} style={{ ...colorVars(decor), ['--t' as any]: `${t}px` }} aria-hidden>
      {(parts[style] || parts.halo).map((p, i) => <i key={i} className={p} />)}
    </span>
  );
};

/** small seeded random numbers, so a banner's particles sit in the same places every time */
const seeded = (seedText: string) => {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) { h ^= seedText.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** A banner effect, laid over whatever banner the profile has. Its parent must be `relative`. */
const BuiltinBanner: React.FC<{ decor?: DecorSnapshot | null; dense?: number }> = ({ decor, dense = 1 }) => {
  const style = decor?.style || 'flow';
  const particles = useMemo(() => {
    if (!decor || decor.fileUrl) return [];
    const rnd = seeded(decor.id + style);
    const count = Math.round(({ snow: 34, rain: 46, stars: 40, sparkles: 18, hearts: 14, fireflies: 16 } as Record<string, number>)[style] * dense || 0);
    return Array.from({ length: count }, (_, i) => ({
      x: `${(rnd() * 100).toFixed(2)}%`,
      y: `${(rnd() * 100).toFixed(2)}%`,
      s: `${(style === 'rain' ? 2 : 1.5 + rnd() * 3).toFixed(1)}px`,
      d: `${(-rnd() * 10).toFixed(2)}s`,
      dur: `${(style === 'stars' ? 1.6 + rnd() * 2.6 : style === 'sparkles' ? 1.4 + rnd() * 1.8 : 6 + rnd() * 7).toFixed(2)}s`,
      alt: i % 2 === 1,
    }));
  }, [decor?.id, decor?.fileUrl, style, dense]);
  if (!decor) return null;
  if (decor.fileUrl) return <span className="dbn" aria-hidden><ProfileMedia src={decor.fileUrl} className="dbn-file" /></span>;

  const vars = colorVars(decor);
  const pv = (p: typeof particles[number]): CSSProperties => ({ ['--x' as any]: p.x, ['--y' as any]: p.y, ['--s' as any]: p.s, ['--d' as any]: p.d, ['--dur' as any]: p.dur });
  let inner: React.ReactNode = null;
  switch (style) {
    case 'aurora':
      inner = <><i className="blob b1" /><i className="blob b2" /><i className="blob b3" /></>;
      break;
    case 'snow': case 'rain': case 'hearts':
      inner = particles.map((p, i) => <i key={i} className="col" style={pv(p)} />);
      break;
    case 'stars':
      inner = <>{particles.map((p, i) => <i key={i} className="star" style={pv(p)} />)}<i className="shoot" /></>;
      break;
    case 'sparkles':
      inner = particles.map((p, i) => <i key={i} className="spark" style={{ ...pv(p), ['--sc' as any]: p.alt ? 'var(--c2)' : 'var(--c1)' }} />);
      break;
    case 'fireflies':
      inner = particles.map((p, i) => <i key={i} className="fly" style={pv(p)} />);
      break;
    case 'waves': {
      const path = 'M0 40 Q 50 10 100 40 T 200 40 T 300 40 T 400 40 V 80 H 0 Z';
      inner = <>
        <svg className="w1" viewBox="0 0 400 80" preserveAspectRatio="none"><path d={path} fill="var(--c1)" /></svg>
        <svg className="w2" viewBox="0 0 400 80" preserveAspectRatio="none" style={{ bottom: -8 }}><path d={path} fill="var(--c2)" /></svg>
      </>;
      break;
    }
    case 'scan':
      inner = <><i className="lines" /><i className="bar" /><i className="tint" /></>;
      break;
    default:
      inner = <i className="layer" />;
  }
  return <span className={`dbn dbn-${style}`} style={vars} aria-hidden>{inner}</span>;
};

/** One badge: a styled pill with its name, or an uploaded picture */
const BuiltinBadge: React.FC<{ decor: DecorSnapshot; title?: string }> = ({ decor, title }) => {
  if (decor.fileUrl) {
    return <ProfileMedia src={decor.fileUrl} alt={decor.name} className="dbg-file" title={title ?? decor.name} />;
  }
  return <span className={`dbg dbg-${decor.style || 'gradient'}`} style={colorVars(decor)} title={title ?? decor.name}>{decor.name}</span>;
};

const layerStyle = (layer: DecorLayer): CSSProperties => ({
  transform: `translate(${layer.x}%, ${layer.y}%) rotate(${layer.rotation}deg) scale(${layer.scale})`,
  opacity: layer.opacity, mixBlendMode: layer.blend, ['--decor-fit' as any]: layer.fit,
});

/** Both media layers and the built-in effect share the same renderer in the editor and profiles. */
const Composition: React.FC<{ decor: DecorSnapshot; children: React.ReactNode; title?: string }> = ({ decor, children, title }) => {
  const design = normalizeDesign(decor.design);
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => { root.current?.querySelectorAll('video').forEach(video => { video.playbackRate = design.speed; }); }, [design.speed]);
  const videoRate = (event: React.SyntheticEvent<HTMLSpanElement>) => {
    if (event.target instanceof HTMLVideoElement) event.target.playbackRate = design.speed;
  };

  return <span ref={root} className={`decor-composition decor-composition-${decor.kind} ${decor.kind === 'badge' && decor.fileUrl ? 'decor-picture-badge' : ''}`}
    style={{ ['--decor-speed' as any]: design.speed, ['--decor-radius' as any]: `${design.radius}%` }}
    title={title ?? decor.name} aria-hidden={decor.kind !== 'badge' || undefined} onLoadedMetadataCapture={videoRate}>
    {decor.fileUrl && <span className="decor-design-layer" style={layerStyle(design.media)}><ProfileMedia src={decor.fileUrl} className="decor-layer-media" /></span>}
    <span className={decor.kind === 'badge' && !decor.fileUrl ? 'decor-effect-badge' : 'decor-design-layer'} style={layerStyle(design.effect)}>
      {children}
      {decor.effectUrl && <ProfileMedia src={decor.effectUrl} className="decor-layer-media decor-uploaded-effect" />}
    </span>
  </span>;
};

export const AvatarFrame: React.FC<{ decor?: DecorSnapshot | null; size: number }> = ({ decor, size }) => !decor ? null : (
  <Composition decor={decor}>{(decor.style || (!decor.fileUrl && !decor.effectUrl)) && <BuiltinFrame decor={{ ...decor, fileUrl: undefined }} size={size} />}</Composition>
);
export const BannerDecor: React.FC<{ decor?: DecorSnapshot | null; dense?: number }> = ({ decor, dense }) => !decor ? null : (
  <Composition decor={decor}>{(decor.style || (!decor.fileUrl && !decor.effectUrl)) && <BuiltinBanner decor={{ ...decor, fileUrl: undefined }} dense={dense} />}</Composition>
);
export const Badge: React.FC<{ decor: DecorSnapshot; title?: string }> = ({ decor, title }) => (
  <Composition decor={decor} title={title}>{(decor.style || (!decor.fileUrl && !decor.effectUrl)) && <BuiltinBadge decor={{ ...decor, fileUrl: undefined }} title={title} />}</Composition>
);

export const BadgeRow: React.FC<{ decor?: EquippedDecor | null; className?: string }> = ({ decor, className = '' }) => {
  const badge = equippedBadge(decor);
  if (!badge) return null;
  return <span className={`inline-flex shrink-0 ${className}`}><Badge decor={badge} /></span>;
};

const useSvgId = () => useId().replace(/[^a-zA-Z0-9_-]/g, '');

/** #rrggbb mixed toward black by `amount` (0…1) */
const darken = (hex: string, amount: number) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const f = (v: number) => Math.round(v * (1 - amount)).toString(16).padStart(2, '0');
  return `#${f(n >> 16)}${f((n >> 8) & 255)}${f(n & 255)}`;
};

const SHIELD = 'M12 1.2 21.4 4.7c.5.2.9.6.9 1.2v6.4c0 6.1-4 10.6-9.6 13.2-.4.2-.9.2-1.3 0C5.7 22.9 1.7 18.4 1.7 12.3V5.9c0-.6.4-1 .9-1.2z';

/**
 * The level: a shield in the rank's colours with the number on it. `size` is its height in px.
 * Shown right of the nickname on every profile.
 */
export const LevelShield: React.FC<{ level?: number; size?: number; className?: string; dim?: boolean }> = ({ level, size = 26, className = '', dim }) => {
  const id = useSvgId();
  if (!level || level < 1) return null;
  const tier = levelTier(level);
  const digits = String(level).length;
  return (
    <span
      className={`lvl-shield inline-flex shrink-0 align-middle ${level >= 75 ? 'lvl-shield-myth' : ''} ${className}`}
      style={{ width: size * 24 / 27, height: size, ['--c1' as any]: tier.color, filter: dim ? 'grayscale(1) brightness(0.55)' : undefined }}
      title={`Уровень ${level} · ${tier.name}`}
    >
      <svg viewBox="0 0 24 27" width="100%" height="100%" aria-hidden>
        <defs>
          <linearGradient id={`${id}f`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={tier.color2} />
            <stop offset="55%" stopColor={tier.color} />
            <stop offset="100%" stopColor={darken(tier.color, 0.45)} />
          </linearGradient>
          <linearGradient id={`${id}g`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={SHIELD} fill={`url(#${id}f)`} />
        <path d={SHIELD} fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth="0.8" />
        <path d={SHIELD} fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="0.9" transform="translate(12 13.4) scale(0.8) translate(-12 -13.4)" />
        <path d="M3.4 6.3 12 3.1l8.6 3.2v3.2C15.4 8.4 8.6 8.4 3.4 11z" fill={`url(#${id}g)`} />
        <text
          x="12" y={digits >= 3 ? 16.6 : 17.4} textAnchor="middle"
          fontSize={digits >= 3 ? 8.2 : 10.5} fontWeight={900} fill="#fff"
          stroke="rgba(0,0,0,0.35)" strokeWidth="1.4" paintOrder="stroke"
          style={{ fontFamily: 'inherit', fontVariantNumeric: 'tabular-nums' }}
        >{level}</text>
      </svg>
    </span>
  );
};
/** kept for older call sites */
export const LevelChip = LevelShield;

/** The Acoin: the app icon's A on a black coin (src/assets/acoin.png, cut from app-icon.png) */
export const AcoinIcon: React.FC<{ size?: number; className?: string }> = ({ size = 16, className = '' }) => (
  <img
    src={acoinPng}
    alt="Acoin"
    width={size}
    height={size}
    draggable={false}
    className={`inline-block shrink-0 align-middle rounded-full ${className}`}
    style={{ width: size, height: size, boxShadow: '0 0 0 1px rgba(255,255,255,0.18)' }}
  />
);
