import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithCustomToken,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  toFullSizeAvatar,
  twitterProvider,
} from '../lib/firebase';
import {
  CreatorApplication,
  CreatorProfile,
  NotificationItem,
  UserAccount,
} from '../types/builders';
import { isPrivyXUser, type PrivyLinkState } from '../lib/privy';
import {
  isStaffPermission,
  STAFF_PERMISSIONS,
  type ModeratorProfile,
  type StaffPermission,
} from '../lib/staffPermissions';

interface AuthContextValue {
  firebaseUser: User | null;
  userAccount: UserAccount | null;
  creatorProfile: CreatorProfile | null;
  creatorApplication: CreatorApplication | null;
  notifications: NotificationItem[];
  unreadCount: number;
  isAdmin: boolean;
  isOwnerAdmin: boolean;
  isStaff: boolean;
  staffRole: 'owner' | 'admin' | 'moderator' | null;
  moderatorProfile: ModeratorProfile | null;
  staffPermissions: StaffPermission[];
  can: (permission: StaffPermission) => boolean;
  isLoading: boolean;
  signInWithGoogle: () => Promise<User>;
  signInWithX: () => Promise<User>;
  signInWithCustomToken: (
    firebaseToken: string,
    xIdentity?: {
      xUsername?: string;
      xAvatarUrl?: string;
      displayName?: string;
      needsXLink?: boolean;
      googleLinked?: boolean;
      googleEmail?: string;
    }
  ) => Promise<User>;
  /** Privy link state: X is mandatory, Google optional (2026-12-28). */
  privyLink: PrivyLinkState;
  setPrivyLink: (state: PrivyLinkState) => void;
  signInEmail: (email: string, password: string) => Promise<void>;
  signUpEmail: (email: string, password: string, displayName: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  resetPasswordEmail: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUserRecords: () => Promise<void>;
  registerPrivyLogout: (fn: (() => Promise<void>) | null) => void;
  autoSyncBlockedRef: React.MutableRefObject<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [creatorProfile, setCreatorProfile] = useState<CreatorProfile | null>(null);
  const [creatorApplication, setCreatorApplication] =
    useState<CreatorApplication | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [isAdminDoc, setIsAdminDoc] = useState(false);
  const [moderatorProfile, setModeratorProfile] = useState<ModeratorProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [privyLink, setPrivyLink] = useState<PrivyLinkState>({
    needsXLink: false,
    googleLinked: false,
    googleEmail: '',
    xLinked: false,
  });
  const privyLogoutRef = useRef<(() => Promise<void>) | null>(null);
  const autoSyncBlockedRef = useRef(false);

  const registerPrivyLogout = useCallback((fn: (() => Promise<void>) | null) => {
    privyLogoutRef.current = fn;
  }, []);

  const isBootstrappedAdmin =
    Boolean(firebaseUser?.emailVerified) &&
    firebaseUser?.email === BOOTSTRAPPED_ADMIN_EMAIL;
  const isAdmin = isBootstrappedAdmin || isAdminDoc;
  const activeModeratorProfile =
    moderatorProfile?.active && moderatorProfile.uid === firebaseUser?.uid
      ? moderatorProfile
      : null;
  const staffPermissions: StaffPermission[] = isAdmin
    ? [...STAFF_PERMISSIONS]
    : (activeModeratorProfile?.permissions || []).filter(isStaffPermission);
  const isStaff = isAdmin || Boolean(activeModeratorProfile);
  const staffRole = isBootstrappedAdmin
    ? 'owner'
    : isAdminDoc
      ? 'admin'
      : activeModeratorProfile
        ? 'moderator'
        : null;
  const can = useCallback(
    (permission: StaffPermission) => isAdmin || staffPermissions.includes(permission),
    // staffPermissions is derived from the profile snapshot below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isAdmin, moderatorProfile, firebaseUser?.uid]
  );

  // Creates the `users/{uid}` account doc on first sign-in — and, for X
  // users, keeps their X identity on it automatically: the verified X
  // handle + X avatar arrive with the sign-in (from the bridge), so the
  // profile picture follows the username/X login by itself, on every
  // device, with no manual step. When the doc already exists, a fresh
  // X sign-in refreshes the stored X avatar/handle so it never goes
  // stale and a doc created before this fix gets its picture filled in.
  const ensureUserDoc = useCallback(
    async (
      user: User,
      xIdentity?: { xUsername?: string; xAvatarUrl?: string; displayName?: string }
    ) => {
      // X users (Privy) have no real email, so emailVerified is false for
      // them — but the X OAuth IS their verification, so their account doc
      // must still be created. Only email/password users need the gate.
      if (!user.emailVerified && !isPrivyXUser(user)) return;
      if (user.email?.endsWith('@moderator.akatsukilabs.app')) {
        // A moderator's staff access comes from moderatorProfiles, not
        // the admins registry. Never let this lookup throw: it runs
        // right after a successful password sign-in, and a throw here
        // was surfaced to the moderator as "wrong password".
        try {
          const adminSnap = await getDoc(doc(db, 'admins', user.uid));
          setIsAdminDoc(adminSnap.exists());
        } catch {
          setIsAdminDoc(false);
        }
        return;
      }
      const userRef = doc(db, 'users', user.uid);
      try {
        const snap = await getDoc(userRef);
        const xAvatar = toFullSizeAvatar(xIdentity?.xAvatarUrl || '');
        const xHandle = (xIdentity?.xUsername || '')
          .trim()
          .replace(/^@/, '')
          .toLowerCase();
        if (!snap.exists()) {
          const newAccount: Record<string, unknown> = {
            uid: user.uid,
            email: user.email || `${user.uid}@users.builders`,
            displayName:
              xIdentity?.displayName || user.displayName || 'Creator',
            role: 'creator',
            accountStatus: 'active',
            creatorStatus: 'none',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (xHandle) newAccount.xUsername = xHandle;
          // The X avatar wins over the Auth photo (which, for X users, is
          // the same X picture; for anyone else it may be a Google photo
          // and must not be stored as the creator photo).
          if (xAvatar) {
            newAccount.photoURL = xAvatar;
          } else if (user.photoURL && isPrivyXUser(user)) {
            newAccount.photoURL = toFullSizeAvatar(user.photoURL);
          }
          await setDoc(userRef, newAccount);
        } else if (xIdentity && (xAvatar || xHandle)) {
          // Refresh the stored X identity on every X sign-in so the
          // picture follows the creator's current X account. The
          // presence of xIdentity itself proves this is an X sign-in
          // (only the Privy bridge passes it), so this also covers
          // linked users who keep a Google UID + real email — their
          // stored handle/avatar must follow X too, never Gmail.
          const updates: Record<string, unknown> = {
            updatedAt: serverTimestamp(),
          };
          if (xAvatar) updates.photoURL = xAvatar;
          if (xHandle) updates.xUsername = xHandle;
          if (xIdentity.displayName && xIdentity.displayName.trim()) {
            updates.displayName = xIdentity.displayName.trim();
          }
          await setDoc(userRef, updates, { merge: true });
        }
        // Check optional admin registry document
        const adminSnap = await getDoc(doc(db, 'admins', user.uid));
        setIsAdminDoc(adminSnap.exists());
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      }
    },
    []
  );

  const refreshUserRecords = useCallback(async () => {
    if (!firebaseUser) return;
    await firebaseUser.reload();
    if (auth.currentUser) {
      setFirebaseUser({ ...auth.currentUser });
      await ensureUserDoc(auth.currentUser);
    }
  }, [firebaseUser, ensureUserDoc]);

  useEffect(() => {
    let unsubUser: (() => void) | undefined;
    let unsubProfile: (() => void) | undefined;
    let unsubApp: (() => void) | undefined;
    let unsubNotifs: (() => void) | undefined;
    let unsubModerator: (() => void) | undefined;
    let unsubAdmin: (() => void) | undefined;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      unsubUser?.();
      unsubProfile?.();
      unsubApp?.();
      unsubNotifs?.();
      unsubModerator?.();
      unsubAdmin?.();
      setModeratorProfile(null);

      // Clear the previous account's records immediately so a different
      // X account signing in never sees the old username/profile while
      // the new snapshots load.
      setUserAccount(null);
      setCreatorProfile(null);
      setCreatorApplication(null);
      setNotifications([]);
      setFirebaseUser(user);

      if (!user) {
        setUserAccount(null);
        setCreatorProfile(null);
        setCreatorApplication(null);
        setNotifications([]);
        setIsAdminDoc(false);
        setModeratorProfile(null);
        setPrivyLink({ needsXLink: false, googleLinked: false, googleEmail: '', xLinked: false });
        setIsLoading(false);
        return;
      }

      if (user.emailVerified || isPrivyXUser(user)) {
        await ensureUserDoc(user);
      }

      // isLoading stays true until the account/profile/application
      // snapshots have ALL arrived once. Without this, a verified
      // creator reloading /dashboard briefly saw the Join form (the
      // profile had not loaded yet, so they looked unapproved).
      setIsLoading(true);
      const arrived = { user: false, profile: false, app: false };
      // Never hang on the loader if a snapshot stalls.
      setTimeout(() => setIsLoading(false), 8000);
      const markArrived = (key: 'user' | 'profile' | 'app') => {
        arrived[key] = true;
        if (arrived.user && arrived.profile && arrived.app) {
          setIsLoading(false);
        }
      };

      unsubUser = onSnapshot(
        doc(db, 'users', user.uid),
        (snap) => {
          setUserAccount(snap.exists() ? (snap.data() as UserAccount) : null);
          markArrived('user');
        },
        (err) => {
          markArrived('user');
          handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
        }
      );

      // Public profile + owner-only private fields (telegram/discord/
      // walletAddress in profilePrivate) merged into one object so the
      // dashboard keeps reading creatorProfile.walletAddress etc.
      let publicProfile: CreatorProfile | null = null;
      let privateFields: Record<string, unknown> = {};
      const publishProfile = () =>
        setCreatorProfile(
          publicProfile ? { ...publicProfile, ...privateFields } : null
        );
      const unsubPrivate = onSnapshot(
        doc(db, 'profilePrivate', user.uid),
        (snap) => {
          privateFields = snap.exists() ? snap.data() : {};
          publishProfile();
        },
        () => {
          privateFields = {};
          publishProfile();
        }
      );
      unsubProfile = () => unsubPrivate();
      const unsubPublicProfile = onSnapshot(
        doc(db, 'profiles', user.uid),
        (snap) => {
          publicProfile = snap.exists() ? (snap.data() as CreatorProfile) : null;
          publishProfile();
          markArrived('profile');
        },
        (err) => {
          markArrived('profile');
          handleFirestoreError(err, OperationType.GET, `profiles/${user.uid}`);
        }
      );
      const unsubBothProfiles = unsubProfile;
      unsubProfile = () => {
        unsubBothProfiles();
        unsubPublicProfile();
      };

      unsubApp = onSnapshot(
        doc(db, 'creatorApplications', user.uid),
        (snap) => {
          setCreatorApplication(
            snap.exists() ? (snap.data() as CreatorApplication) : null
          );
          markArrived('app');
        },
        (err) => {
          markArrived('app');
          handleFirestoreError(
            err,
            OperationType.GET,
            `creatorApplications/${user.uid}`
          );
        }
      );

      const notifQuery = query(
        collection(db, 'notifications'),
        where('recipientUid', '==', user.uid),
        limit(30)
      );
      unsubNotifs = onSnapshot(
        notifQuery,
        (snap) => {
          const items = snap.docs
            .map((d) => d.data() as NotificationItem)
            .sort((a, b) => {
              const ta = a.createdAt?.toMillis?.() ?? 0;
              const tb = b.createdAt?.toMillis?.() ?? 0;
              return tb - ta;
            });
          setNotifications(items);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      );

      // Live full-admin check: granting/revoking admins/{uid} takes
      // effect immediately, without needing a re-login.
      unsubAdmin = onSnapshot(
        doc(db, 'admins', user.uid),
        (snap) => setIsAdminDoc(snap.exists()),
        () => setIsAdminDoc(false)
      );

      unsubModerator = onSnapshot(
        doc(db, 'moderatorProfiles', user.uid),
        (snap) =>
          setModeratorProfile(
            snap.exists() ? (snap.data() as ModeratorProfile) : null
          ),
        () => setModeratorProfile(null)
      );
    });

    return () => {
      unsubAuth();
      unsubUser?.();
      unsubProfile?.();
      unsubApp?.();
      unsubNotifs?.();
      unsubModerator?.();
      unsubAdmin?.();
    };
  }, [ensureUserDoc]);

  const signInWithGoogle = async (): Promise<User> => {
    autoSyncBlockedRef.current = false;
    const result = await signInWithPopup(auth, googleProvider);
    if (result.user) {
      await ensureUserDoc(result.user);
    }
    return result.user;
  };

  // Sign in with X (Twitter). Needs the Twitter provider enabled in the
  // Firebase console first — see X_SIGN_IN_ENABLED in lib/firebase.ts.
  // A creator who signs in this way arrives with their X avatar as
  // photoURL, so their profile picture is their X picture instantly.
  const signInWithX = async (): Promise<User> => {
    autoSyncBlockedRef.current = false;
    const result = await signInWithPopup(auth, twitterProvider);
    if (result.user) {
      await ensureUserDoc(result.user);
    }
    return result.user;
  };

  // Sign in with a Firebase custom token (minted by /api/firebase-token
  // from a verified Privy X login). The token carries the creator's
  // verified X identity (handle, avatar, email_verified), so after this
  // call they are a normal Firebase user and ensureUserDoc creates
  // their account with the X avatar. The verified X identity is passed
  // along so it is stored on the account doc automatically.
  const signInWithCustomTokenFn = async (
    firebaseToken: string,
    xIdentity?: {
      xUsername?: string;
      xAvatarUrl?: string;
      displayName?: string;
      needsXLink?: boolean;
      googleLinked?: boolean;
      googleEmail?: string;
    }
  ): Promise<User> => {
    autoSyncBlockedRef.current = false;
    if (xIdentity) {
      setPrivyLink({
        needsXLink: Boolean(xIdentity.needsXLink),
        googleLinked: Boolean(xIdentity.googleLinked),
        googleEmail: xIdentity.googleEmail || '',
        xLinked: Boolean(xIdentity.xUsername),
      });
    }
    const result = await signInWithCustomToken(auth, firebaseToken);
    if (result.user) {
      await ensureUserDoc(result.user, xIdentity);
    }
    return result.user;
  };

  const signInEmail = async (email: string, password: string) => {
    autoSyncBlockedRef.current = false;
    const result = await signInWithEmailAndPassword(auth, email, password);
    if (result.user && result.user.emailVerified) {
      // Auth already succeeded at this point; a Firestore hiccup while
      // ensuring the account doc must not turn a correct password
      // into a "wrong username/email or password" error.
      await ensureUserDoc(result.user).catch(() => undefined);
    }
  };

  const signUpEmail = async (email: string, password: string, displayName: string) => {
    // Reserved synthetic domains belong to the Privy bridge / moderator
    // logins — a typed sign-up with one must never be treated as
    // verified X or staff identity.
    const normalizedEmail = email.trim().toLowerCase();
    if (
      normalizedEmail.endsWith('@x.privy') ||
      normalizedEmail.endsWith('@moderator.akatsukilabs.app')
    ) {
      throw new Error('This email domain is reserved and cannot be used to sign up.');
    }
    autoSyncBlockedRef.current = false;
    const result = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(result.user, { displayName });
    await sendEmailVerification(result.user);
  };

  const resendVerificationEmail = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const resetPasswordEmail = async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  };

  const logout = async () => {
    // Block PrivySessionSync from re-authenticating while signing out or
    // if Privy logout fails, and sign out of Privy BEFORE Firebase so
    // the creator does not get logged right back in.
    autoSyncBlockedRef.current = true;
    // Drop any saved Join draft so the next (possibly different) X
    // account never inherits the previous account's form details.
    try { localStorage.removeItem('builders-join-draft-v1'); } catch { /* best-effort */ }
    try {
      await privyLogoutRef.current?.();
    } catch {
      // Keep signing out of Firebase even if Privy logout fails.
    } finally {
      await signOut(auth);
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        userAccount,
        creatorProfile,
        creatorApplication,
        notifications,
        unreadCount,
        isAdmin,
        isOwnerAdmin: isBootstrappedAdmin,
        isStaff,
        staffRole,
        moderatorProfile: activeModeratorProfile,
        staffPermissions,
        can,
        isLoading,
        signInWithGoogle,
        signInWithX,
        signInWithCustomToken: signInWithCustomTokenFn,
        privyLink,
        setPrivyLink,
        signInEmail,
        signUpEmail,
        resendVerificationEmail,
        resetPasswordEmail,
        logout,
        refreshUserRecords,
        registerPrivyLogout,
        autoSyncBlockedRef,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}


