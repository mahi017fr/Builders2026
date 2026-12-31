export const STAFF_PERMISSIONS = [
  'overview.view',
  'creator_apps.review',
  'creators.manage',
  'creators.metrics',
  'site.metrics',
  'projects.manage',
  'project_apps.review',
  'campaigns.manage',
  'campaign_apps.review',
  'submissions.review',
  'analytics.view',
  'leaderboard.view',
  'rewards.manage',
  'notifications.manage',
  'settings.manage',
  'audit.view',
  'moderators.manage',
] as const;

export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

export const STAFF_PERMISSION_LABELS: Record<StaffPermission, string> = {
  'overview.view': 'View overview',
  'creator_apps.review': 'Review creator applications',
  'creators.manage': 'Manage creators',
  'creators.metrics': 'Upload creator dashboard metrics',
  'site.metrics': 'Upload site total metrics',
  'projects.manage': 'Manage projects',
  'project_apps.review': 'Review project applications',
  'campaigns.manage': 'Manage campaigns',
  'campaign_apps.review': 'Review campaign applications',
  'submissions.review': 'Review submissions',
  'analytics.view': 'View analytics',
  'leaderboard.view': 'View leaderboard',
  'rewards.manage': 'Manage rewards',
  'notifications.manage': 'Manage notifications',
  'settings.manage': 'Manage admin settings',
  'audit.view': 'View audit logs',
  'moderators.manage': 'Manage moderators (owner only)',
};

export const STAFF_PERMISSION_PRESETS: Record<string, StaffPermission[]> = {
  'Reviewer': [
    'overview.view',
    'creator_apps.review',
    'project_apps.review',
    'campaign_apps.review',
    'submissions.review',
  ],
  'Creator manager': [
    'overview.view',
    'creator_apps.review',
    'creators.manage',
    'creators.metrics',
    'site.metrics',
    'leaderboard.view',
  ],
  'Campaign manager': [
    'overview.view',
    'projects.manage',
    'project_apps.review',
    'campaigns.manage',
    'campaign_apps.review',
    'submissions.review',
    'analytics.view',
    'rewards.manage',
  ],
  'Read only': ['overview.view', 'analytics.view', 'leaderboard.view', 'audit.view'],
};

// Every permission a moderator can hold. Full control grants all of
// these; moderators.manage stays owner-only and is never grantable.
export const ALL_MODERATOR_PERMISSIONS: StaffPermission[] = STAFF_PERMISSIONS.filter(
  (p) => p !== 'moderators.manage'
);

export interface ModeratorProfile {
  uid: string;
  username: string;
  displayName: string;
  permissions: StaffPermission[];
  /** Owner-granted: almost everything the owner can do (see rules
   *  isFullControl). Moderator management stays owner-only. */
  fullControl?: boolean;
  active: boolean;
  createdBy: string;
  createdAt: any;
  updatedAt: any;
}

export const MODERATOR_EMAIL_DOMAIN = 'moderator.akatsukilabs.app';

export function moderatorEmailForUsername(username: string): string {
  // Accept every shape a moderator might type or be shown: bare
  // username, @username (the UI displays moderators as @username),
  // any case, stray spaces, or the full synthetic email. The create
  // endpoint stores `${username}@moderator.akatsukilabs.app` with the
  // username trimmed, lowercased and stripped of a leading @, so the
  // login side must canonicalise to exactly that address.
  const localPart = username
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/^@+/, '')
    .split('@')[0];
  return `${localPart}@${MODERATOR_EMAIL_DOMAIN}`;
}

/**
 * Resolve the Admin Sign In identifier to the Firebase Auth email.
 * Owner/full admin signs in with a real email; a moderator signs in
 * with a username, which may be typed bare, as @username, or as the
 * full synthetic moderator email. A leading @ must NOT make the
 * identifier be treated as an email address — that was the bug that
 * showed "Wrong username/email or password" for @username logins.
 */
export function adminLoginEmailForIdentifier(identifier: string): string {
  const clean = identifier.trim().toLowerCase().replace(/\s+/g, '');
  const withoutLeadingAt = clean.replace(/^@+/, '');
  if (!withoutLeadingAt.includes('@')) {
    return moderatorEmailForUsername(withoutLeadingAt);
  }
  const [localPart, ...domainParts] = withoutLeadingAt.split('@');
  if (domainParts.join('@') === MODERATOR_EMAIL_DOMAIN) {
    return moderatorEmailForUsername(localPart);
  }
  return withoutLeadingAt;
}

export function isStaffPermission(value: unknown): value is StaffPermission {
  return typeof value === 'string' && (STAFF_PERMISSIONS as readonly string[]).includes(value);
}
