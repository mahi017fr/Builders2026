import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { CreatorProfile } from '../../types/builders';
import { formatNumberCompact } from '../../lib/validation';

export interface BubbleCreator {
  creator: CreatorProfile;
  followers: number | null;
  verified: boolean;
  avatarUrl: string;
  /** X display name + handle (from X, not account-creation input). */
  displayName: string;
  handle: string;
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
}

/**
 * Interactive creator bubbles.
 *
 * A small custom force simulation (centre pull weighted by size,
 * collision separation, gentle float, soft pointer attraction) with
 * spring radius changes, rendered as DOM bubbles moved with transforms
 * so profiles stay real, keyboard-focusable buttons. Matching bubbles
 * regroup at the centre; non-matching ones shrink away; new matches
 * pop in. Only the creators passed in (approved, public profiles) are
 * ever shown, so a newly approved creator appears automatically.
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
  const nodesRef = useRef<Map<string, Node>>(new Map());
  const elsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const hoverUidRef = useRef<string | null>(null);
  const [hover, setHover] = useState<{
    uid: string;
    x: number;
    y: number;
  } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [, setNodesVersion] = useState(0);

  // Keep nodes in sync with the creator list + filter matches.
  useEffect(() => {
    if (size.w === 0) return;
    const nodes = nodesRef.current;
    const seen = new Set<string>();
    const maxFollowers = Math.max(1, ...items.map((i) => i.followers ?? 0));
    const area = Math.max(1, size.w * size.h);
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

    let changed = false;
    items.forEach((item, index) => {
      seen.add(item.creator.uid);
      const targetR = item.match ? radiusFor(item.followers) : 0;
      const existing = nodes.get(item.creator.uid);
      if (existing) {
        existing.item = item;
        existing.targetR = targetR;
        return;
      }
      const angle = index * 2.399963;
      const dist = 18 + index * 7;
      nodes.set(item.creator.uid, {
        item,
        x: size.w / 2 + Math.cos(angle) * dist,
        y: size.h / 2 + Math.sin(angle) * dist,
        vx: 0,
        vy: 0,
        r: 0,
        rVel: 0,
        targetR,
        phase: Math.random() * Math.PI * 2,
      });
      changed = true;
    });
    for (const uid of [...nodes.keys()]) {
      if (!seen.has(uid)) {
        nodes.delete(uid);
        changed = true;
      }
    }
    if (changed) setNodesVersion((v) => v + 1);
  }, [items, size]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => {
      const rect = wrap.getBoundingClientRect();
      setSize((prev) =>
        Math.abs(prev.w - rect.width) < 1 &&
        Math.abs(prev.h - rect.height) < 1
          ? prev
          : { w: rect.width, h: rect.height }
      );
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  // Simulation loop: physics + direct transform writes (no re-render).
  useEffect(() => {
    if (size.w === 0) return;
    const reduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(32, Math.max(1, now - last)) / 16.667;
      last = now;
      const cx = size.w / 2;
      const cy = size.h / 2;
      const nodes = [...nodesRef.current.values()];
      const pointer = pointerRef.current;
      const t = now / 1000;

      for (const n of nodes) {
        if (reduced) {
          n.r = n.targetR;
          n.rVel = 0;
        } else {
          n.rVel += (n.targetR - n.r) * 0.055 * dt;
          n.rVel *= Math.pow(0.78, dt);
          n.r += n.rVel * dt;
        }
        if (n.r < 0) n.r = 0;
        if (n.r < 0.5 && n.targetR === 0) {
          const el = elsRef.current.get(n.item.creator.uid);
          if (el) el.style.display = 'none';
          continue;
        }

        const pull = 0.0016 + (n.r / 76) * 0.004;
        n.vx += (cx - n.x) * pull * dt;
        n.vy += (cy - n.y) * pull * dt;

        if (!reduced) {
          n.vx += Math.sin(t * 0.7 + n.phase) * 0.012 * dt;
          n.vy += Math.cos(t * 0.55 + n.phase * 1.3) * 0.012 * dt;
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

        const m = n.r + 4;
        if (n.x < m) n.x += (m - n.x) * 0.2;
        if (n.x > size.w - m) n.x -= (n.x - (size.w - m)) * 0.2;
        if (n.y < m) n.y += (m - n.y) * 0.2;
        if (n.y > size.h - m) n.y -= (n.y - (size.h - m)) * 0.2;
      }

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

      for (const n of nodes) {
        const el = elsRef.current.get(n.item.creator.uid);
        if (!el || n.r < 0.5) continue;
        const hovered = hoverUidRef.current === n.item.creator.uid;
        const d = n.r * 2 * (hovered ? 1.1 : 1);
        el.style.display = 'block';
        el.style.width = `${d}px`;
        el.style.height = `${d}px`;
        el.style.transform = `translate(${n.x - d / 2}px, ${n.y - d / 2}px)`;
        el.style.zIndex = hovered ? '15' : String(Math.round(n.r / 8));
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [size]);

  const hoveredItem = hover
    ? items.find((i) => i.creator.uid === hover.uid)
    : undefined;
  const light = theme === 'light';
  const nodes = [...nodesRef.current.values()];

  return (
    <div
      ref={wrapRef}
      className="absolute inset-0 isolate overflow-hidden"
      onPointerMove={(e) => {
        const rect = wrapRef.current!.getBoundingClientRect();
        pointerRef.current = {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          active: true,
        };
      }}
      onPointerLeave={() => {
        pointerRef.current.active = false;
      }}
    >
      {nodes.map((n) => {
        const { creator } = n.item;
        return (
          <button
            key={creator.uid}
            type="button"
            ref={(el) => {
              if (el) elsRef.current.set(creator.uid, el);
              else elsRef.current.delete(creator.uid);
            }}
            onClick={() => onSelect(creator)}
            onMouseEnter={() => {
              hoverUidRef.current = creator.uid;
              setHover({ uid: creator.uid, x: n.x, y: n.y - n.r });
            }}
            onMouseLeave={() => {
              hoverUidRef.current = null;
              setHover(null);
            }}
            onFocus={() => {
              hoverUidRef.current = creator.uid;
              setHover({ uid: creator.uid, x: n.x, y: n.y - n.r });
            }}
            onBlur={() => {
              hoverUidRef.current = null;
              setHover(null);
            }}
            aria-label={`${n.item.displayName} (@${n.item.handle})${
              n.item.followers != null
                ? `, ${n.item.followers.toLocaleString()} followers`
                : ''
            } — view profile`}
            className="absolute left-0 top-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 will-change-transform"
            style={{
              width: 0,
              height: 0,
              boxShadow: light
                ? '0 10px 24px rgba(24,24,27,0.22), inset 0 0 0 1px rgba(24,24,27,0.14)'
                : '0 12px 28px rgba(0,0,0,0.55), inset 0 0 0 1px rgba(255,255,255,0.22)',
            }}
          >
            {/* Letter sits underneath; the X picture covers it. It is
                only visible when there is truly no picture (or it
                fails to load). */}
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-amber-600 font-display text-xl font-bold text-[#1a1200]">
              {(n.item.displayName || '?')[0].toUpperCase()}
            </span>
            {n.item.avatarUrl && (
              <img
                key={n.item.avatarUrl}
                src={n.item.avatarUrl}
                alt=""
                draggable={false}
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                className="absolute inset-0 h-full w-full rounded-full object-cover"
              />
            )}
            {/* Glossy bubble-gum shine */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full"
              style={{
                background: `radial-gradient(circle at 32% 26%, rgba(255,255,255,${
                  light ? 0.75 : 0.55
                }) 0%, rgba(255,255,255,0.14) 42%, rgba(255,255,255,0) 68%)`,
              }}
            />
          </button>
        );
      })}

      {hover && hoveredItem && (
        <div
          className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-full rounded-xl border border-white/10 bg-[#111115] px-3.5 py-2.5 text-center shadow-2xl"
          style={{
            left: Math.min(Math.max(hover.x, 90), Math.max(90, size.w - 90)),
            top: Math.max(hover.y - 10, 64),
          }}
        >
          <p className="flex items-center justify-center gap-1.5 font-display text-sm font-bold text-white whitespace-nowrap">
            {hoveredItem.displayName}
            {hoveredItem.verified && (
              <CheckCircle2 className="h-4 w-4 fill-sky-500 text-white" />
            )}
          </p>
          <p className="text-xs text-zinc-400 whitespace-nowrap">
            @{hoveredItem.handle}
            {hoveredItem.followers != null
              ? ` · ${formatNumberCompact(hoveredItem.followers)} followers`
              : ''}
          </p>
        </div>
      )}
    </div>
  );
}
