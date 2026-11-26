export function HandshakeIcon({ size = 28, title }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth={2.6}
      strokeLinecap="round" strokeLinejoin="round" role={title ? "img" : undefined} aria-hidden={title ? undefined : true}
      aria-label={title}>
      {title ? <title>{title}</title> : null}
      {/* left cuff (solid) */}
      <rect x="3" y="24" width="10" height="20" rx="1.5" />
      {/* right cuff (dashed) */}
      <rect x="51" y="24" width="10" height="20" rx="1.5" strokeDasharray="3.2 2.8" />
      {/* left hand */}
      <path d="M13 27 L22 23 Q26 21.5 30 23 L38 27.5 Q40.5 29.5 38.5 31.5 Q36.5 33 34 31.5 L29 28.5" />
      <path d="M13 41 L18 41 L25 46.5 Q27.5 48.2 29.4 46.4 Q31 44.6 29 42.6" />
      {/* right hand with fingers wrapping */}
      <path d="M51 27 L44 25 Q40 24 36.5 25.5 L29 28.5 Q24 31 27 34 L36 41 Q38.4 42.8 40.2 40.8 Q41.7 38.8 39.6 37" />
      <path d="M51 41 L46 41 L41.6 44.5 Q39.4 46.4 37.3 44.6 L33.6 41.8" />
      <path d="M36.6 47.6 Q34.6 49.4 32.5 47.7 L29.6 45.4" />
    </svg>
  );
}
