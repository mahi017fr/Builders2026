import React, { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { projectApplicationSchema } from '../lib/validation';
import { submitProjectPartnershipApplication } from '../services/firestoreService';
import { Button, FormField, inputBaseClass, useToast } from '../components/ui/Primitives';

const PLATFORM_OPTIONS = ['X', 'YouTube', 'Substack', 'Discord', 'Telegram', 'Podcasts'];

export function PartnershipPage() {
  const { showToast } = useToast();

  const [form, setForm] = useState({
    projectName: '',
    website: '',
    logoUrl: '',
    xUrl: '',
    discord: '',
    telegram: '',
    contactEmail: '',
    description: '',
    objectives: '',
    budgetRange: '',
    currency: 'USDC',
    timeline: '',
    targetAudience: '',
    desiredPlatforms: ['X'] as string[],
    additionalNotes: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const togglePlatform = (plat: string) => {
    setForm((prev) => {
      const exists = prev.desiredPlatforms.includes(plat);
      const next = exists
        ? prev.desiredPlatforms.filter((p) => p !== plat)
        : [...prev.desiredPlatforms, plat];
      return { ...prev, desiredPlatforms: next };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = projectApplicationSchema.safeParse(form);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || 'form');
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      setErrors(fieldErrors);
      showToast({
        type: 'error',
        title: 'Please check highlighted fields',
      });
      return;
    }

    setErrors({});
    setBusy(true);
    try {
      await submitProjectPartnershipApplication({
        projectName: parsed.data.projectName,
        website: parsed.data.website,
        logoUrl: parsed.data.logoUrl || undefined,
        xUrl: parsed.data.xUrl,
        discord: parsed.data.discord || undefined,
        telegram: parsed.data.telegram || undefined,
        contactEmail: parsed.data.contactEmail,
        description: parsed.data.description,
        objectives: parsed.data.objectives,
        budgetRange: parsed.data.budgetRange,
        currency: parsed.data.currency,
        timeline: parsed.data.timeline,
        targetAudience: parsed.data.targetAudience,
        desiredPlatforms: parsed.data.desiredPlatforms,
        additionalNotes: parsed.data.additionalNotes || undefined,
      });
      setSubmitted(true);
      showToast({
        type: 'success',
        title: 'Partnership inquiry received',
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Submission failed',
        description: err?.message || 'Unable to store partnership inquiry.',
      });
    } finally {
      setBusy(false);
    }
  };

  if (submitted) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-20">
        <div className="rounded-xl bg-[#111115] border border-white/10 p-8 sm:p-10 text-center space-y-4">
          <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
          <h1 className="font-display text-2xl font-bold text-white">
            Partnership Application Received
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Our campaign operations team has securely logged your project inquiry and will
            reach out via your submitted contact email to structure your campaign brief.
          </p>
          <div className="pt-2">
            <Button
              variant="secondary"
              onClick={() => {
                setSubmitted(false);
                setForm({
                  projectName: '',
                  website: '',
                  logoUrl: '',
                  xUrl: '',
                  discord: '',
                  telegram: '',
                  contactEmail: '',
                  description: '',
                  objectives: '',
                  budgetRange: '',
                  currency: 'USDC',
                  timeline: '',
                  targetAudience: '',
                  desiredPlatforms: ['X'],
                  additionalNotes: '',
                });
              }}
            >
              Submit Another Inquiry
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="space-y-2 max-w-2xl">
        <h1 className="font-display text-3xl font-bold text-white tracking-tight">
          Launch Your Next Campaign With AkatsukiLabs
        </h1>
        <p className="text-sm text-zinc-400 leading-relaxed">
          Partner with AkatsukiLabs to structure, launch, and verify creator-led marketing
          campaigns. Our team manages project onboarding, creator vetting, and audited
          performance reporting.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-xl bg-[#111115] border border-white/[0.08] p-6 sm:p-8 space-y-6"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <FormField
            label="Project Name"
            htmlFor="part-name"
            required
            error={errors.projectName}
          >
            <input
              id="part-name"
              type="text"
              value={form.projectName}
              onChange={(e) => setForm({ ...form, projectName: e.target.value })}
              placeholder="Aetheris Protocol"
              className={inputBaseClass}
            />
          </FormField>

          <FormField
            label="Contact Email"
            htmlFor="part-email"
            required
            error={errors.contactEmail}
          >
            <input
              id="part-email"
              type="email"
              value={form.contactEmail}
              onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
              placeholder="growth@protocol.xyz"
              className={inputBaseClass}
            />
          </FormField>

          <FormField
            label="Website URL"
            htmlFor="part-web"
            required
            error={errors.website}
          >
            <input
              id="part-web"
              type="url"
              value={form.website}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
              placeholder="https://protocol.xyz"
              className={inputBaseClass}
            />
          </FormField>

          <FormField
            label="X (Twitter) Profile"
            htmlFor="part-x"
            required
            error={errors.xUrl}
          >
            <input
              id="part-x"
              type="url"
              value={form.xUrl}
              onChange={(e) => setForm({ ...form, xUrl: e.target.value })}
              placeholder="https://x.com/protocol"
              className={inputBaseClass}
            />
          </FormField>

          <FormField
            label="Logo Image URL (optional)"
            htmlFor="part-logo"
            error={errors.logoUrl}
          >
            <input
              id="part-logo"
              type="url"
              value={form.logoUrl}
              onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
              placeholder="https://protocol.xyz/logo.png"
              className={inputBaseClass}
            />
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Discord (optional)" htmlFor="part-discord">
              <input
                id="part-discord"
                type="text"
                value={form.discord}
                onChange={(e) => setForm({ ...form, discord: e.target.value })}
                placeholder="discord.gg/..."
                className={inputBaseClass}
              />
            </FormField>
            <FormField label="Telegram (optional)" htmlFor="part-tg">
              <input
                id="part-tg"
                type="text"
                value={form.telegram}
                onChange={(e) => setForm({ ...form, telegram: e.target.value })}
                placeholder="@handle"
                className={inputBaseClass}
              />
            </FormField>
          </div>
        </div>

        <FormField
          label="Project Description"
          htmlFor="part-desc"
          required
          error={errors.description}
        >
          <textarea
            id="part-desc"
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Describe your protocol, mainnet/testnet stage, and ecosystem positioning..."
            className={inputBaseClass}
          />
        </FormField>

        <FormField
          label="Marketing Objectives"
          htmlFor="part-obj"
          required
          error={errors.objectives}
        >
          <textarea
            id="part-obj"
            rows={3}
            value={form.objectives}
            onChange={(e) => setForm({ ...form, objectives: e.target.value })}
            placeholder="e.g., Developer onboarding, testnet adoption, liquidity launch education..."
            className={inputBaseClass}
          />
        </FormField>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <FormField
            label="Budget Range"
            htmlFor="part-budget"
            required
            error={errors.budgetRange}
          >
            <input
              id="part-budget"
              type="text"
              value={form.budgetRange}
              onChange={(e) => setForm({ ...form, budgetRange: e.target.value })}
              placeholder="15,000 - 30,000"
              className={inputBaseClass}
            />
          </FormField>

          <FormField
            label="Reward Currency"
            htmlFor="part-curr"
            required
            error={errors.currency}
          >
            <input
              id="part-curr"
              type="text"
              value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value })}
              placeholder="USDC"
              className={inputBaseClass}
            />
          </FormField>

          <FormField
            label="Target Timeline"
            htmlFor="part-time"
            required
            error={errors.timeline}
          >
            <input
              id="part-time"
              type="text"
              value={form.timeline}
              onChange={(e) => setForm({ ...form, timeline: e.target.value })}
              placeholder="4 weeks (Dec 2026)"
              className={inputBaseClass}
            />
          </FormField>
        </div>

        <FormField
          label="Target Audience"
          htmlFor="part-aud"
          required
          error={errors.targetAudience}
        >
          <input
            id="part-aud"
            type="text"
            value={form.targetAudience}
            onChange={(e) => setForm({ ...form, targetAudience: e.target.value })}
            placeholder="DeFi power users, Solidity developers, L2 liquidity providers..."
            className={inputBaseClass}
          />
        </FormField>

        <FormField
          label="Desired Platforms & Content Formats"
          required
          error={errors.desiredPlatforms}
        >
          <div className="flex flex-wrap gap-2 pt-1">
            {PLATFORM_OPTIONS.map((plat) => {
              const selected = form.desiredPlatforms.includes(plat);
              return (
                <button
                  key={plat}
                  type="button"
                  onClick={() => togglePlatform(plat)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                    selected
                      ? 'bg-white border-white text-zinc-950'
                      : 'bg-[#0A0A0D] border-white/10 text-zinc-300 hover:border-white/30'
                  }`}
                >
                  {plat}
                </button>
              );
            })}
          </div>
        </FormField>

        <FormField
          label="Additional Requirements (optional)"
          htmlFor="part-notes"
        >
          <textarea
            id="part-notes"
            rows={2}
            value={form.additionalNotes}
            onChange={(e) => setForm({ ...form, additionalNotes: e.target.value })}
            placeholder="Specific region focus, language requirements, or compliance notes..."
            className={inputBaseClass}
          />
        </FormField>

        <div className="flex justify-end pt-2">
          <Button type="submit" size="lg" disabled={busy}>
            {busy ? 'Submitting Inquiry...' : 'Submit Partnership Application'}
          </Button>
        </div>
      </form>
    </div>
  );
}
