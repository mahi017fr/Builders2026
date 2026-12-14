// Shared Firestore (REST) access for the AkatsukiLabs data scripts.
//
// Server-side only: uses the Firebase service account (jose SignJWT RS256
// -> oauth2 token -> Firestore REST), the same pattern as the migration/
// scripts and scripts/sync-creator-stats.mjs. The service account bypasses
// Firestore rules, which is why these scripts — and only these scripts —
// may write the `creators`, `campaignPosts` and `siteStats` collections.
//
// Key source (in order): FIREBASE_SERVICE_ACCOUNT env (JSON, GitHub
// Actions secret) or FIREBASE_SA_KEY_PATH / the default VM key file.
// Never log the key, never put it in a file this repo tracks.

import { readFile } from "node:fs/promises";

const FIREBASE_CONFIG = JSON.parse(
  await readFile(new URL("../../firebase-applet-config.json", import.meta.url), "utf8")
);
export const PROJECT_ID = FIREBASE_CONFIG.projectId;
export const DATABASE_ID = FIREBASE_CONFIG.firestoreDatabaseId || "(default)";

const SA_KEY_PATH =
  process.env.FIREBASE_SA_KEY_PATH ||
  "/home/hatch/workspace/browser_downloads/sess-2643976268/browser-download-20261203T132214.849635567Z-0-gen-lang-client-0498826206-firebase-adminsdk-fbsvc-51ab05b11a.json";

// GitHub/Vercel secrets are sometimes pasted with the PEM newlines escaped
// once ("\\n" after JSON.parse), twice ("\\\\n"), or with the whole JSON
// double-encoded. Collapse every escaped-newline form and re-wrap the
// base64 body so importPKCS8 always receives a clean PEM. Never log the key.
function normalizePrivateKey(key) {
  if (typeof key !== "string") return key;
  let k = key.trim();
  while (
    k.length >= 2 &&
    ((k.startsWith('"') && k.endsWith('"')) || (k.startsWith("'") && k.endsWith("'")))
  ) {
    k = k.slice(1, -1).trim();
  }
  k = k
    .replace(/\\+r\\+n/g, "\n")
    .replace(/\\+n/g, "\n")
    .replace(/\\+r/g, "\n")
    .replace(/\r\n?/g, "\n");
  const pem = k.match(/-----BEGIN ([^-]+)-----([\s\S]*?)-----END \1-----/);
  if (pem) {
    const label = pem[1].trim();
    const body = pem[2].replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/=]/g, "");
    if (body) {
      return `-----BEGIN ${label}-----\n${body.match(/.{1,64}/g).join("\n")}\n-----END ${label}-----\n`;
    }
    return k;
  }
  const body = k.replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/=]/g, "");
  if (body) {
    return `-----BEGIN PRIVATE KEY-----\n${body.match(/.{1,64}/g).join("\n")}\n-----END PRIVATE KEY-----\n`;
  }
  return k;
}

function normalizeServiceAccount(sa) {
  if (typeof sa?.private_key === "string") {
    sa.private_key = normalizePrivateKey(sa.private_key);
  }
  return sa;
}

function parseServiceAccount(raw) {
  let parsed = JSON.parse(raw);
  if (typeof parsed === "string") parsed = JSON.parse(parsed);
  return normalizeServiceAccount(parsed);
}

async function loadServiceAccount() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    try {
      const sa = parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT);
      if (sa.project_id === PROJECT_ID && sa.private_key && sa.client_email) return sa;
      throw new Error("FIREBASE_SERVICE_ACCOUNT is not a valid key for this project.");
    } catch (err) {
      throw new Error(`FIREBASE_SERVICE_ACCOUNT invalid: ${err.message}`);
    }
  }
  try {
    const sa = parseServiceAccount(await readFile(SA_KEY_PATH, "utf8"));
    if (sa.project_id !== PROJECT_ID) {
      throw new Error("Service-account key is for a different project.");
    }
    return sa;
  } catch (err) {
    throw new Error(
      `No service-account key found (set FIREBASE_SERVICE_ACCOUNT or FIREBASE_SA_KEY_PATH): ${err.message}`
    );
  }
}

let cachedToken = null;
let cachedTokenExp = 0;

export async function getAccessToken() {
  if (cachedToken && Date.now() < cachedTokenExp - 60_000) return cachedToken;
  const sa = await loadServiceAccount();
  const { SignJWT, importPKCS8 } = await import("jose");
  const now = Math.floor(Date.now() / 1000);
  const key = await importPKCS8(sa.private_key, "RS256");
  const jwt = await new SignJWT({ scope: "https://www.googleapis.com/auth/cloud-platform" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT", kid: sa.private_key_id })
    .setIssuer(sa.client_email)
    .setSubject(sa.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error("token exchange failed: " + (data.error_description || data.error || res.status));
  cachedToken = data.access_token;
  cachedTokenExp = Date.now() + 3500_000;
  return cachedToken;
}

export const firestoreBase = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents`;

// ---- Firestore value encoding / decoding ----
// encodeValue(undefined) returns null (the field is OMITTED by the caller:
// callers must skip undefined values — Firestore rejects them, and a
// missing field reads as "unknown", never as 0 or null).

export function encodeValue(v) {
  if (v === null) return { nullValue: null };
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") {
    return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  }
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encodeValue) } };
  if (typeof v === "object") return { mapValue: { fields: encodeFields(v) } };
  throw new Error(`cannot encode Firestore value of type ${typeof v}`);
}

export function encodeFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue; // unknown != 0/null: omit, never invent
    fields[k] = encodeValue(v);
  }
  return fields;
}

export function decodeValue(v) {
  if (!v || typeof v !== "object") return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("mapValue" in v) return decodeFields(v.mapValue.fields || {});
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(decodeValue);
  return null;
}

export function decodeFields(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields || {})) out[k] = decodeValue(v);
  return out;
}

export function docIdFromName(name) {
  const parts = String(name || "").split("/");
  return parts[parts.length - 1] || "";
}

async function fsFetch(url, options) {
  const token = await getAccessToken();
  const res = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(options?.headers || {}) },
    signal: AbortSignal.timeout(30_000),
  });
  return res;
}

/** List every doc in a collection (or subcollection path, e.g. `creators/{uid}/snapshots`). */
export async function listDocs(collectionPath, pageSize = 100) {
  const docs = [];
  let pageToken = "";
  for (let page = 0; page < 20; page++) {
    const url =
      `${firestoreBase}/${collectionPath}?pageSize=${pageSize}` +
      (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "");
    const res = await fsFetch(url, { method: "GET" });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`list ${collectionPath} failed (HTTP ${res.status}): ${body.slice(0, 200)}`);
    }
    const json = await res.json();
    for (const d of json.documents || []) {
      docs.push({ id: docIdFromName(d.name), ...decodeFields(d.fields || {}) });
    }
    pageToken = json.nextPageToken || "";
    if (!pageToken) break;
  }
  return docs;
}

/** Get one doc, decoded, or null when it does not exist. */
export async function getDocData(collectionPath, docId) {
  const url = `${firestoreBase}/${collectionPath}/${encodeURIComponent(docId)}`;
  const res = await fsFetch(url, { method: "GET" });
  if (res.status === 404) return null;
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`get ${collectionPath}/${docId} failed (HTTP ${res.status}): ${body.slice(0, 200)}`);
  }
  const json = await res.json();
  return { id: docIdFromName(json.name), ...decodeFields(json.fields || {}) };
}

/**
 * Write a whole doc (PATCH without updateMask = full replace of the fields
 * given). Callers always pass the complete doc, so nothing stale survives.
 */
export async function writeDoc(collectionPath, docId, data) {
  const url = `${firestoreBase}/${collectionPath}/${encodeURIComponent(docId)}`;
  const res = await fsFetch(url, {
    method: "PATCH",
    body: JSON.stringify({ fields: encodeFields(data) }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`write ${collectionPath}/${docId} failed (HTTP ${res.status}): ${body.slice(0, 200)}`);
  }
  return true;
}

/**
 * Patch only the named top-level fields of a doc (updateMask). Used when
 * a doc carries fields this script must not touch (e.g. campaignPosts
 * metrics updates must never wipe campaignId / status / url).
 */
export async function patchDoc(collectionPath, docId, data, fieldPaths) {
  const mask = (fieldPaths || Object.keys(data))
    .map((p) => `updateMask.fieldPaths=${encodeURIComponent(p)}`)
    .join("&");
  const url = `${firestoreBase}/${collectionPath}/${encodeURIComponent(docId)}?${mask}`;
  const res = await fsFetch(url, {
    method: "PATCH",
    body: JSON.stringify({ fields: encodeFields(data) }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`patch ${collectionPath}/${docId} failed (HTTP ${res.status}): ${body.slice(0, 200)}`);
  }
  return true;
}

/** Today as YYYY-MM-DD (UTC — the snapshot date key). */
export function todayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}
