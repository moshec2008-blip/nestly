"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * A one-time Chanukah invitation to plan a trip, shown until the end of Friday 11.12.2026
 * (Israel time). Once closed or followed it never comes back on this device.
 */
const PROMO_ID = "nestly-promo-chanukah-trips-5787";
const PROMO_ENDS = Date.parse("2026-12-11T22:00:00Z"); // midnight Israel time, end of Friday
const FIRST_NIGHT = Date.parse("2026-12-04T14:00:00Z"); // Friday 4.12, 16:00 Israel time

export function shouldShowPromo(pathname: string, tourId?: string) {
  try {
    if (Date.now() >= PROMO_ENDS) return false;
    if (pathname.startsWith("/trips")) return false;
    if (window.localStorage.getItem(PROMO_ID) === "seen") return false;
    // Never on top of a screen's first-visit tour.
    if (tourId && window.localStorage.getItem(`nestly-tour-${tourId}`) !== "done") return false;
    return true;
  } catch {
    return false;
  }
}

/** How many lights burn on the menorah picture right now (a new one each evening). */
export function chanukahLights(now: number) {
  const nights = Math.floor((now - FIRST_NIGHT) / 86_400_000) + 1;
  return Math.min(8, Math.max(1, nights));
}

// Cup positions, right to left: the first light is on the right, a new one is added on its left each night.
const CUPS = [234, 210, 186, 162, 98, 74, 50, 26];
// Little gold sparks drifting down the card (left %, delay s, size px).
const SPARKS: Array<[number, number, number]> = [
  [8, 0, 5], [22, 1.6, 4], [37, 0.8, 6], [55, 2.3, 4], [68, 0.4, 5], [81, 1.9, 6], [92, 1.1, 4],
];

function Flame({ x, y, delay }: { x: number; y: number; delay: number }) {
  return (
    <g className="s-chanukah-flame" style={{ animationDelay: `${delay}s`, transformOrigin: `${x}px ${y + 12}px` }}>
      <ellipse cx={x} cy={y + 2} rx="13" ry="17" fill="url(#s-chanukah-glow)" />
      <path d={`M${x} ${y - 10} C ${x + 6.5} ${y - 2}, ${x + 6.5} ${y + 7}, ${x} ${y + 11} C ${x - 6.5} ${y + 7}, ${x - 6.5} ${y - 2}, ${x} ${y - 10} Z`} fill="url(#s-chanukah-fire)" />
      <path d={`M${x} ${y} C ${x + 2.6} ${y + 3}, ${x + 2.6} ${y + 7}, ${x} ${y + 9} C ${x - 2.6} ${y + 7}, ${x - 2.6} ${y + 3}, ${x} ${y} Z`} fill="#fffaf0" />
    </g>
  );
}

function Menorah({ lights }: { lights: number }) {
  return (
    <svg className="s-chanukah-menorah" viewBox="0 0 260 168" role="img" aria-label={`חנוכייה עם ${lights} נרות דולקים`}>
      <defs>
        <linearGradient id="s-chanukah-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe6a3" />
          <stop offset="0.5" stopColor="#f2c25c" />
          <stop offset="1" stopColor="#c48a22" />
        </linearGradient>
        <radialGradient id="s-chanukah-fire" cx="50%" cy="72%" r="70%">
          <stop offset="0" stopColor="#fff1b8" />
          <stop offset="0.5" stopColor="#ffbe45" />
          <stop offset="1" stopColor="#ff7a2a" />
        </radialGradient>
        <radialGradient id="s-chanukah-glow">
          <stop offset="0" stopColor="rgba(255, 205, 110, 0.6)" />
          <stop offset="1" stopColor="rgba(255, 205, 110, 0)" />
        </radialGradient>
      </defs>
      <rect x="92" y="152" width="76" height="10" rx="5" fill="url(#s-chanukah-gold)" />
      <rect x="110" y="143" width="40" height="11" rx="4" fill="url(#s-chanukah-gold)" />
      <rect x="125" y="104" width="10" height="41" rx="3" fill="url(#s-chanukah-gold)" />
      <rect x="12" y="100" width="236" height="8" rx="4" fill="url(#s-chanukah-gold)" />
      {/* the shamash, raised in the middle */}
      <rect x="125" y="62" width="10" height="40" rx="3" fill="url(#s-chanukah-gold)" />
      <rect x="117" y="56" width="26" height="7" rx="3" fill="url(#s-chanukah-gold)" />
      <rect x="126" y="34" width="8" height="22" rx="2" fill="#f4f7ff" />
      <Flame x={130} y={22} delay={0.2} />
      {CUPS.map((x, i) => (
        <g key={x}>
          <rect x={x - 11} y="93" width="22" height="7" rx="3" fill="url(#s-chanukah-gold)" />
          <rect x={x - 4} y="71" width="8" height="22" rx="2" fill={i < lights ? "#f4f7ff" : "rgba(244, 247, 255, 0.3)"} />
          {i < lights && <Flame x={x} y={59} delay={(i * 0.37) % 1.3} />}
        </g>
      ))}
    </svg>
  );
}

/** A small spinning dreidel. */
function Dreidel({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 40 56" aria-hidden="true">
      <rect x="18" y="0" width="4" height="12" rx="2" fill="#f4f7ff" />
      <path d="M6 12 H34 V34 L20 54 L6 34 Z" fill="url(#s-chanukah-dreidel)" stroke="rgba(255,255,255,0.5)" strokeWidth="1" />
      <defs>
        <linearGradient id="s-chanukah-dreidel" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe6a3" />
          <stop offset="1" stopColor="#c48a22" />
        </linearGradient>
      </defs>
      <text x="20" y="30" textAnchor="middle" fontSize="15" fontWeight="800" fill="#1d3a8a">
        נ
      </text>
    </svg>
  );
}

export default function SeasonPromo({ onDone }: { onDone: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [lights] = useState(() => chanukahLights(Date.now()));
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function close(go: boolean) {
    try {
      window.localStorage.setItem(PROMO_ID, "seen");
    } catch {
      // ignore
    }
    ref.current?.close();
    onDone();
    if (go) router.push("/trips");
  }

  return (
    <dialog ref={ref} className="s-chanukah" aria-labelledby="s-chanukah-title" onCancel={() => close(false)}>
      <div className="s-chanukah-sky" aria-hidden="true">
        {SPARKS.map(([left, delay, size]) => (
          <span key={left} style={{ left: `${left}%`, animationDelay: `${delay}s`, width: size, height: size }} />
        ))}
      </div>
      <span className="s-chanukah-star s-chanukah-star-1" aria-hidden="true">✦</span>
      <span className="s-chanukah-star s-chanukah-star-2" aria-hidden="true">✦</span>
      <span className="s-chanukah-star s-chanukah-star-3" aria-hidden="true">✦</span>
      <Dreidel className="s-chanukah-dreidel" />
      <div className="s-chanukah-body">
        <p className="s-chanukah-greeting">חנוכה שמח!</p>
        <Menorah lights={lights} />
        <h2 id="s-chanukah-title">יוצאים לטייל בחנוכה?</h2>
        <p className="s-chanukah-text">
          תכננו את הטיול ב־Nestly: תקציב, כמה לשים בצד, ולאן הולך הכסף — הכול במקום אחד.
        </p>
        <button type="button" className="s-chanukah-go" autoFocus onClick={() => close(true)}>
          לתכנון הטיול
        </button>
        <button type="button" className="s-chanukah-later" onClick={() => close(false)}>
          לא עכשיו
        </button>
      </div>
    </dialog>
  );
}
