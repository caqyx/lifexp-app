// The wallet on Today and in the picker of its looks (rw-1): drawn, one shape in seven
// materials. The colours are variables set by the class (wallet.css); the picture is
// decoration, the amount stands next to it in text.
import { useId } from 'preact/hooks';
import type { WalletStyle } from '@/domain/rewards';
import './wallet.css';

export function WalletArt({ look }: { look: WalletStyle }) {
  const id = useId().replace(/[^\w-]/g, '');
  const ref = (name: string) => `url(#${id}-${name})`;
  return (
    <svg class={`wallet-art wallet-art--${look}`} viewBox="0 0 132 104" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-body`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" class="wallet-art__hi" />
          <stop offset="0.55" class="wallet-art__mid" />
          <stop offset="1" class="wallet-art__lo" />
        </linearGradient>
        <linearGradient id={`${id}-flap`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" class="wallet-art__mid" />
          <stop offset="1" class="wallet-art__lo" />
        </linearGradient>
        <linearGradient id={`${id}-shine`} x1="0" y1="0" x2="1" y2="0.35">
          <stop offset="0" stop-color="#fff" stop-opacity="0.32" />
          <stop offset="0.45" stop-color="#fff" stop-opacity="0.04" />
          <stop offset="1" stop-color="#fff" stop-opacity="0" />
        </linearGradient>
        <pattern id={`${id}-grain`} width="6" height="6" patternUnits="userSpaceOnUse">
          <path class="wallet-art__grain" d="M0 6 6 0M-1 1 1-1M5 7 7 5" />
        </pattern>
        <clipPath id={`${id}-clip`}>
          <rect x="8" y="34" width="112" height="62" rx="12" />
        </clipPath>
      </defs>
      <ellipse cx="66" cy="98" rx="52" ry="5" fill="#000" opacity="0.22" />
      {/* The back, with what is inside showing over its edge: two notes and two cards. */}
      <path d="M14 40V30a10 10 0 0 1 10-10h80a10 10 0 0 1 10 10v20H14z" fill={ref('flap')} />
      <g>
        <rect x="24" y="8" width="70" height="40" rx="4" fill="#4f9d6b" />
        <rect x="27" y="11" width="64" height="34" rx="2.5" fill="none" stroke="#bfe6cc" stroke-width="1.2" />
        <circle cx="59" cy="25" r="8" fill="#7cc495" />
        <path d="M31 16h8M79 16h8" stroke="#bfe6cc" stroke-width="2" stroke-linecap="round" />
        <rect x="32" y="15" width="72" height="36" rx="4" fill="#6b8fd6" />
        <rect x="35" y="18" width="66" height="30" rx="2.5" fill="none" stroke="#d3e0fb" stroke-width="1.2" />
        <circle cx="68" cy="30" r="7" fill="#98b4ea" />
        <path d="M39 23h9M88 23h9" stroke="#d3e0fb" stroke-width="2" stroke-linecap="round" />
      </g>
      <rect x="20" y="25" width="52" height="30" rx="5" fill="#f2f4f8" />
      <rect x="20" y="29.5" width="52" height="5" fill="#2b3040" />
      <rect x="26" y="29" width="54" height="30" rx="5" class="wallet-art__card" />
      <rect x="32" y="34" width="9" height="6.5" rx="1.5" fill="#ffd166" />
      {/* The front. */}
      <rect x="8" y="34" width="112" height="62" rx="12" fill={ref('body')} />
      <g clip-path={ref('clip')}>
        <rect x="8" y="34" width="112" height="62" fill={ref('grain')} />
        <path d="M8 34h112v18C86 44 48 44 8 60z" fill={ref('shine')} />
        <path d="M8 34h112" stroke="#fff" stroke-opacity="0.35" stroke-width="2" />
      </g>
      <rect class="wallet-art__stitch" x="13" y="39" width="102" height="52" rx="8" />
      <path class="wallet-art__crease" d="M20 82c18 4 50 4 72 1" />
      {/* The strap with its clasp. */}
      <path d="M126 55H94a11 11 0 0 0 0 22h32a4 4 0 0 0 4-4V59a4 4 0 0 0-4-4z" fill={ref('flap')} />
      <path class="wallet-art__stitch" d="M126 59H95a7 7 0 0 0 0 14h31" />
      <circle cx="98" cy="66" r="6" class="wallet-art__clasp" />
      <circle cx="98" cy="66" r="3.2" class="wallet-art__clasp-in" />
      <circle cx="96" cy="64" r="1.4" fill="#fff" opacity="0.85" />
    </svg>
  );
}
