import { strings } from '../../i18n';

const PADS = [293, 423, 553, 683];
const CELLS: ReadonlyArray<readonly [number, number, string]> = [
  [326, 326, '#3cbcfc'],
  [458, 326, '#1f4478'],
  [590, 326, '#1f4478'],
  [326, 458, '#1f4478'],
  [458, 458, '#58d854'],
  [590, 458, '#1f4478'],
  [326, 590, '#1f4478'],
  [458, 590, '#1f4478'],
  [590, 590, '#fc7ca4'],
];

/** The IC-package mark: gold pads, solder-mask body, one cell per channel color. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="150 150 724 724" aria-hidden="true" className="shrink-0">
      <g fill="#e8b84a">
        {PADS.map((p) => (
          <g key={p}>
            <rect x={p} y={168} width={48} height={76} rx={8} />
            <rect x={p} y={780} width={48} height={76} rx={8} />
            <rect x={168} y={p} width={76} height={48} rx={8} />
            <rect x={780} y={p} width={76} height={48} rx={8} />
          </g>
        ))}
      </g>
      <rect x={232} y={232} width={560} height={560} rx={56} fill="#0f2a4d" />
      <circle cx={278} cy={278} r={18} fill="#0a1a30" />
      {CELLS.map(([x, y, fill]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={108} height={108} rx={14} fill={fill} />
      ))}
    </svg>
  );
}

export function Logo() {
  return (
    <h1 className="flex items-center gap-1.5">
      <span className="sr-only">{strings.app.title}</span>
      <Mark size={22} />
      <span aria-hidden="true" className="font-wordmark text-[18px] leading-none font-extrabold tracking-[0.04em] uppercase">
        <span className="text-ink">Chip</span>
        <span className="text-[#e8b84a]">Grid</span>
      </span>
    </h1>
  );
}
