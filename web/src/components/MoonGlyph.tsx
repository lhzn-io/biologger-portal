/**
 * The moon's phase as a small disc, lit side as seen from the northern hemisphere (right while waxing, left while
 * waning). The terminator is a half ellipse whose width follows the lit fraction.
 */
export function MoonGlyph({ lit, waxing, size = 14, title }: { lit: number; waxing: boolean; size?: number; title?: string }) {
  const r = 6;
  const k = Math.min(1, Math.max(0, lit));
  const rx = r * Math.abs(2 * k - 1);
  // The lit side's outer edge, top to bottom (through the right while waxing), then back up along the terminator,
  // which bulges toward the lit side for a crescent and away from it for a gibbous moon.
  const outer = waxing ? 1 : 0;
  const term = waxing ? (k > 0.5 ? 1 : 0) : k > 0.5 ? 0 : 1;
  const d = `M0,${-r} A${r},${r} 0 0 ${outer} 0,${r} A${rx.toFixed(2)},${r} 0 0 ${term} 0,${-r} Z`;
  return (
    <svg viewBox="-7 -7 14 14" width={size} height={size} role="img" aria-label={title} className="inline-block align-middle">
      {title && <title>{title}</title>}
      <circle r={r} fill="#334155" stroke="#94a3b8" strokeOpacity={0.5} strokeWidth={0.6} />
      {k > 0.01 && <path d={d} fill="#e5e7eb" />}
    </svg>
  );
}
