import { pocketBaseService } from './PocketBaseService';
import type { CloudUser } from '../store/useAuthStore';
import { economyFor, type Economy } from '../utils/levels';
const isLocalTrackId = (id: string) => /^[0-9a-f]{1,16}$/i.test(id);

import { totalsFromEvents, type ListeningEvent, type ListeningTotals } from '../utils/listeningTotals';

/**
 * Admin panel requests (Настройки → Админка) and the few public reads the app needs from the
 * same collections (announcements, bans, hidden profiles). Server side: scripts/setup_admin.cjs
 * and server/pb_hooks; every write is also checked there.
 */

const pb = () => pocketBaseService.pb;
const q = (s: string) => s.replace(/["\\]/g, '');
const pbDate = (d: Date) => d.toISOString().replace('T', ' ');

export interface Grant { id: string; amount: number; reason: string; by?: string; byName?: string; created: string }
export interface OwnedRow { id: string; decoration: string; name: string; kind: string; price: number; gift: boolean; created: string }
export interface Moderation { id: string; banned: boolean; hidden: boolean; reason: string }
export interface StaffRow { id: string; user: CloudUser; role: 'owner' | 'admin' }
export interface Announcement { id: string; title: string; body: string; kind: 'banner' | 'toast'; link: string; active: boolean; created: string }

export interface UserDetails {
  user: CloudUser;
  plays: number;
  seconds: number;
  economy: Economy;
  grants: Grant[];
  owned: OwnedRow[];
  moderation: Moderation | null;
  completed: number;
  skipped: number;
  topTracks: { title: string; artist: string; plays: number; seconds: number }[];
}

export interface ServiceStats {
  totalUsers: number;
  newToday: number;
  new7: number;
  new30: number;
  /** registrations per day, oldest first, last 14 days */
  perDay: { day: string; count: number }[];
  onlineNow: number;
  playingNow: { user: string; title: string; artist: string }[];
  purchases: number;
  gifts: number;
  acoinSpent: number;
  topItems: { name: string; count: number }[];
  topTracks: { title: string; artist: string; plays: number; listeners: number }[];
  topArtists: { name: string; plays: number }[];
  /** Listening events used to calculate the totals. */
  eventsRead: number;
  plays: number;
  seconds: number;
  players: { id: string; name: string; username: string; plays: number; seconds: number }[];
}

const toUser = (r: any): CloudUser => pocketBaseService.formatUserRecord(r);

export const adminService = {
  resetPassword(userId: string): Promise<{ password: string }> {
    return pb().send(`/api/aura/admin/users/${encodeURIComponent(userId)}/reset-password`, { method: 'POST' });
  },
  /* ---------------- people ---------------- */
  async searchUsers(text: string): Promise<CloudUser[]> {
    const t = q(text.trim().replace(/^@/, ''));
    const res = await pb().collection('users').getList(1, 40, {
      filter: t ? `username ~ "${t}" || name ~ "${t}" || id = "${t}"` : undefined,
      sort: '-created',
      requestKey: null,
    });
    return Promise.all(res.items.map(async record => {
      const user = toUser(record);
      const cloud = await pocketBaseService.getCloudCustomization(user.id);
      return { ...user, avatarFallback: user.avatar, ...(cloud?.avatar ? { avatar: cloud.avatar } : {}) };
    }));
  },

  async userDetails(user: CloudUser): Promise<UserDetails> {
    await pocketBaseService.refreshTokenIfNeeded();
    const [listening, owned, grants, moderation] = await Promise.all([
      readListening(user.id),
      pb().collection('decoration_owned').getFullList({ filter: `user = "${user.id}"`, expand: 'decoration', sort: '-created', requestKey: null }).catch(() => [] as any[]),
      pb().collection('acoin_grants').getFullList({ filter: `user = "${user.id}"`, expand: 'by', sort: '-created', requestKey: null }).catch(() => [] as any[]),
      this.moderationOf(user.id),
    ]);
    const ownedRows: OwnedRow[] = owned.map((r: any) => ({
      id: r.id, decoration: r.decoration, name: r.expand?.decoration?.name || 'Удалённое украшение', kind: r.expand?.decoration?.kind || '',
      price: Number(r.price) || 0, gift: !!r.gift, created: r.created,
    }));
    const grantRows: Grant[] = grants.map((r: any) => ({
      id: r.id, amount: Number(r.amount) || 0, reason: r.reason || '', by: r.by, byName: r.expand?.by?.username || r.expand?.by?.name, created: r.created,
    }));
    const spent = ownedRows.reduce((s, o) => s + o.price, 0);
    const granted = grantRows.reduce((s, g) => s + g.amount, 0);
    const totals = listening.totalsByUser[user.id] || totalsFromEvents([]);
    const { plays, seconds, completed, skipped } = totals;
    const topTracks = Object.values(totals.perTrack).filter(t => t.plays > 0)
      .sort((a, b) => b.plays - a.plays || b.seconds - a.seconds).slice(0, 8);
    return { user, plays, seconds, completed, skipped, topTracks, economy: economyFor(totals, spent, granted), grants: grantRows, owned: ownedRows, moderation };
  },

  grant(userId: string, amount: number, reason: string) {
    return pb().collection('acoin_grants').create({ user: userId, amount: Math.round(amount), reason: reason.trim() }, { requestKey: null });
  },
  deleteGrant(id: string) {
    return pb().collection('acoin_grants').delete(id, { requestKey: null });
  },

  gift(userId: string, decorationId: string) {
    return pb().collection('decoration_owned').create({ user: userId, decoration: decorationId, price: 0, gift: true }, { requestKey: null });
  },
  revokeOwned(id: string) {
    return pb().collection('decoration_owned').delete(id, { requestKey: null });
  },

  /* ---------------- bans and hidden profiles ---------------- */
  async moderationOf(userId: string): Promise<Moderation | null> {
    try {
      const r: any = await pb().collection('user_moderation').getFirstListItem(`user = "${userId}"`, { requestKey: null });
      return { id: r.id, banned: !!r.banned, hidden: !!r.hidden, reason: r.reason || '' };
    } catch {
      return null;
    }
  },
  async setModeration(userId: string, patch: Partial<Pick<Moderation, 'banned' | 'hidden' | 'reason'>>): Promise<Moderation> {
    const cur = await this.moderationOf(userId);
    const r: any = cur
      ? await pb().collection('user_moderation').update(cur.id, patch, { requestKey: null })
      : await pb().collection('user_moderation').create({ user: userId, banned: false, hidden: false, reason: '', ...patch }, { requestKey: null });
    window.dispatchEvent(new CustomEvent('aura-moderation-changed', { detail: userId }));
    return { id: r.id, banned: !!r.banned, hidden: !!r.hidden, reason: r.reason || '' };
  },

  /* ---------------- admins ---------------- */
  async listStaff(): Promise<StaffRow[]> {
    const list = await pb().collection('aura_staff').getFullList({ expand: 'user', requestKey: null });
    return list
      .filter((r: any) => r.expand?.user)
      .map((r: any) => ({ id: r.id, user: toUser(r.expand.user), role: r.role === 'admin' ? 'admin' as const : 'owner' as const }))
      .sort((a, b) => (a.role === b.role ? 0 : a.role === 'owner' ? -1 : 1));
  },
  addStaff(userId: string) {
    return pb().collection('aura_staff').create({ user: userId, role: 'admin' }, { requestKey: null });
  },
  removeStaff(id: string) {
    return pb().collection('aura_staff').delete(id, { requestKey: null });
  },

  /* ---------------- announcements ---------------- */
  async listAnnouncements(): Promise<Announcement[]> {
    const list = await pb().collection('announcements').getFullList({ sort: '-created', requestKey: null });
    return list.map(toAnnouncement);
  },
  async activeAnnouncements(): Promise<Announcement[]> {
    try {
      const list = await pb().collection('announcements').getFullList({ filter: 'active = true', sort: '-created', requestKey: null });
      return list.map(toAnnouncement);
    } catch {
      return [];
    }
  },
  async createAnnouncement(a: Pick<Announcement, 'title' | 'body' | 'kind' | 'link'>) {
    return toAnnouncement(await pb().collection('announcements').create({ ...a, active: true }, { requestKey: null }));
  },
  async setAnnouncementActive(id: string, active: boolean) {
    return toAnnouncement(await pb().collection('announcements').update(id, { active }, { requestKey: null }));
  },
  deleteAnnouncement(id: string) {
    return pb().collection('announcements').delete(id, { requestKey: null });
  },

  /* ---------------- service statistics ---------------- */
  async stats(): Promise<ServiceStats> {
    await pocketBaseService.refreshTokenIfNeeded();
    const now = Date.now();
    const day = 86_400_000;
    const [users, devices, owned, catalog, listening] = await Promise.all([
      pb().collection('users').getFullList({ fields: 'id,name,username,created', batch: 500, requestKey: null }),
      pb().collection('device_sync').getFullList({
        filter: `updated >= "${pbDate(new Date(now - 5 * 60_000))}"`,
        fields: 'user,updated,is_playing,title,artist', requestKey: null,
      }).catch(() => [] as any[]),
      pb().collection('decoration_owned').getFullList({ fields: 'decoration,price,gift', batch: 500, requestKey: null }).catch(() => [] as any[]),
      pb().collection('decorations').getFullList({ fields: 'id,name', requestKey: null }).catch(() => [] as any[]),
      readListening(),
    ]);

    // registrations
    const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
    const created = users.map((u: any) => new Date(String(u.created).replace(' ', 'T')).getTime()).filter(Number.isFinite);
    const perDay: { day: string; count: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const from = startOfToday.getTime() - i * day;
      perDay.push({
        day: new Date(from).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }),
        count: created.filter(t => t >= from && t < from + day).length,
      });
    }

    // online: the app reports in every few seconds while it's open
    const onlineUsers = new Set<string>();
    const playing = new Map<string, { user: string; title: string; artist: string }>();
    for (const d of devices as any[]) {
      if (!d.user) continue;
      onlineUsers.add(d.user);
      if (d.is_playing && d.title && !playing.has(d.user)) playing.set(d.user, { user: d.user, title: d.title, artist: d.artist || '' });
    }

    // shop
    const names = new Map<string, string>((catalog as any[]).map(c => [c.id, c.name]));
    const itemCounts = new Map<string, number>();
    let acoinSpent = 0, gifts = 0;
    for (const o of owned as any[]) {
      acoinSpent += Number(o.price) || 0;
      if (o.gift) gifts++;
      itemCounts.set(o.decoration, (itemCounts.get(o.decoration) || 0) + 1);
    }
    const topItems = [...itemCounts.entries()]
      .map(([id, count]) => ({ name: names.get(id) || 'Удалённое украшение', count }))
      .sort((a, b) => b.count - a.count).slice(0, 8);

    // listening across everyone
    const tracks = new Map<string, { title: string; artist: string; plays: number; users: Set<string> }>();
    const artists = new Map<string, number>();
    const players = users.map(user => {
      const totals = listening.totalsByUser[user.id] || totalsFromEvents([]);
      for (const e of Object.values(totals.perTrack)) {
        if (!e.title || !e.plays || isLocalTrackId(e.trackId)) continue;
        const key = `${e.title.toLowerCase()}::${e.artist.toLowerCase()}`;
        const t = tracks.get(key) || { title: e.title, artist: e.artist, plays: 0, users: new Set<string>() };
        t.plays += e.plays;
        t.users.add(user.id);
        tracks.set(key, t);
        for (const a of e.artist.split(/,\s*|\s+(?:feat\.?|ft\.?)\s+|\s+&\s+/i).map(s => s.trim()).filter(Boolean)) {
          artists.set(a, (artists.get(a) || 0) + e.plays);
        }
      }
      return { id: user.id, name: String(user.name || user.username || ''), username: String(user.username || ''), plays: totals.plays, seconds: totals.seconds };
    }).sort((a, b) => b.seconds - a.seconds || b.plays - a.plays || a.id.localeCompare(b.id));

    return {
      totalUsers: users.length,
      newToday: created.filter(t => t >= startOfToday.getTime()).length,
      new7: created.filter(t => t >= now - 7 * day).length,
      new30: created.filter(t => t >= now - 30 * day).length,
      perDay,
      onlineNow: onlineUsers.size,
      playingNow: [...playing.values()],
      purchases: owned.length - gifts,
      gifts,
      acoinSpent,
      topItems,
      topTracks: [...tracks.values()].sort((a, b) => b.plays - a.plays).slice(0, 10)
        .map(t => ({ title: t.title, artist: t.artist, plays: t.plays, listeners: t.users.size })),
      topArtists: [...artists.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, plays]) => ({ name, plays })),
      eventsRead: listening.eventsRead,
      plays: players.reduce((sum, player) => sum + player.plays, 0),
      seconds: players.reduce((sum, player) => sum + player.seconds, 0),
      players,
    };
  },

  /** names for user ids (for "who is playing now") */
  async namesOf(ids: string[]): Promise<Map<string, CloudUser>> {
    const out = new Map<string, CloudUser>();
    if (!ids.length) return out;
    try {
      const list = await pb().collection('users').getFullList({ filter: ids.map(id => `id = "${q(id)}"`).join(' || '), requestKey: null });
      for (const r of list) out.set(r.id, toUser(r));
    } catch { /* names are optional */ }
    return out;
  },
};

const toAnnouncement = (r: any): Announcement => ({
  id: r.id, title: r.title || '', body: r.body || '', kind: r.kind === 'toast' ? 'toast' : 'banner',
  link: r.link || '', active: !!r.active, created: r.created,
});

async function readListening(userId?: string): Promise<{ eventsRead: number; totalsByUser: Record<string, ListeningTotals> }> {
  try {
    return await pb().send('/api/aura/admin/listening', { method: 'GET', query: userId ? { user: userId } : {}, requestKey: null });
  } catch (error: any) {
    // Older self-hosted servers can still serve the panel until their hooks are updated.
    if (error?.status !== 404) throw error;
  }
  const client = pb();
  const events = await client.collection('wave_analytics').getFullList<ListeningEvent & { user: string }>({
    filter: userId
      ? client.filter('user = {:id} && track_id != "__aura_user_card__"', { id: userId })
      : 'track_id != "__aura_user_card__"',
    fields: 'id,user,track_id,title,artist,listened_seconds,total_duration,is_completed,is_skipped,created,device_info',
    batch: 500,
    requestKey: null,
  });
  const groups: Record<string, ListeningEvent[]> = {};
  for (const event of events) (groups[event.user] ||= []).push(event);
  return { eventsRead: events.length, totalsByUser: Object.fromEntries(Object.entries(groups).map(([user, items]) => [user, totalsFromEvents(items)])) };
}

export const formatPbDate = (s?: string) => {
  if (!s) return '';
  const d = new Date(String(s).replace(' ', 'T'));
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
};

