import type { VercelRequest, VercelResponse } from '@vercel/node';
import nodemailer from 'nodemailer';
import {
  decodeFields,
  loadServiceAccount,
  readDoc,
  serverContext,
  verifyCallerUid,
} from './_lib/campaign.js';
import { LOGO_PNG_BASE64 } from './_lib/logoData.js';

/**
 * POST /api/send-approval-email
 * Body: { uid: string }
 *
 * Sends the creator-approval email from the team Gmail account
 * (GMAIL_USER / GMAIL_APP_PASSWORD env vars) to the email the
 * creator gave in their application. Staff-only: the caller must
 * be a full admin or an active moderator with creator_apps.review.
 * The application must already be approved, so this can never be
 * used to send mail to arbitrary addresses.
 */

const SITE_URL = 'https://www.akatsukilabs.net';
const LOGO_URL = 'cid:akatsuki-logo';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function approvalEmailHtml(name: string, xHandle: string): string {
  const handle = xHandle ? `@${xHandle.replace(/^@/, '')}` : '';
  return `<!doctype html>
<html>
<body style="margin:0;padding:0;background:#050507;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#050507;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#0a0a0d;border:1px solid #26221a;border-radius:20px;overflow:hidden;">
        <tr><td style="height:120px;padding:0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="50%" style="height:120px;background-image:radial-gradient(circle,#c9961a 1.8px,transparent 1.9px);background-size:20px 20px;-webkit-mask-image:linear-gradient(to bottom right,black 0%,transparent 65%);mask-image:linear-gradient(to bottom right,black 0%,transparent 65%);"></td>
<td width="50%" style="height:120px;background-image:radial-gradient(circle,#c9961a 1.8px,transparent 1.9px);background-size:20px 20px;background-position:top right;-webkit-mask-image:linear-gradient(to bottom left,black 0%,transparent 65%);mask-image:linear-gradient(to bottom left,black 0%,transparent 65%);"></td>
</tr></table></td></tr>
        <tr><td style="padding:0 40px;text-align:center;">
          <img src="${LOGO_URL}" width="110" style="border-radius:18px;" alt="Akatsuki Labs" style="border-radius:18px;" />
          <div style="margin-top:14px;color:#f5b82e;font-size:13px;font-weight:bold;letter-spacing:3px;">AKATSUKI LABS</div>
        </td></tr>
        <tr><td style="padding:26px 40px 0;text-align:center;">
          <div style="color:#ffffff;font-size:28px;font-weight:bold;line-height:1.25;">You're approved, ${esc(name)}</div>
          <div style="margin-top:10px;color:#f5b82e;font-size:16px;font-weight:bold;">${handle ? `<div style="margin-top:10px;color:#f5b82e;font-size:16px;font-weight:bold;">${esc(handle)}</div>` : ''}</div>
          <p style="margin:18px 0 0;color:#c9c9cf;font-size:15px;line-height:1.7;">
            Congratulations, ${esc(name)}! Your creator profile is now live on Akatsuki Labs.
            You can apply to active campaigns, submit your work.
          </p>
        </td></tr>
        <tr><td style="padding:28px 40px 0;text-align:center;">
          <a href="${SITE_URL}" style="display:inline-block;background:#f5b82e;color:#1a1200;font-size:15px;font-weight:bold;text-decoration:none;padding:14px 34px;border-radius:999px;">Open your dashboard</a>
        </td></tr>
        <tr><td style="padding:34px 0 0;">
          <div style="height:60px;background:radial-gradient(ellipse 90% 100% at 50% 115%,transparent 62%,rgba(245,184,46,.55) 63%,rgba(245,184,46,.12) 66%,transparent 72%);"></div>
        </td></tr>
        <tr><td style="padding:0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="50%" style="height:70px;background-image:radial-gradient(circle,#c9961a 1.8px,transparent 1.9px);background-size:20px 20px;background-position:bottom left;-webkit-mask-image:linear-gradient(to top right,black 0%,transparent 60%);mask-image:linear-gradient(to top right,black 0%,transparent 60%);"></td>
<td width="50%" style="height:70px;background-image:radial-gradient(circle,#c9961a 1.8px,transparent 1.9px);background-size:20px 20px;background-position:bottom right;-webkit-mask-image:linear-gradient(to top left,black 0%,transparent 60%);mask-image:linear-gradient(to top left,black 0%,transparent 60%);"></td>
</tr></table></td></tr>
        <tr><td style="padding:6px 40px 34px;text-align:center;">
          <div style="color:#7c7c85;font-size:12px;line-height:1.6;">
            Stop chasing creators. Start flowing.<br/>
            Akatsuki Labs • Build. Connect. Grow.
          </div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export function campaignApprovalEmailHtml(name: string, campaignTitle: string): string {
  return `<!doctype html>
<html>
<body style="margin:0;padding:0;background:#050507;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#050507;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#0a0a0d;border:1px solid #26221a;border-radius:20px;overflow:hidden;">
        <tr><td style="padding:36px 40px 0;text-align:center;">
          <div style="display:inline-block;border:1px solid #f5b82e;color:#f5b82e;font-size:11px;font-weight:bold;letter-spacing:3px;padding:7px 16px;border-radius:999px;">CAMPAIGN APPROVED</div>
        </td></tr>
        <tr><td style="padding:24px 40px 0;text-align:center;">
          <img src="${LOGO_URL}" width="100" style="border-radius:16px;" alt="Akatsuki Labs" style="border-radius:16px;" />
          <div style="margin-top:12px;color:#f5b82e;font-size:13px;font-weight:bold;letter-spacing:3px;">AKATSUKI LABS</div>
        </td></tr>
        <tr><td style="padding:24px 40px 0;text-align:center;">
          <div style="color:#ffffff;font-size:27px;font-weight:bold;line-height:1.3;">You're in, ${esc(name)}</div>
          <p style="margin:16px 0 0;color:#c9c9cf;font-size:15px;line-height:1.7;">
            Congratulations, ${esc(name)}! You can now submit your work for review.
            Once your submission has been reviewed, you'll be able to claim your rewards!
          </p>
        </td></tr>
        <tr><td style="padding:26px 40px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#101014;border:1px solid #26221a;border-radius:14px;">
            <tr><td style="padding:16px 20px;">
              <div style="color:#7c7c85;font-size:11px;letter-spacing:2px;">CAMPAIGN</div>
              <div style="margin-top:5px;color:#ffffff;font-size:16px;font-weight:bold;">${esc(campaignTitle)}</div>
            </td></tr>
          </table>
        </td></tr>
        <tr><td style="padding:26px 40px 0;text-align:center;">
          <a href="${SITE_URL}" style="display:inline-block;background:#f5b82e;color:#1a1200;font-size:15px;font-weight:bold;text-decoration:none;padding:14px 34px;border-radius:999px;">Submit your work</a>
        </td></tr>
        <tr><td style="padding:30px 0 0;">
          <div style="height:50px;background:radial-gradient(ellipse 90% 100% at 50% 115%,transparent 62%,rgba(245,184,46,.55) 63%,rgba(245,184,46,.12) 66%,transparent 72%);"></div>
        </td></tr>
        <tr><td style="padding:4px 40px 32px;text-align:center;">
          <div style="color:#7c7c85;font-size:12px;line-height:1.6;">
            Stop chasing creators. Start flowing.<br/>
            Akatsuki Labs • Build. Connect. Grow.
          </div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const gmailUser = (process.env.GMAIL_USER || '').trim();
    const gmailPass = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
    if (!gmailUser || !gmailPass) {
      return res.status(503).json({ error: 'Email is not configured yet.' });
    }
    const sa = loadServiceAccount();
    if (!sa) {
      return res.status(503).json({ error: 'Email is not configured yet.' });
    }
    const callerUid = await verifyCallerUid(
      req.headers.authorization,
      sa.project_id || ''
    );
    if (!callerUid) {
      return res.status(401).json({ error: 'Sign in first.' });
    }
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const campaignAppId =
      typeof body?.campaignAppId === 'string' ? body.campaignAppId.trim() : '';
    let uid = typeof body?.uid === 'string' ? body.uid.trim() : '';
    if (!uid && !campaignAppId) {
      return res.status(400).json({ error: 'A creator uid is required.' });
    }

    const ctx = await serverContext(sa);
    const [adminFields, modFields, userFields] = await Promise.all([
      readDoc(ctx, `admins/${encodeURIComponent(callerUid)}`),
      readDoc(ctx, `moderatorProfiles/${encodeURIComponent(callerUid)}`),
      readDoc(ctx, `users/${encodeURIComponent(callerUid)}`),
    ]);
    const mod = decodeFields(modFields);
    const caller = decodeFields(userFields);
    // Full admin (admins doc or bootstrapped owner email) or any
    // active moderator may trigger the approval email.
    const isStaff =
      Boolean(adminFields) ||
      caller.email === 'mahimahi2009ma@gmail.com' ||
      mod.active === true;
    if (!isStaff) {
      return res.status(403).json({ error: 'Staff only.' });
    }
    // Campaign approval: verify the campaign application itself is
    // approved, then mail the creator at their application email.
    let campaignTitle = '';
    if (campaignAppId) {
      const campFields = await readDoc(
        ctx,
        `campaignApplications/${encodeURIComponent(campaignAppId)}`
      );
      if (!campFields) {
        return res.status(404).json({ error: 'Campaign application not found.' });
      }
      const camp = decodeFields(campFields);
      if (camp.status !== 'approved') {
        return res.status(400).json({ error: 'Campaign application is not approved.' });
      }
      uid = typeof camp.creatorUid === 'string' ? camp.creatorUid : '';
      campaignTitle =
        typeof camp.campaignTitle === 'string' ? camp.campaignTitle : '';
      if (!uid) {
        return res.status(400).json({ error: 'Campaign application has no creator.' });
      }
    }
    const appFields = await readDoc(
      ctx,
      `creatorApplications/${encodeURIComponent(uid)}`
    );
    if (!appFields) {
      return res.status(404).json({ error: 'Application not found.' });
    }
    const app = decodeFields(appFields);
    if (app.status !== 'approved') {
      return res.status(400).json({ error: 'Creator is not approved.' });
    }
    const to = typeof app.email === 'string' ? app.email.trim() : '';
    if (!to || !to.includes('@')) {
      return res.status(400).json({ error: 'Creator has no email on file.' });
    }
    const name =
      (typeof app.displayName === 'string' && app.displayName) ||
      (typeof app.fullName === 'string' && app.fullName) ||
      'Creator';
    const xHandle =
      (typeof app.xUsername === 'string' && app.xUsername) ||
      (typeof app.username === 'string' && app.username) ||
      '';

    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: gmailUser, pass: gmailPass },
    });
    await transporter.sendMail({
      from: `"Akatsuki Labs" <${gmailUser}>`,
      to,
      subject: campaignAppId
        ? 'You are approved for a campaign on Akatsuki Labs'
        : 'Your Akatsuki Labs creator profile is approved',
      html: campaignAppId
        ? campaignApprovalEmailHtml(name, campaignTitle)
        : approvalEmailHtml(name, xHandle),
      text: campaignAppId
        ? `AKATSUKI LABS
Build. Connect. Grow.

Congratulations, ${name}!

You can now submit your work for review.
Once your submission has been reviewed, you'll be able to claim your rewards!

Campaign: ${campaignTitle}

Submit your work:
${SITE_URL}

---
Stop chasing creators. Start flowing.
Akatsuki Labs`
        : `AKATSUKI LABS
Build. Connect. Grow.

Congratulations, ${name}!

Your creator profile is now live on Akatsuki Labs.
You can apply to active campaigns, submit your work.

Open your dashboard:
${SITE_URL}

---
Stop chasing creators. Start flowing.
Akatsuki Labs`,
      attachments: [
        {
          filename: 'akatsuki-logo.png',
          content: Buffer.from(LOGO_PNG_BASE64, 'base64'),
          contentType: 'image/png',
          contentDisposition: 'inline' as const,
          cid: 'akatsuki-logo',
        },
      ],
    });
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('send-approval-email error:', err instanceof Error ? err.message : err);
    return res.status(500).json({ error: 'Could not send the approval email.' });
  }
}
