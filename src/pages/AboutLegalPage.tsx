import React from 'react';
import { AppRoute } from '../types/builders';
import { Button } from '../components/ui/Primitives';

const EFFECTIVE_DATE = 'December 30, 2026';

function LegalShell({
  eyebrow,
  title,
  intro,
  children,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  children: React.ReactNode;
}) {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
      <p className="font-doto text-xs sm:text-sm font-bold uppercase tracking-[0.3em] text-amber-400">
        {eyebrow}
      </p>
      <h1 className="font-display mt-3 text-3xl sm:text-5xl font-bold text-white tracking-tight">
        {title}
      </h1>
      <p className="mt-3 text-xs text-zinc-500">Effective date: {EFFECTIVE_DATE}</p>
      <p className="mt-6 text-base text-zinc-300 leading-relaxed">{intro}</p>
      <div className="mt-10 space-y-9">{children}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="font-display text-lg sm:text-xl font-bold text-white">{title}</h2>
      <div className="space-y-3 text-sm sm:text-[15px] text-zinc-400 leading-relaxed">
        {children}
      </div>
    </section>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5 marker:text-amber-400">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

export function AboutLegalPage({
  mode,
  onNavigate,
}: {
  mode: 'about' | 'terms' | 'privacy';
  onNavigate: (route: AppRoute) => void;
}) {
  if (mode === 'terms') {
    return (
      <LegalShell
        eyebrow="AkatsukiLabs"
        title="Terms of Service"
        intro="These Terms of Service govern your access to and use of AkatsukiLabs (the “Platform”), a managed creator marketplace that connects Web3 projects with verified creators on X. By creating an account, joining as a creator, applying for a campaign, or submitting a partnership request, you agree to these Terms. If you do not agree, please do not use the Platform."
      >
        <Section title="1. What AkatsukiLabs is">
          <p>
            AkatsukiLabs is a managed agency-style platform, not an open marketplace.
            Creators apply to join a verified reserve pool. Our team manually reviews each
            application, and only approved creators can join campaigns run for partner
            projects. Campaigns, slots, briefs, and rewards are managed by AkatsukiLabs
            together with the sponsoring project.
          </p>
        </Section>

        <Section title="2. Accounts and eligibility">
          <Bullets
            items={[
              'You must be at least 18 years old and legally able to enter into agreements in your jurisdiction.',
              'Creators sign in with their X account, which is mandatory for verification. Connecting a Google account is optional and can be added later from your profile to secure your account.',
              'You are responsible for all activity under your account and for keeping your sign-in credentials and wallet recovery phrase safe. AkatsukiLabs can never see, store, or recover your recovery phrase.',
              'One person may hold only one creator account. Accounts created to evade a suspension or rejection may be removed.',
              'The information you provide — portfolio, social links, audience details — must be accurate and your own. Impersonation is grounds for immediate removal.',
            ]}
          />
        </Section>

        <Section title="3. Creator verification">
          <p>
            Joining the creator pool does not guarantee approval. Every application is
            reviewed manually for content quality, audience authenticity, and fit. Review
            times vary and no fixed approval timeline is promised. We may approve, reject,
            or request revisions to an application at our discretion. Approved creators may
            be suspended or removed later if their content or conduct no longer meets our
            standards; suspended creators are hidden from the public site until reinstated.
          </p>
        </Section>

        <Section title="4. Campaigns and submissions">
          <Bullets
            items={[
              'Each campaign has its own brief, eligibility rules, slot limit, deadline, and reward terms. Joining a campaign means you accept those specific terms.',
              'Submitted posts must be your own original work, published from your connected X account, and must follow the campaign brief, X’s rules, and applicable advertising-disclosure laws.',
              'Bought, botted, or artificially inflated engagement, plagiarized content, and misleading claims about a project are prohibited and may void rewards.',
              'We review submissions before they count toward campaign results. We may approve, reject, or request changes to a submission, and we track post performance (such as views, likes, replies, and reposts) to verify results.',
              'Campaigns may be paused, extended, or cancelled by AkatsukiLabs or the sponsoring project. If a campaign is cancelled, rewards are handled according to the work already approved at that time.',
            ]}
          />
        </Section>

        <Section title="5. Rewards and payouts">
          <Bullets
            items={[
              'Campaign rewards are paid in USDC to the wallet connected to your creator account, according to each campaign’s published reward terms.',
              'A reward is earned only for approved submissions. Pending or rejected work does not earn rewards.',
              'Payouts are made on-chain. Network (gas) fees and blockchain confirmation times are outside our control, and on-chain transactions cannot be reversed. Always confirm your wallet address before withdrawing.',
              'You are responsible for any taxes, reporting, or legal obligations that apply to rewards you receive in your country.',
              'We may withhold or reverse rewards obtained through fraud, manipulation, or breach of these Terms.',
            ]}
          />
        </Section>

        <Section title="6. Partner projects">
          <p>
            Projects apply through the partnership form. Submitting an application does not
            guarantee a campaign. Campaign scope, budget, timeline, and deliverables are
            agreed separately before a campaign goes live. Partner projects are responsible
            for the accuracy of their briefs and claims, and for funding agreed rewards.
            AkatsukiLabs does not endorse any project, token, or investment, and nothing on
            the Platform is financial advice.
          </p>
        </Section>

        <Section title="7. Acceptable use">
          <p>You agree not to:</p>
          <Bullets
            items={[
              'Manipulate metrics, buy engagement, use bots, or misrepresent your audience or results;',
              'Post spam, scams, misleading financial claims, or content that violates X’s policies or the law;',
              'Attempt to access other users’ accounts, data, or non-public parts of the Platform;',
              'Interfere with the Platform’s operation, security, or other users’ experience;',
              'Use the Platform to promote illegal products, services, or schemes.',
            ]}
          />
        </Section>

        <Section title="8. Content and intellectual property">
          <p>
            You keep ownership of the content you create. By submitting content to a
            campaign, you grant AkatsukiLabs and the sponsoring project a non-exclusive
            licence to display, share, and reference that content for campaign reporting
            and promotion. The AkatsukiLabs name, logo, and Platform design belong to
            AkatsukiLabs and may not be used without permission.
          </p>
        </Section>

        <Section title="9. Suspension and termination">
          <p>
            We may suspend or terminate accounts that breach these Terms, harm the
            Platform or its community, or present a fraud or security risk. Where
            appropriate, we will explain the reason and may allow an appeal through our
            support channels. You may stop using the Platform at any time; earned and
            approved rewards remain payable under Section 5 unless they were obtained in
            breach of these Terms.
          </p>
        </Section>

        <Section title="10. Disclaimers and liability">
          <p>
            The Platform is provided “as is”. We work to keep information accurate and the
            service available, but we do not guarantee uninterrupted access, approval into
            the creator pool, campaign selection, specific earnings, or the performance of
            any project or token. To the maximum extent permitted by law, AkatsukiLabs is
            not liable for indirect or consequential losses, lost profits, or losses caused
            by third-party services (including X, wallet providers, and blockchain
            networks) or by your own wallet security.
          </p>
        </Section>

        <Section title="11. Changes to these Terms">
          <p>
            We may update these Terms as the Platform evolves. Material changes will be
            reflected on this page with a new effective date. Continuing to use the
            Platform after an update means you accept the revised Terms.
          </p>
        </Section>

        <Section title="12. Contact">
          <p>
            Questions about these Terms can be sent through the partnership form on this
            site or via our official X account. Please include your creator username (if
            applicable) so we can help you faster.
          </p>
        </Section>
      </LegalShell>
    );
  }

  if (mode === 'privacy') {
    return (
      <LegalShell
        eyebrow="AkatsukiLabs"
        title="Privacy Policy"
        intro="This Privacy Policy explains what information AkatsukiLabs collects, why we collect it, how we use and protect it, and the choices you have. It applies to creators, partner projects, and visitors of this site."
      >
        <Section title="1. Information we collect">
          <p><strong className="text-zinc-200">Account information.</strong> When you sign in with X, we receive your X username, display name, and profile picture from X. If you optionally connect Google, we receive your Google email address and name. We never receive your X or Google password.</p>
          <p><strong className="text-zinc-200">Creator application information.</strong> The details you submit when joining — portfolio links, social channels, audience information, and your application answers.</p>
          <p><strong className="text-zinc-200">Campaign information.</strong> Campaigns you join, posts you submit, and their public performance metrics on X (such as views, likes, replies, and reposts), which we check to verify results.</p>
          <p><strong className="text-zinc-200">Wallet information.</strong> The public wallet address connected to your account and your on-chain USDC balance, which is public blockchain data. We never have access to your private key or recovery phrase; those stay inside your wallet provider’s secure system.</p>
          <p><strong className="text-zinc-200">Partner information.</strong> Contact details and project information submitted through the partnership form.</p>
          <p><strong className="text-zinc-200">Technical information.</strong> Basic device, browser, and usage data needed to operate, secure, and improve the site, including cookies or local storage used for sign-in sessions and theme preferences.</p>
        </Section>

        <Section title="2. How we use your information">
          <Bullets
            items={[
              'To review creator applications and verify identity, content quality, and audience authenticity;',
              'To run campaigns: matching creators to briefs, reviewing submissions, tracking performance, and calculating rewards;',
              'To process USDC payouts to your wallet and keep reward records;',
              'To show approved creators in the public creator directory (see Section 3);',
              'To communicate with you about your application, campaigns, and account;',
              'To protect the Platform against fraud, manipulation, and abuse, including keeping administrative audit logs;',
              'To improve the Platform and understand how it is used.',
            ]}
          />
        </Section>

        <Section title="3. What is public">
          <p>
            Only approved creators appear publicly. Your public profile may show your X
            display name, username, profile picture, bio information you provided, and
            verified performance statistics. Private information — your email address,
            application answers, and contact details — is never shown publicly and is
            restricted to you and authorised AkatsukiLabs staff. Suspended or unapproved
            creators do not appear anywhere on the public site.
          </p>
        </Section>

        <Section title="4. How we share information">
          <p>We do not sell your personal information. We share it only:</p>
          <Bullets
            items={[
              'With partner projects, limited to what they need for a campaign you joined (such as your public profile, submitted posts, and performance results);',
              'With service providers that help us operate the Platform, such as authentication and wallet infrastructure (Privy), database and hosting providers (Google Firebase and Vercel), under their own privacy commitments;',
              'When required by law, legal process, or to protect the rights, safety, and security of AkatsukiLabs, our users, or the public;',
              'In connection with a merger, acquisition, or transfer of the business, with notice where required.',
            ]}
          />
          <p>
            Public blockchain transactions, including payouts to your wallet address, are
            visible to anyone on the network and cannot be deleted.
          </p>
        </Section>

        <Section title="5. Data security">
          <p>
            We use access controls so that private data is available only to the account
            owner and authorised staff with the permissions their role requires.
            Administrative actions are logged for accountability. No system is perfectly
            secure, so please protect your X and Google accounts and your wallet recovery
            phrase — anyone with your recovery phrase controls your wallet, and we cannot
            recover it for you.
          </p>
        </Section>

        <Section title="6. Data retention">
          <p>
            We keep account, application, campaign, and reward records for as long as your
            account is active and as needed for operational, accounting, and legal
            purposes. If your account is deleted, we remove or anonymise personal data
            that we no longer need, except records we must retain (for example, payout and
            audit records) and public blockchain data, which we cannot alter.
          </p>
        </Section>

        <Section title="7. Your choices and rights">
          <Bullets
            items={[
              'Access and correction: you can view and update much of your profile information from your dashboard, and ask us to correct inaccurate data;',
              'Deletion: you may request deletion of your creator account and personal data, subject to the retention limits above;',
              'Google connection: connecting Google is optional; your X account remains your primary creator identity;',
              'Communications: account and campaign messages are part of the service; you can stop using the Platform at any time.',
            ]}
          />
          <p>
            Depending on where you live, you may have additional rights under laws such as
            the GDPR or similar regulations. Contact us to exercise any of these rights and
            we will respond within a reasonable time.
          </p>
        </Section>

        <Section title="8. Children">
          <p>
            AkatsukiLabs is not intended for anyone under 18. We do not knowingly collect
            personal information from minors; if we learn that we have, we will delete it.
          </p>
        </Section>

        <Section title="9. International users">
          <p>
            Our creators and partners are located around the world, and your information
            may be processed in countries other than your own by us and our service
            providers. We take reasonable steps to protect it wherever it is processed.
          </p>
        </Section>

        <Section title="10. Changes to this policy">
          <p>
            We may update this Privacy Policy as the Platform changes. Updates will be
            posted on this page with a new effective date, and significant changes will be
            communicated through the Platform where appropriate.
          </p>
        </Section>

        <Section title="11. Contact">
          <p>
            For privacy questions or requests, contact us through the partnership form on
            this site or via our official X account. Please include your creator username
            (if applicable) so we can locate your account.
          </p>
        </Section>
      </LegalShell>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 space-y-12">
      <div className="space-y-4">
        <p className="font-doto text-xs sm:text-sm font-bold uppercase tracking-[0.3em] text-amber-400">
          About AkatsukiLabs
        </p>
        <h1 className="font-display text-3xl sm:text-5xl font-bold text-white tracking-tight text-balance">
          A managed creator network for credible Web3 growth.
        </h1>
        <p className="text-base sm:text-lg text-zinc-400 leading-relaxed">
          AkatsukiLabs connects Web3 projects with verified creators on X. We are not an
          open marketplace where anyone can post a bounty and hope for the best. We run a
          managed creator pool: every creator is reviewed by a human, every campaign is
          briefed and supervised, and every result is checked before rewards are paid.
        </p>
        <p className="text-base text-zinc-400 leading-relaxed">
          Web3 projects routinely struggle to separate authentic educators and community
          voices from low-signal promotional networks. Creators, on the other side, are
          tired of chasing projects, unclear briefs, and unpaid work. AkatsukiLabs exists
          to fix both sides of that problem — one network, creators in every corner.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        <div className="space-y-2">
          <p className="font-doto text-sm font-bold text-amber-400">01</p>
          <h2 className="font-display text-lg font-bold text-white">Verified creator pool</h2>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Creators join as a reserve pool and pass manual review of their portfolio,
            audience authenticity, and content quality before they can join any campaign.
            No bought followers, no bot engagement, no anonymous bounty hunters.
          </p>
        </div>
        <div className="space-y-2">
          <p className="font-doto text-sm font-bold text-amber-400">02</p>
          <h2 className="font-display text-lg font-bold text-white">Managed campaigns</h2>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Projects bring a brief; we handle creator selection, slot allocation,
            deadlines, submission review, and performance tracking. Posts are checked
            against the brief and their real X metrics are verified — never guessed.
          </p>
        </div>
        <div className="space-y-2">
          <p className="font-doto text-sm font-bold text-amber-400">03</p>
          <h2 className="font-display text-lg font-bold text-white">USDC payouts, on-chain</h2>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Approved work earns USDC, paid directly to each creator’s own wallet. Creators
            control their funds and can withdraw whenever they want — no pending-request
            queues, no opaque spreadsheets.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="font-display text-2xl font-bold text-white">How it works</h2>
        <div className="space-y-3 text-sm sm:text-[15px] text-zinc-400 leading-relaxed">
          <p>
            <strong className="text-zinc-200">For creators:</strong> sign in with X, submit
            your application, and wait for manual verification. Once approved, you can
            browse live campaigns, join the ones that fit your audience, publish your post,
            and submit it for review. Approved submissions earn USDC rewards in your
            wallet.
          </p>
          <p>
            <strong className="text-zinc-200">For projects:</strong> tell us about your
            project through the partnership form. We agree on goals, budget, and timeline,
            then run the campaign with creators from our verified pool and report real,
            checked performance — views, engagement, and the posts behind them.
          </p>
          <p>
            <strong className="text-zinc-200">Our standards:</strong> real audiences over
            inflated numbers, honest content over hype, and clear terms for everyone.
            Creators who manipulate engagement are removed; projects that mislead creators
            are not run again. That is how a small, managed network stays credible as it
            grows.
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row flex-wrap gap-3 pt-2">
        <Button onClick={() => onNavigate('join')}>Join as Creator</Button>
        <Button variant="secondary" onClick={() => onNavigate('partnership')}>
          Partner With AkatsukiLabs
        </Button>
        <Button variant="secondary" onClick={() => onNavigate('creators')}>
          Browse Creator Directory
        </Button>
      </div>
    </div>
  );
}
