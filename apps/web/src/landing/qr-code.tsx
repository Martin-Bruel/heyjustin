import { create } from 'qrcode';

/**
 * The QR code of `url`, drawn when the page is built: nothing runs in the
 * browser. One square per dark module, with the white margin (quiet zone)
 * of 4 modules that readers need around it.
 */
export function QrCode({
  url,
  label,
  className,
}: {
  url: string;
  label: string;
  className?: string;
}) {
  const { size, data } = create(url).modules;
  const darkSquares = [...data].map((isDark, index) =>
    isDark ? `M${index % size} ${Math.floor(index / size)}h1v1h-1z` : '',
  );
  const side = size + 8;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`-4 -4 ${side} ${side}`}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect x={-4} y={-4} width={side} height={side} fill="white" />
      <path d={darkSquares.join('')} fill="currentColor" />
    </svg>
  );
}
