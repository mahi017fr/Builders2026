import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { CreatorProfile } from '../../types/builders';
import { formatNumberCompact } from '../../lib/validation';

export interface BubbleCreator {
  creator: CreatorProfile;
  followers: number | null;
  verified: boolean;
  avatarUrl: string;
  match: boolean;
}

interface Node {
  item: BubbleCreator;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  rVel: number;
  targetR: number;
  phase: number;
  img: HTMLImageElement | null;
  imgReady: boolean;
}

/**
 * Interactive creator bubble canvas.
 *
 * A small custom force simulation (centre pull weighted by size,
 * collision separation, gentle float, soft pointer attraction) with
 * spring radius changes, rendered on canvas for 60fps with 200+
 * creators. Matching bubbles regroup at the centre; non-matching
 * ones shrink away; new matches pop in. Only the creators passed in
 * (approved, public profiles) are ever shown, so a newly approved
 * creator appears automatically on the next load.
 */
export function CreatorBubbles({
  items,
  theme,
  onSelect,
}: {
  items: BubbleCreator[];
  theme: 'dark' | 'light';
  onSelect: (c: CreatorProfile) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nodesRef = useRef<Map<string, Node>>(new Map());
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const hoverUidRef = useRef<string | null>(null);
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const [hover, setHover] = useState<{
    uid: string;
    x: number;
    y: number;
  } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  // Keep nodes in sync with the creator list + filter matches.
  useEffect(() => {
    const nodes = nodesRef.current;
    const seen = new Set<string>();
    const maxFollowers = Math.max(
      1,
      ...items.map((i) => i.followers ?? 0)
    );
    const area = Math.max(1, size.w * size.h);
    // Fit factor so the whole cluster fits the canvas at any count.
    const fit = Math.min(
      1,
      Math.sqrt(area / Math.max(1, items.length) / 9000)
    );
    const radiusFor = (followers: number | null) => {
      const t =
        followers == null
          ? 0
          : Math.sqrt(Math.max(0, followers) / maxFollowers);
      return (24 + t * 52) * Math.max(0.45, fit);
    };

    items.forEach((item, index) => {
      seen.add(item.creator.uid);
      const targetR = item.match ? radiusFor(item.followers) : 0;
      const existing = nodes.get(item.creator.uid);
      if (existing) {
        existing.item = item;
        existing.targetR = targetR;
        return;
      }
      // New creator: start near the centre at radius 0 so the spring
      // pops the bubble in. Biggest creators start closest to centre.
      const angle = index * 2.399963;
      const dist = 18 + index * 7;
      const node: Node = {
        item,
        x: size.w / 2 + Math.cos(angle) * dist,
        y: size.h / 2 + Math.sin(angle) * dist,
        vx: 0,
        vy: 0,
        r: 0,
        rVel: 0,
        targetR,
        phase: Math.random() * Math.PI * 2,
        img: null,
        imgReady: false,
      };
      if (item.avatarUrl) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          node.imgReady = true;
        };
        img.src = item.avatarUrl;
        node.img = img;
      }
      nodes.set(item.creator.uid, node);
    });
    for (const uid of [...nodes.keys()]) {
      if (!seen.has(uid)) nodes.delete(uid);
    }
  }, [items, size]);

  // Canvas sizing.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => {
      const rect = wrap.getBoundingClientRect();
      setSize({ w: rect.width, h: rect.height });
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  // Simulation + render loop.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.w === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);
    const reduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(32, now - last) / 16.667;
      last = now;
      const cx = size.w / 2;
      const cy = size.h / 2;
      const nodes = [...nodesRef.current.values()];
      const pointer = pointerRef.current;
      const t = now / 1000;

      for (const n of nodes) {
        // Spring radius (pop-in / shrink-out with a soft overshoot).
        // Reduced motion: jump straight to the target size.
        if (reduced) {
          n.r = n.targetR;
          n.rVel = 0;
        } else {
          n.rVel += (n.targetR - n.r) * 0.055 * dt;
          n.rVel *= Math.pow(0.78, dt);
          n.r += n.rVel * dt;
        }
        if (n.r < 0) n.r = 0;
        if (n.r < 0.5 && n.targetR === 0) continue;

        // Centre pull — bigger bubbles are pulled harder, so the
        // biggest creators settle nearest the middle.
        const pull = 0.0016 + (n.r / 76) * 0.004;
        n.vx += (cx - n.x) * pull * dt;
        n.vy += (cy - n.y) * pull * dt;

        if (!reduced) {
          // Gentle water float.
          n.vx += Math.sin(t * 0.7 + n.phase) * 0.012 * dt;
          n.vy += Math.cos(t * 0.55 + n.phase * 1.3) * 0.012 * dt;
          // Nearby bubbles drift softly towards the pointer.
          if (pointer.active) {
            const dx = pointer.x - n.x;
            const dy = pointer.y - n.y;
            const d = Math.hypot(dx, dy);
            if (d > 1 && d < 240) {
              const f = (1 - d / 240) * 0.045;
              n.vx += (dx / d) * f * dt;
              n.vy += (dy / d) * f * dt;
            }
          }
        }

        n.vx *= Math.pow(0.86, dt);
        n.vy *= Math.pow(0.86, dt);
        n.x += n.vx * dt;
        n.y += n.vy * dt;

        // Soft bounds.
        const m = n.r + 4;
        if (n.x < m) n.x += (m - n.x) * 0.2;
        if (n.x > size.w - m) n.x -= (n.x - (size.w - m)) * 0.2;
        if (n.y < m) n.y += (m - n.y) * 0.2;
        if (n.y > size.h - m) n.y -= (n.y - (size.h - m)) * 0.2;
      }

      // Collision separation — touching, never overlapping.
      for (let iter = 0; iter < 2; iter++) {
        for (let i = 0; i < nodes.length; i++) {
          const a = nodes[i];
          if (a.r < 0.5) continue;
          for (let j = i + 1; j < nodes.length; j++) {
            const b = nodes[j];
            if (b.r < 0.5) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const min = a.r + b.r + 2;
            const d2 = dx * dx + dy * dy;
            if (d2 >= min * min || d2 === 0) continue;
            const d = Math.sqrt(d2);
            const push = ((min - d) / d) * 0.5;
            const total = a.r + b.r;
            a.x -= dx * push * (b.r / total);
            a.y -= dy * push * (b.r / total);
            b.x += dx * push * (a.r / total);
            b.y += dy * push * (a.r / total);
          }
        }
      }

      // Draw.
      const light = themeRef.current === 'light';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.w, size.h);
      const sorted = [...nodes].sort((a, b) => b.r - a.r);
      for (const n of sorted) {
        if (n.r < 0.5) continue;
        const hovered = hoverUidRef.current === n.item.creator.uid;
        const r = n.r * (hovered ? 1.1 : 1);

        ctx.save();
        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.shadowColor = light
          ? 'rgba(24,24,27,0.22)'
          : 'rgba(0,0,0,0.55)';
        ctx.shadowBlur = light ? 14 : 18;
        ctx.shadowOffsetY = 6;
        ctx.fillStyle = light ? '#f4f4f5' : '#17171c';
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.clip();

        if (n.img && n.imgReady) {
          ctx.drawImage(n.img, n.x - r, n.y - r, r * 2, r * 2);
        } else {
          const grad = ctx.createLinearGradient(
            n.x - r,
            n.y - r,
            n.x + r,
            n.y + r
          );
          grad.addColorStop(0, '#f5b82e');
          grad.addColorStop(1, '#b45309');
          ctx.fillStyle = grad;
          ctx.fillRect(n.x - r, n.y - r, r * 2, r * 2);
          ctx.fillStyle = 'rgba(26,18,0,0.85)';
          ctx.font = `700 ${Math.max(12, r * 0.7)}px Outfit, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            (n.item.creator.displayName || '?')[0].toUpperCase(),
            n.x,
            n.y + 1
          );
        }

        // Glossy bubble-gum shine: curved highlight top-left.
        const shine = ctx.createRadialGradient(
          n.x - r * 0.38,
          n.y - r * 0.48,
          r * 0.05,
          n.x - r * 0.38,
          n.y - r * 0.48,
          r * 0.95
        );
        shine.addColorStop(
          0,
          light ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.55)'
        );
        shine.addColorStop(0.45, 'rgba(255,255,255,0.14)');
        shine.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = shine;
        ctx.fillRect(n.x - r, n.y - r, r * 2, r * 2);
        ctx.restore();

        // Rim light.
        ctx.beginPath();
        ctx.arc(n.x, n.y, r - 0.75, 0, Math.PI * 2);
        ctx.strokeStyle = hovered
          ? 'rgba(245,184,46,0.95)'
          : light
            ? 'rgba(24,24,27,0.14)'
            : 'rgba(255,255,255,0.22)';
        ctx.lineWidth = hovered ? 2.5 : 1.25;
        ctx.stroke();
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [size]);

  const nodeAt = (x: number, y: number): Node | null => {
    const nodes = [...nodesRef.current.values()]
      .filter((n) => n.r > 4)
      .sort((a, b) => a.r - b.r);
    for (const n of nodes) {
      if (Math.hypot(x - n.x, y - n.y) <= n.r) return n;
    }
    return null;
  };

  const localPos = (e: React.PointerEvent | React.MouseEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const hoveredItem = hover
    ? items.find((i) => i.creator.uid === hover.uid)
    : undefined;

  return (
    <div ref={wrapRef} className="absolute inset-0">
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none"
        role="img"
        aria-label="Creator bubbles. Use the list of creator buttons to open a profile with the keyboard."
        onPointerMove={(e) => {
          const p = localPos(e);
          pointerRef.current = { ...p, active: true };
          const n = nodeAt(p.x, p.y);
          const uid = n?.item.creator.uid ?? null;
          if (uid !== hoverUidRef.current) {
            hoverUidRef.current = uid;
            setHover(n ? { uid: uid!, x: n.x, y: n.y - n.r } : null);
          } else if (n) {
            setHover({ uid: uid!, x: n.x, y: n.y - n.r });
          }
          if (canvasRef.current) {
            canvasRef.current.style.cursor = n ? 'pointer' : 'default';
          }
        }}
        onPointerLeave={() => {
          pointerRef.current.active = false;
          hoverUidRef.current = null;
          setHover(null);
        }}
        onClick={(e) => {
          const p = localPos(e);
          const n = nodeAt(p.x, p.y);
          if (n) onSelectRef.current(n.item.creator);
        }}
      />

      {hover && hoveredItem && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-xl border border-white/10 bg-[#111115] px-3.5 py-2.5 text-center shadow-2xl"
          style={{
            left: Math.min(Math.max(hover.x, 90), Math.max(90, size.w - 90)),
            top: Math.max(hover.y - 10, 64),
          }}
        >
          <p className="flex items-center justify-center gap-1.5 font-display text-sm font-bold text-white whitespace-nowrap">
            {hoveredItem.creator.displayName}
            {hoveredItem.verified && (
              <CheckCircle2 className="h-4 w-4 text-amber-400" />
            )}
          </p>
          <p className="text-xs text-zinc-400 whitespace-nowrap">
            @{hoveredItem.creator.username}
            {hoveredItem.followers != null
              ? ` · ${formatNumberCompact(hoveredItem.followers)} followers`
              : ''}
          </p>
        </div>
      )}

      {/* Keyboard access: every matching profile is a real button. */}
      <ul className="sr-only">
        {items
          .filter((i) => i.match)
          .map((i) => (
            <li key={i.creator.uid}>
              <button
                type="button"
                onFocus={() => {
                  hoverUidRef.current = i.creator.uid;
                  const n = nodesRef.current.get(i.creator.uid);
                  if (n) setHover({ uid: i.creator.uid, x: n.x, y: n.y - n.r });
                }}
                onBlur={() => {
                  hoverUidRef.current = null;
                  setHover(null);
                }}
                onClick={() => onSelect(i.creator)}
              >
                {i.creator.displayName} (@{i.creator.username})
                {i.followers != null
                  ? `, ${i.followers.toLocaleString()} followers`
                  : ''}
              </button>
            </li>
          ))}
      </ul>
    </div>
  );
}
