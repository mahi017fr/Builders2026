/**
 * PromoVideoSection — the AkatsukiLabs promo film, embedded with a native
 * player. Sits at the bottom of the home page, so the film is the last
 * thing before the footer. The two partner buttons (Apply for Partnership
 * / Read Methodology) sit right below the video — they moved here from
 * the Partnership CTA section, which Mahi had removed 2026-12-05.
 *
 * The video + poster live in public/videos/ (uploaded via the GitHub web UI;
 * binary files cannot go through the contents API):
 *   /videos/akatsuki-promo.mp4        — 20s, 1920x1080, ~5.6 MB
 *   /videos/akatsuki-promo-poster.jpg — "Meet AkatsukiLabs" title frame
 *
 * Theme-safe classes (same pattern as the workflow cards): the frame uses
 * bg-[#0D0D11] (remaps to white in light mode), the title uses text-white
 * (remaps to dark in light mode), and the eyebrow is amber in light /
 * white in dark via dark: variants.
 */
import type { AppRoute } from '../../types/builders';
import { Button } from '../ui/Primitives';

interface PromoVideoSectionProps {
  onNavigate: (route: AppRoute) => void;
}

export function PromoVideoSection({ onNavigate }: PromoVideoSectionProps) {
  return (
    <section
      id="promo-video"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 border-t border-white/[0.06]"
    >
      <div className="text-center max-w-2xl mx-auto">
        <p className="text-xs font-semibold tracking-[0.2em] uppercase text-amber-400 dark:text-white">
          Watch the film
        </p>
        <h2
          className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-white tracking-tight mt-3"
          style={{ textWrap: 'balance' }}
        >
          AkatsukiLabs in 20 seconds.
        </h2>
        <p className="text-sm sm:text-base text-zinc-400 leading-relaxed mt-3">
          From chasing creators one DM at a time to verified creators, live
          tracking, and instant USDC — watch how it works.
        </p>
      </div>

      <div className="mt-8 sm:mt-10 max-w-4xl mx-auto">
        <div className="relative rounded-2xl bg-[#0D0D11] border border-amber-400/25 overflow-hidden shadow-[0_0_60px_-15px_rgba(245,158,11,0.35)]">
          <video
            className="w-full aspect-video object-cover block"
            src="/videos/akatsuki-promo.mp4"
            poster="/videos/akatsuki-promo-poster.jpg"
            controls
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            aria-label="AkatsukiLabs promo video"
          />
          <span className="absolute top-3 right-3 rounded-full bg-black/60 text-white text-xs font-medium px-2.5 py-1 pointer-events-none">
            0:20
          </span>
        </div>
      </div>

      {/* Partner buttons — moved here from the removed Partnership CTA. */}
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Button size="lg" onClick={() => onNavigate('partnership')}>
          Apply for Partnership
        </Button>
        <Button
          size="lg"
          variant="secondary"
          onClick={() => onNavigate('about')}
        >
          Read Methodology
        </Button>
      </div>
    </section>
  );
}
