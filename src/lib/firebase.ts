import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, TwitterAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const twitterProvider = new TwitterAuthProvider();

/**
 * Sign in with X (Twitter). Flip to true once the Twitter provider is
 * enabled in the Firebase console (Authentication > Sign-in method >
 * Twitter) with the API Key + Secret from the BUILDERS Twitter app.
 * Until then the X button stays hidden and Google sign-in is the way in.
 */
export const X_SIGN_IN_ENABLED = false;

/**
 * X avatar URLs come back with a size suffix (_normal = 48px, _bigger,
 * _mini). Strip it to get the full-size original — the site shows these
 * photos large, and a 48px avatar would look blurry. Google photo URLs
 * have no such suffix, so this is a no-op for them.
 */
export function toFullSizeAvatar(url: string | null | undefined): string {
  if (!url) return '';
  const clean = url.replace(/_(normal|bigger|mini|400x400)(\.[a-z]+)(\?.*)?$/i, '$2$3');
  return /^https?:\/\//.test(clean) ? clean : url;
}

export const BOOTSTRAPPED_ADMIN_EMAIL = 'mahimahi2009ma@gmail.com';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  // The full diagnostic JSON stays in the console for debugging only.
  // The creator must never see raw JSON in a toast — give them a plain
  // message they can act on.
  const raw = error instanceof Error ? error.message : String(error);
  const friendly = /permission|insufficient/i.test(raw)
    ? `Permission denied${path ? ` (${operationType} ${path})` : ''}. Your account may not have access for this action — if it should, contact the owner.`
    : raw || 'Something went wrong. Please try again.';
  throw new Error(friendly);
}

let connectionTested = false;

export async function testFirestoreConnection(): Promise<boolean> {
  if (connectionTested) return true;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

void testFirestoreConnection();
