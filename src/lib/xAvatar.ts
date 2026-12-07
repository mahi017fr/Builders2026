// Automatic X avatar helpers (Dec 2026 re-scope).
//
// The automatic X avatar system: a creator's picture comes from their
// X account, never from a Gmail photo and never set by hand. This file
// carries the avatar logic that used to live in the retired old stats
// lib — the tracked-avatar map from the old collection is gone, so the
// only sources left are the stored photo (when it is already a real,
// non-Google picture) and the username-derived unavatar.io URL.
// Nothing here reads the old stats collection or the JSON fallback.

/** The X profile picture for a handle, derived from the username alone. */
export function unavatarUrl(username: string): string {
  const handle = (username || '').trim().replace(/^@/, '').toLowerCase();
  return handle ? `https://unavatar.io/twitter/${handle}` : '';
}

/** True when a stored avatar URL is a Google/Gmail photo — never shown. */
export function isGooglePhotoUrl(url: string | undefined): boolean {
  return typeof url === 'string' && url.includes('googleusercontent.com');
}

/**
 * Best-effort: give every loaded profile its X avatar, automatically.
 * A profile with a real stored photo that is not a Google picture keeps
 * it (samples keep their portraits); otherwise the X picture is derived
 * from the username alone (unavatar), so the picture appears the moment
 * the creator exists, with no sync run and no manual step.
 */
export function applyCreatorAvatars<
  T extends { username?: string; avatarUrl?: string },
>(profiles: T[]): T[] {
  if (profiles.length === 0) return profiles;
  for (const p of profiles) {
    const handle = (p.username || '').trim().replace(/^@/, '').toLowerCase();
    if (!handle) continue;
    const stored = p.avatarUrl || '';
    if (!stored || isGooglePhotoUrl(stored)) {
      p.avatarUrl = unavatarUrl(handle);
    }
  }
  return profiles;
}
