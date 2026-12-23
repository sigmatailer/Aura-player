import type { CloudUser } from "../store/useAuthStore";
export function mergeAccount(base: CloudUser, data: Record<string, any>) {
  const result = { ...base };
  for (const k of [
    "banner",

    "nicknameFont",
    "nicknameEffect",
    "profileColor",
    "bio",
    "status",
    "discord",
    "telegram",
    "website",
    "pinnedTrackId",
    "pinnedTrackTitle",
    "pinnedTrackArtist",
    "pinnedTrackCover",
  ] as const)
    if (typeof data[k] === "string") Object.assign(result, { [k]: data[k] });
  const bg = data.bgUrl || data.bg_url;
  if (typeof bg === "string" && /^(https?:\/\/|data:(image|video)\/|\/api\/files\/)/i.test(bg.trim()))
    result.bgUrl = bg.trim();
  if ("decor" in data) result.decor = data.decor || {};
  if (
    typeof data.avatar === "string" &&
    ((/^https?:/.test(data.avatar) &&
      !data.avatar.includes("/api/files/users/") &&
      !data.avatar.includes("/api/files/_pb_users_auth_/")) ||
      !base.avatar)
  )
    result.avatar = data.avatar;
  return result;
}
