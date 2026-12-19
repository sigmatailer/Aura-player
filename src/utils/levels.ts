/**
 * Levels and the Acoin currency. Everything here is worked out from listening numbers, so the
 * same person shows the same level on every device and on every profile card:
 *
 *   XP     = 1 per minute heard + 3 per play + 2 per track heard to the end
 *   Level  = from XP; each next level costs a bit more than the one before (max 100)
 *   Acoin  = 1 per 2 minutes heard + a reward for every level reached
 *            (10 + 5 × level, and +250 on every tenth level)
 *   Balance = earned + Acoin given by admins − the price of everything bought
 */

export interface ListenStats {
  plays: number;
  seconds: number;
  completed: number;
}

export const MAX_LEVEL = 100;

export const xpFrom = (s: ListenStats) =>
  Math.floor(Math.max(0, s.seconds || 0) / 60) + Math.max(0, s.plays || 0) * 3 + Math.max(0, s.completed || 0) * 2;

/** XP to go from level `k` to `k + 1` */
export const xpForStep = (k: number) => Math.round(60 * Math.pow(k, 1.25));

/** Total XP needed to stand on `level` */
export const xpToReach = (level: number) => {
  let sum = 0;
  for (let k = 1; k < level; k++) sum += xpForStep(k);
  return sum;
};

export interface LevelInfo {
  level: number;
  xp: number;
  /** XP gathered inside the current level */
  into: number;
  /** XP the current level takes in all */
  need: number;
  /** 0…1 toward the next level */
  progress: number;
  isMax: boolean;
}

export function levelInfo(xp: number): LevelInfo {
  let level = 1;
  let rest = Math.max(0, Math.floor(xp));
  while (level < MAX_LEVEL && rest >= xpForStep(level)) {
    rest -= xpForStep(level);
    level++;
  }
  const isMax = level >= MAX_LEVEL;
  const need = isMax ? 1 : xpForStep(level);
  return { level, xp: Math.floor(xp), into: isMax ? need : rest, need, progress: isMax ? 1 : rest / need, isMax };
}

/** Notes given for reaching `level` (level 1 gives nothing) */
export const levelReward = (level: number) => (level < 2 ? 0 : 10 + 5 * level + (level % 10 === 0 ? 250 : 0));

export const levelRewardsUpTo = (level: number) => {
  let sum = 0;
  for (let l = 2; l <= level; l++) sum += levelReward(l);
  return sum;
};

export const notesFromListening = (seconds: number) => Math.floor(Math.max(0, seconds || 0) / 120);

export interface Economy extends LevelInfo {
  fromListening: number;
  fromLevels: number;
  earned: number;
  /** given (or taken, when negative) by an admin */
  granted: number;
  spent: number;
  balance: number;
}

export function economyFor(stats: ListenStats, spent: number, granted = 0): Economy {
  const info = levelInfo(xpFrom(stats));
  const fromListening = notesFromListening(stats.seconds);
  const fromLevels = levelRewardsUpTo(info.level);
  const earned = fromListening + fromLevels;
  return { ...info, fromListening, fromLevels, earned, granted, spent, balance: earned + granted - spent };
}

export interface LevelTier {
  name: string;
  color: string;
  /** a second colour for a gradient */
  color2: string;
}

const TIERS: Array<{ from: number } & LevelTier> = [
  { from: 75, name: 'Миф', color: '#f472b6', color2: '#818cf8' },
  { from: 50, name: 'Легенда', color: '#ef4444', color2: '#f97316' },
  { from: 35, name: 'Аудиофил', color: '#f59e0b', color2: '#fde047' },
  { from: 20, name: 'Знаток', color: '#a855f7', color2: '#ec4899' },
  { from: 10, name: 'Меломан', color: '#3b82f6', color2: '#22d3ee' },
  { from: 5, name: 'Слушатель', color: '#22c55e', color2: '#a3e635' },
  { from: 1, name: 'Новичок', color: '#9ca3af', color2: '#e5e7eb' },
];

export const levelTier = (level: number): LevelTier => TIERS.find(t => level >= t.from) || TIERS[TIERS.length - 1];

/** every rank from the first, with the level it starts at */
export const TIER_LIST = [...TIERS].reverse();

export const formatNotes = (n: number) => Math.round(n).toLocaleString('ru-RU');
