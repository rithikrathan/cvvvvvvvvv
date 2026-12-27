export function EmptyGridArtwork() {
  return (
    <svg
      className="empty-artwork"
      width="160"
      height="120"
      viewBox="0 0 160 120"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="18"
        y="24"
        width="68"
        height="84"
        rx="8"
        fill="#1A171C"
        stroke="rgba(255,255,255,0.12)"
        strokeWidth="1.2"
        transform="rotate(-6 18 24)"
      />
      <rect
        x="68"
        y="16"
        width="74"
        height="90"
        rx="8"
        fill="#121114"
        stroke="rgba(230,0,38,0.45)"
        strokeWidth="1.4"
        transform="rotate(5 68 16)"
      />
      <line x1="80" y1="36" x2="118" y2="39" stroke="#F4A2B9" strokeWidth="2" strokeLinecap="round" />
      <line x1="79" y1="50" x2="125" y2="54" stroke="rgba(236,236,237,0.35)" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="78" y1="62" x2="115" y2="65" stroke="rgba(236,236,237,0.22)" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="77" y1="74" x2="122" y2="78" stroke="rgba(236,236,237,0.22)" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="116" cy="94" r="10" fill="#E60026" />
      <path d="M116 89.5v9M111.5 94h9" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function EmptyAiArtwork() {
  return (
    <svg
      className="empty-artwork"
      width="88"
      height="72"
      viewBox="0 0 88 72"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="10"
        y="12"
        width="44"
        height="26"
        rx="8"
        fill="#1A171C"
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="1.2"
      />
      <line x1="18" y1="22" x2="42" y2="22" stroke="rgba(236,236,237,0.45)" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="18" y1="29" x2="34" y2="29" stroke="rgba(236,236,237,0.24)" strokeWidth="1.6" strokeLinecap="round" />
      <rect
        x="34"
        y="34"
        width="44"
        height="26"
        rx="8"
        fill="#340A13"
        stroke="rgba(230,0,38,0.48)"
        strokeWidth="1.2"
      />
      <line x1="42" y1="44" x2="66" y2="44" stroke="#F4A2B9" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="42" y1="51" x2="58" y2="51" stroke="rgba(244,162,185,0.45)" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="69" cy="18" r="5" fill="#E60026" />
      <circle cx="69" cy="18" r="9" stroke="rgba(230,0,38,0.3)" strokeWidth="1.2" />
    </svg>
  );
}
