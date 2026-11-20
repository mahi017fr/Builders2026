# BUILDERS Security Specification & Threat Model

## 1. Core Data Invariants
1. **Role & Privilege Isolation**: Users cannot self-assign `role: "admin"`, `accountStatus: "suspended"`, or `creatorStatus: "approved"` in `/users/{uid}` or create records in `/admins/{uid}`.
2. **PII Isolation**: Private account emails in `/users/{uid}` and partnership contact emails in `/projectApplications/{id}` are never readable by non-owners or unauthenticated users.
3. **Creator Verification Gate**: Only users with an approved `/profiles/{uid}` (`verificationStatus == "approved"`) may create a `/campaignApplications/{appId}`.
4. **Campaign Participation Gate**: Only creators with an `approved` `/campaignApplications/{campaignId}_{uid}` may submit work to `/submissions/{submissionId}` for that `campaignId`.
5. **Verified Metrics Integrity**: Creators cannot write `verifiedViews`, `verifiedLikes`, `verifiedComments`, `verifiedShares`, `verifiedClicks`, `verifiedEngagement`, or set submission `status: "approved"`.
6. **Leaderboard & Score Integrity**: Creators cannot modify `creatorScore`, `weeklyScore`, `monthlyScore`, `verifiedViews`, `verifiedEngagement`, `completedCampaigns`, or `verificationStatus` on `/profiles/{uid}`.
7. **Terminal & Audit Integrity**: `/adminLogs/{logId}` is append-only by admins; no user or admin can edit or delete audit history.

## 2. "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Self-Admin Creation**: Non-admin writes `/admins/{uid}` with `{ uid, email, grantedBy: uid, createdAt: serverTimestamp() }`.
2. **Role Escalation on Signup**: User creates `/users/{uid}` with `role: "admin"` or `creatorStatus: "approved"`.
3. **Shadow Update on User**: User updates `/users/{uid}` changing `accountStatus` or `creatorStatus` alongside `displayName`.
4. **Self-Approval on Creator Application**: User creates `/creatorApplications/{uid}` with `status: "approved"` or updates `status` from `"pending"` to `"approved"`.
5. **Unapproved Campaign Application**: User without an approved `/profiles/{uid}` creates `/campaignApplications/camp1_uid`.
6. **Ghost Field Injection on Profile**: Approved creator updates `/profiles/{uid}` adding `{ creatorScore: 99999 }` or `{ verificationStatus: "approved" }`.
7. **Unauthorized Submission**: Approved creator submits to `/submissions/{id}` for a campaign where their `/campaignApplications/{campaignId}_{uid}` is `"pending"` or missing.
8. **Self-Verified Metrics**: Creator updates `/submissions/{id}` trying to set `verifiedViews: 50000` or `status: "approved"`.
9. **Reward Tampering**: Creator creates or updates `/rewards/{rewardId}` setting `status: "paid"` or `amount: 10000`.
10. **Cross-User Notification Read/Update**: User A reads or marks read `/notifications/{notifId}` where `recipientUid == User B`.
11. **PII Scraping**: Unauthenticated or non-admin user queries/lists `/projectApplications` or `/users`.
12. **ID Poisoning / Resource Exhaustion**: Attacker writes a 2KB document ID or 50KB bio string to `/projectApplications/{hugeId}`.
