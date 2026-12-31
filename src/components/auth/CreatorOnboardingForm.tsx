import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Search,
  X,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db, toFullSizeAvatar, X_SIGN_IN_ENABLED } from '../../lib/firebase';
import { isPrivyXUser, PRIVY_X_ENABLED } from '../../lib/privy';
import { useAuth } from '../../context/AuthContext';
import { submitCreatorApplication } from '../../services/firestoreService';
import { creatorApplicationSchema, normalizeXHandle } from '../../lib/validation';
import { CreatorApplication } from '../../types/builders';
import { useToast } from '../ui/Primitives';
import { PrivyXButton } from './PrivyXButton';
import { COUNTRIES } from '../../lib/countries';

// Draft key: a creator who signs in with X mid-application is redirected
// to X and back, which reloads the page. Save their filled form here
// before the redirect so it is restored when they return.
const JOIN_DRAFT_KEY = 'builders-join-draft-v1';

interface CreatorOnboardingFormProps {
  onSubmitted?: () => void;
  onApplicationSubmitted?: () => void;
  onSignIn?: () => void;
}

const cleanInputClass =
  'w-full rounded-lg bg-[#09090D] border border-white/[0.1] hover:border-white/[0.18] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 transition-colors focus:outline-none focus:border-amber-400/80 focus:ring-1 focus:ring-amber-400/20';

const cleanLabelClass =
  'block text-xs font-medium tracking-[0.01em] text-zinc-400';

const CONTENT_FOCUS_OPTIONS = [
  'Web3', 'AI', 'Trading', 'DeFi', 'Fun', 'Anime', 'NFTs', 'Gaming',
  'Memecoins', 'Layer 2', 'Bitcoin', 'Ethereum', 'Solana', 'Airdrops',
  'Education', 'News', 'Research', 'Video', 'Other',
];

export function CreatorOnboardingForm({
  onSubmitted,
  onApplicationSubmitted,
  onSignIn,
}: CreatorOnboardingFormProps) {
  const {
    firebaseUser,
    userAccount,
    creatorApplication,
    signInWithGoogle,
    signInWithX,
    resendVerificationEmail,
    refreshUserRecords,
    logout,
  } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [displayNameTouched, setDisplayNameTouched] = useState(false);
  const [email, setEmail] = useState('');

  const [username, setUsername] = useState('');
  const [usernameTouched, setUsernameTouched] = useState(false);

  const [telegram, setTelegram] = useState('');
  const [country, setCountry] = useState('');
  const [audienceSummary, setAudienceSummary] = useState('');
  const [otherFocus, setOtherFocus] = useState('');
  const [focusSheetOpen, setFocusSheetOpen] = useState(false);
  const [countrySheetOpen, setCountrySheetOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [estimatedFollowers, setEstimatedFollowers] = useState('');
  const [portfolioLinksText, setPortfolioLinksText] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  // If the signed-in account changes (sign out, then a different X
  // account signs in), wipe every field so the previous account's
  // username/details never carry over to the new account.
  const lastUidRef = useRef<string | null>(null);
  useEffect(() => {
    const uid = firebaseUser?.uid || null;
    if (lastUidRef.current && uid !== lastUidRef.current) {
      setFullName(''); setDisplayName(''); setDisplayNameTouched(false);
      setEmail(''); setUsername(''); setUsernameTouched(false);
      setTelegram(''); setCountry(''); setAudienceSummary('');
      setEstimatedFollowers(''); setPortfolioLinksText('');
      setErrors({}); setSubmitError(null);
      try { localStorage.removeItem(JOIN_DRAFT_KEY); } catch { /* best-effort */ }
    }
    lastUidRef.current = uid;
  }, [firebaseUser?.uid]);

  const saveJoinDraft = () => {
    try {
      localStorage.setItem(
        JOIN_DRAFT_KEY,
        JSON.stringify({
          fullName,
          displayName,
          email,
          username,
          telegram,
          country,
          audienceSummary,
          estimatedFollowers,
          portfolioLinksText,
        })
      );
    } catch {
      // Draft saving is best-effort; a failed save never blocks joining.
    }
  };

  // Restore a draft saved before an X sign-in redirect.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(JOIN_DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as Record<string, string>;
      if (d.fullName) setFullName((prev) => prev || d.fullName);
      if (d.displayName) setDisplayName((prev) => prev || d.displayName);
      if (d.email) setEmail((prev) => prev || d.email);
      if (d.username) setUsername((prev) => prev || d.username);
      if (d.telegram) setTelegram((prev) => prev || d.telegram);
      if (d.country) setCountry((prev) => prev || d.country);
      if (d.audienceSummary) setAudienceSummary((prev) => prev || d.audienceSummary);
      if (d.estimatedFollowers) setEstimatedFollowers((prev) => prev || d.estimatedFollowers);
      if (d.portfolioLinksText) setPortfolioLinksText((prev) => prev || d.portfolioLinksText);
      localStorage.removeItem(JOIN_DRAFT_KEY);
    } catch {
      // A corrupt draft is ignored; the creator just re-fills the form.
    }
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (creatorApplication) {
      setFullName((prev) => prev || creatorApplication.fullName || '');
      setDisplayName((prev) => prev || creatorApplication.displayName || '');
      setEmail((prev) => prev || creatorApplication.email || firebaseUser?.email || '');
      setUsername((prev) => prev || creatorApplication.username || '');
      setCountry((prev) => prev || creatorApplication.country || '');
      setTelegram((prev) => prev || creatorApplication.telegram || '');
      setAudienceSummary((prev) => prev || creatorApplication.audienceSummary || '');
      setEstimatedFollowers((prev) =>
        prev ||
        (creatorApplication.estimatedFollowers !== undefined
          ? String(creatorApplication.estimatedFollowers)
          : '')
      );
      setPortfolioLinksText((prev) =>
        prev || (creatorApplication.portfolioLinks || []).join('\n')
      );
    } else if (firebaseUser) {
      setEmail((prev) => prev || firebaseUser.email || '');
      setFullName((prev) => prev || firebaseUser.displayName || '');
      setDisplayName((prev) => prev || firebaseUser.displayName || '');
    }
  }, [creatorApplication, firebaseUser]);

  const selectedFocus = audienceSummary
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

  const toggleFocus = (opt: string) => {
    const next = selectedFocus.includes(opt)
      ? selectedFocus.filter((x) => x !== opt)
      : [...selectedFocus, opt];
    setAudienceSummary(next.join(', '));
  };

  useEffect(() => {
    if (!focusSheetOpen && !countrySheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFocusSheetOpen(false);
        setCountrySheetOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusSheetOpen, countrySheetOpen]);

  const selectedCountry = COUNTRIES.find((c) => c.name === country);
  const filteredCountries = COUNTRIES.filter((c) =>
    c.name.toLowerCase().includes(countrySearch.trim().toLowerCase())
  );

  const handleFullNameChange = (val: string) => {
    setFullName(val);
    if (!displayNameTouched) {
      setDisplayName(val);
    }
  };

  // The X handle is NEVER typed — it comes automatically from the
  // creator's verified X sign-in, so the "Connected" state and the
  // submitted handle can never disagree (typing a handle used to show
  // a fake "Connected" badge while the submit still failed).
  // Sources, in priority order:
  //   1. the account doc's xUsername (set at X sign-in by ensureUserDoc),
  //   2. an existing application (from a previous submission),
  //   3. the synthetic {handle}@x.privy email of a new X user.
  const connectedXHandle = normalizeXHandle(
    userAccount?.xUsername ||
      creatorApplication?.xUsername ||
      (firebaseUser?.email?.endsWith('@x.privy')
        ? firebaseUser.email.replace(/@x\.privy$/, '')
        : '') ||
      ''
  );
  const xConnected = connectedXHandle.length > 0;
  const normalizedXHandle = connectedXHandle;
  const resolvedXUrl = normalizedXHandle ? `https://x.com/${normalizedXHandle}` : '';

  // Default the BUILDERS username from the connected X handle (only
  // until the creator types their own).
  useEffect(() => {
    if (connectedXHandle && !usernameTouched) {
      setUsername((prev) => prev || connectedXHandle.toLowerCase());
    }
  }, [connectedXHandle, usernameTouched]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    // X is the only way in: without a verified connected handle the
    // form cannot be submitted. Check this BEFORE validation so the
    // creator gets the actionable "connect X" message instead of a
    // cryptic field error on the (now read-only) X field.
    if (!connectedXHandle && PRIVY_X_ENABLED) {
      saveJoinDraft();
      setSubmitError(
        'Please connect your X account using the Connect X button in the X Account field, then submit again. Your details are saved.'
      );
      return;
    }

    const portfolioLinks = portfolioLinksText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const effectiveDisplayName = (displayName || fullName).trim();
    // Username is locked to the verified X handle when X is connected:
    // a self-chosen username could claim someone else's handle and
    // hijack their account linking (rules enforce this too).
    const effectiveUsername = (
      normalizedXHandle ||
      username ||
      fullName.toLowerCase().replace(/[^a-z0-9]+/g, '_')
    )
      .trim()
      .toLowerCase();

    const formattedTelegram = telegram.trim()
      ? telegram.trim().startsWith('@') || telegram.trim().startsWith('http')
        ? telegram.trim()
        : `@${telegram.trim()}`
      : '';

    const parsed = creatorApplicationSchema.safeParse({
      email: (email || firebaseUser?.email || '').trim(),
      fullName: fullName.trim(),
      displayName: effectiveDisplayName,
      username: effectiveUsername,
      // A creator's photo is their X avatar, never their Google photo.
      // unavatar resolves the handle to the current X picture on every
      // load, so the stored URL stays right even if they change avatars.
      // The daily X sync (creator-stats) swaps in the direct X image URL
      // for display, so this is only the fallback until the first sync.
      avatarUrl: normalizedXHandle
        ? `https://unavatar.io/twitter/${normalizedXHandle}`
        : firebaseUser?.email?.endsWith('@x.privy')
          ? firebaseUser.photoURL || ''
          : '',
      country: country.trim(),
      bio: '',
      xUsername: normalizedXHandle ? `@${normalizedXHandle}` : '',
      xUrl: resolvedXUrl,
      discord: '',
      telegram: formattedTelegram,
      audienceSummary: [
        ...audienceSummary
          .split(',')
          .map((x) => x.trim())
          .filter((x) => x && x !== 'Other'),
        otherFocus.trim(),
      ]
        .filter(Boolean)
        .join(', '),
      estimatedFollowers: estimatedFollowers.trim() === '' ? 0 : estimatedFollowers,
      experience: '',
      portfolioLinks,
      reason: '',
    });

    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || 'form');
        if (!errs[key]) errs[key] = issue.message;
      }
      setErrors(errs);
      showToast({
        type: 'error',
        title: 'Please check highlighted fields',
        description: Object.values(errs)[0],
      });
      return;
    }

    setErrors({});
    setIsBusy(true);
    try {
      let activeUser = firebaseUser;
      if (!activeUser) {
        // X-only sign-in: a creator joins with X via Privy, using the
        // single "Connect X" button in the X Account field. The old
        // Google popup (signInWithGoogle) fails here — Firebase rejects
        // the popup with "The requested action is invalid" and the
        // submit dies with auth/popup-closed-by-user. So never call it
        // when Privy X is available: save the filled form and ask the
        // creator to connect X in the X Account field; the draft is
        // restored when they return from X.
        if (PRIVY_X_ENABLED) {
          saveJoinDraft();
          setSubmitError(
            'Please connect your X account using the Connect X button in the X Account field, then submit again. Your details are saved.'
          );
          setIsBusy(false);
          return;
        }
        activeUser = X_SIGN_IN_ENABLED
          ? await signInWithX()
          : await signInWithGoogle();
      }

      // X users (Privy) have no real email, so emailVerified is false for
      // them — but the X OAuth IS their verification, so they must never
      // be blocked by the email gate. Only X login is needed.
      if (!activeUser?.emailVerified && !isPrivyXUser(activeUser)) {
        setSubmitError(
          'Your account email is not verified yet. Open the verification link sent to your inbox, then click Confirm.'
        );
        setIsBusy(false);
        return;
      }

      // Check existing application state for this UID before writing
      let existingApp = creatorApplication;
      if (!existingApp) {
        const snap = await getDoc(doc(db, 'creatorApplications', activeUser.uid));
        if (snap.exists()) {
          existingApp = snap.data() as CreatorApplication;
        }
      }

      if (existingApp?.status === 'approved') {
        showToast({ type: 'success', title: 'Creator profile already approved' });
        onSubmitted?.();
        return;
      }

      if (existingApp?.status === 'pending') {
        showToast({
          type: 'info',
          title: 'Application already under review',
        });
        onSubmitted?.();
        return;
      }

      const isResubmit = Boolean(
        existingApp &&
          (existingApp.status === 'rejected' ||
            existingApp.status === 'revision_requested')
      );

      // The avatar is the creator's X picture, instantly. If they signed
      // in with X, their auth photo already IS their X avatar (full-size)
      // — use it directly. Otherwise use the validated value, which
      // resolves their X handle to their X picture.
      const signedInWithX =
        activeUser?.providerData?.some((p) => p.providerId === 'twitter.com') ||
        isPrivyXUser(activeUser);
      const xAvatarUrl = signedInWithX
        ? toFullSizeAvatar(activeUser?.photoURL || '')
        : parsed.data.avatarUrl || '';

      await submitCreatorApplication(
        activeUser.uid,
        {
          email: parsed.data.email || activeUser.email || undefined,
          fullName: parsed.data.fullName,
          displayName: parsed.data.displayName,
          username: parsed.data.username,
          avatarUrl: xAvatarUrl || undefined,
          country: parsed.data.country,
          xUsername: parsed.data.xUsername || undefined,
          xUrl: parsed.data.xUrl,
          telegram: parsed.data.telegram || undefined,
          audienceSummary: parsed.data.audienceSummary,
          estimatedFollowers: parsed.data.estimatedFollowers,
          portfolioLinks: parsed.data.portfolioLinks,
        },
        isResubmit
      );
      showToast({
        type: 'success',
        title: 'Profile submitted',
        description: 'Reviews are done manually. Your dashboard will unlock automatically once approved.',
      });
      if (onApplicationSubmitted) {
        onApplicationSubmitted();
      } else {
        onSubmitted?.();
      }
    } catch (err: any) {
      const msg =
        err?.message || 'Unable to verify account and submit your application.';
      setSubmitError(msg);
      showToast({
        type: 'error',
        title: 'Submission failed',
        description: msg,
      });
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Crisp Architectural Header */}
      <div className="space-y-1.5">
        <h2 className="font-display text-3xl font-semibold text-white tracking-[-0.025em]">
          Create Your Creator Profile
        </h2>
        <p className="text-sm text-zinc-400">
          Submit your channels and creator identity to start your review.
        </p>
      </div>

      {/* Form Inputs Directly on Pure Black */}
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="creator-fullName" className={cleanLabelClass}>
              Full Name <span className="text-amber-400">*</span>
            </label>
            <input
              id="creator-fullName"
              type="text"
              value={fullName}
              onChange={(e) => handleFullNameChange(e.target.value)}
              placeholder="Alex Rivera"
              className={cleanInputClass}
              required
            />
            {errors.fullName && <p className="text-xs text-rose-400">{errors.fullName}</p>}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="creator-email" className={cleanLabelClass}>
              Email <span className="text-amber-400">*</span>
            </label>
            <input
              id="creator-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alex@domain.com"
              className={cleanInputClass}
              required
            />
            {errors.email && <p className="text-xs text-rose-400">{errors.email}</p>}
          </div>
        </div>

        {/* X Account — read-only: no typing here. The handle appears
            automatically once the creator connects X (the single
            Connect X button). This is the verified X identity from
            the sign-in, so it can never show a "Connected" badge for
            a handle that was only typed in. */}
        <div className="space-y-1.5">
          <label className={cleanLabelClass}>
            X Account <span className="text-amber-400">*</span>
          </label>
          <div className="flex items-center gap-2">
            <div className="flex-1 flex items-center rounded-lg bg-[#09090D] border border-white/[0.1] hover:border-white/[0.18] focus-within:border-amber-400/80 focus-within:ring-1 focus-within:ring-amber-400/20 pl-3.5 pr-1.5 transition-colors">
              <span className="text-sm text-zinc-600 pr-1.5 select-none">@</span>
              {xConnected ? (
                <>
                  <span className="flex-1 py-2.5 text-sm text-white truncate">
                    {connectedXHandle}
                  </span>
                  <span className="px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 bg-emerald-500/15 text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Connected</span>
                  </span>
                </>
              ) : (
                <>
                  <span className="flex-1 py-2.5 text-sm text-zinc-500">
                    Connect your X account
                  </span>
                  {PRIVY_X_ENABLED ? (
                    <PrivyXButton
                      compact
                      label="Connect X"
                      onBeforeRedirect={saveJoinDraft}
                      className="px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-white hover:bg-zinc-200 text-zinc-950"
                    />
                  ) : (
                    <span className="px-3 py-1.5 text-xs text-zinc-500 whitespace-nowrap shrink-0">
                      X sign-in unavailable
                    </span>
                  )}
                </>
              )}
            </div>

            {resolvedXUrl && (
              <a
                href={resolvedXUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open X profile"
                className="rounded-lg bg-[#09090D] border border-white/[0.1] hover:border-amber-400/40 p-2.5 text-zinc-400 hover:text-amber-300 transition-colors shrink-0"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>
          {errors.xUrl && <p className="text-xs text-rose-400">{errors.xUrl}</p>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="creator-telegram" className={cleanLabelClass}>
              Telegram <span className="text-amber-400">*</span>
            </label>
            <input
              id="creator-telegram"
              type="text"
              value={telegram}
              onChange={(e) => setTelegram(e.target.value)}
              placeholder="@alex_tg"
              className={cleanInputClass}
              required
            />
            {errors.telegram && <p className="text-xs text-rose-400">{errors.telegram}</p>}
          </div>

          <div className="space-y-1.5">
            <label className={cleanLabelClass}>
              Country <span className="text-amber-400">*</span>
            </label>
            <button
              type="button"
              onClick={() => { setCountrySearch(''); setCountrySheetOpen(true); }}
              aria-haspopup="dialog"
              className="w-full rounded-lg bg-[#09090D] border border-white/[0.1] hover:border-white/[0.18] px-3.5 py-2.5 text-left transition-colors focus:outline-none focus:border-amber-400/80 focus:ring-1 focus:ring-amber-400/20 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <span className="flex-1 min-w-0 truncate text-sm">
                  {country ? (
                    <span className="text-white">
                      {selectedCountry ? `${selectedCountry.flag} ` : ''}{country}
                    </span>
                  ) : (
                    <span className="text-zinc-600">Select country</span>
                  )}
                </span>
                <ChevronDown className="w-4 h-4 text-zinc-500 shrink-0" />
              </span>
            </button>
            {errors.country && <p className="text-xs text-rose-400">{errors.country}</p>}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className={cleanLabelClass}>
              Content Focus <span className="text-amber-400">*</span>
            </label>
            <button
              type="button"
              onClick={() => setFocusSheetOpen(true)}
              aria-haspopup="dialog"
              className="w-full rounded-lg bg-[#09090D] border border-white/[0.1] hover:border-white/[0.18] px-3.5 py-2.5 text-left transition-colors focus:outline-none focus:border-amber-400/80 focus:ring-1 focus:ring-amber-400/20 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <span className="flex-1 min-w-0">
                  {selectedFocus.length === 0 ? (
                    <span className="text-sm text-zinc-600">Select content focus</span>
                  ) : (
                    <span className="flex flex-wrap gap-1.5">
                      {selectedFocus.map((opt) => (
                        <span
                          key={opt}
                          className="rounded-full border border-amber-400/60 bg-amber-400/10 px-2 py-0.5 text-[11px] font-medium text-amber-300"
                        >
                          {opt === 'Other' && otherFocus.trim() ? otherFocus.trim() : opt}
                        </span>
                      ))}
                    </span>
                  )}
                </span>
                <ChevronDown className="w-4 h-4 text-zinc-500 shrink-0" />
              </span>
            </button>
            {errors.audienceSummary && (
              <p className="text-xs text-rose-400">{errors.audienceSummary}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="creator-followers" className={cleanLabelClass}>
              Followers <span className="text-amber-400">*</span>
            </label>
            <input
              id="creator-followers"
              type="number"
              min={0}
              value={estimatedFollowers}
              onChange={(e) => setEstimatedFollowers(e.target.value)}
              placeholder="5000"
              className={`${cleanInputClass} font-mono tabular-nums`}
              required
            />
            {errors.estimatedFollowers && (
              <p className="text-xs text-rose-400">{errors.estimatedFollowers}</p>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="creator-portfolio" className={cleanLabelClass}>
            Portfolio / Sample Post (optional)
          </label>
          <input
            id="creator-portfolio"
            type="text"
            value={portfolioLinksText}
            onChange={(e) => setPortfolioLinksText(e.target.value)}
            placeholder="https://x.com/handle/status/123456"
            className={cleanInputClass}
          />
          {errors.portfolioLinks && (
            <p className="text-xs text-rose-400">{errors.portfolioLinks}</p>
          )}
        </div>
      </div>

      {submitError && (
        <div
          role="alert"
          className="rounded-lg bg-rose-950/35 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-200 flex items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{submitError}</span>
          </span>
          {firebaseUser && !firebaseUser.emailVerified && !isPrivyXUser(firebaseUser) && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void refreshUserRecords()}
                className="rounded bg-white hover:bg-zinc-200 text-zinc-950 px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => void resendVerificationEmail()}
                className="text-xs text-zinc-300 underline cursor-pointer"
              >
                Resend
              </button>
            </div>
          )}
        </div>
      )}

      <div className="pt-2 space-y-3">
        <button
          type="submit"
          disabled={isBusy}
          className="w-full rounded-lg bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-sm py-3 px-5 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
        >
          <span>
            {isBusy
              ? 'Submitting...'
              : creatorApplication
              ? 'Resubmit for Review'
              : 'Submit for Review'}
          </span>
          <ArrowRight className="w-4 h-4" />
        </button>

        <div className="flex items-center justify-center">
          {firebaseUser ? (
            <button
              type="button"
              onClick={() => void logout()}
              className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
            >
              Sign out ({firebaseUser.email})
            </button>
          ) : (
            onSignIn && (
              <button
                type="button"
                onClick={onSignIn}
                className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
              >
                Already have an account? Sign in
              </button>
            )
          )}
        </div>
      </div>
      {focusSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Select content focus"
        >
          <button
            type="button"
            aria-label="Close"
            onClick={() => setFocusSheetOpen(false)}
            className="absolute inset-0 bg-black/70 backdrop-blur-[2px] cursor-pointer"
          />
          <div className="relative w-full sm:max-w-md max-h-[85vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[#0B0B0F] border border-white/[0.1] p-5 pb-6 shadow-2xl">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20 sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-white">Content Focus</h3>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Select all that apply{selectedFocus.length > 0 ? ` · ${selectedFocus.length} selected` : ''}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setFocusSheetOpen(false)}
                className="rounded-md p-1.5 text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {CONTENT_FOCUS_OPTIONS.map((opt) => {
                const selected = selectedFocus.includes(opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleFocus(opt)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-medium transition-colors cursor-pointer ${selected ? 'border-amber-400 bg-amber-400/15 text-amber-300' : 'border-white/[0.12] text-zinc-400 hover:border-white/30 hover:text-zinc-200'}`}
                  >
                    {selected && <Check className="w-3.5 h-3.5" />}
                    {opt}
                  </button>
                );
              })}
            </div>
            {selectedFocus.includes('Other') && (
              <input
                type="text"
                value={otherFocus}
                onChange={(e) => setOtherFocus(e.target.value)}
                placeholder="Your content focus"
                className={`${cleanInputClass} mt-4`}
              />
            )}
            <button
              type="button"
              onClick={() => setFocusSheetOpen(false)}
              className="mt-5 w-full rounded-lg bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-sm py-3 px-5 transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {countrySheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Select country"
        >
          <button
            type="button"
            aria-label="Close"
            onClick={() => setCountrySheetOpen(false)}
            className="absolute inset-0 bg-black/70 backdrop-blur-[2px] cursor-pointer"
          />
          <div className="relative w-full sm:max-w-md max-h-[85vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-[#0B0B0F] border border-white/[0.1] p-5 pb-4 shadow-2xl">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20 sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-white">Country</h3>
                <p className="mt-0.5 text-xs text-zinc-500">Select your country</p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setCountrySheetOpen(false)}
                className="rounded-md p-1.5 text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative mt-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
              <input
                type="text"
                value={countrySearch}
                onChange={(e) => setCountrySearch(e.target.value)}
                placeholder="Search country"
                autoFocus
                className={`${cleanInputClass} pl-9`}
              />
            </div>
            <div className="mt-3 overflow-y-auto -mx-1 px-1">
              {filteredCountries.length === 0 ? (
                <p className="py-8 text-center text-sm text-zinc-500">No country found</p>
              ) : (
                filteredCountries.map((c) => {
                  const selected = country === c.name;
                  return (
                    <button
                      key={c.code}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => { setCountry(c.name); setCountrySheetOpen(false); }}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors cursor-pointer ${selected ? 'bg-amber-400/10 text-amber-300' : 'text-zinc-300 hover:bg-white/[0.05] hover:text-white'}`}
                    >
                      <span className="text-base leading-none">{c.flag}</span>
                      <span className="flex-1 min-w-0 truncate">{c.name}</span>
                      {selected && <Check className="w-4 h-4 text-amber-400 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

    </form>
  );
}
