export function BackgroundWatermark() {
  const rows = [0, 1, 2, 3, 4, 5, 6];
  const repeated = Array.from({ length: 6 }, () => 'KENMARK PALMA');

  return (
    <div
      className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none"
      aria-hidden="true"
    >
      <div className="watermark-plane absolute -inset-[45%] flex flex-col justify-center gap-16 sm:gap-20 -rotate-[22deg]">
        {rows.map((row) => (
          <div
            key={row}
            className={`flex items-center gap-14 sm:gap-24 whitespace-nowrap ${
              row % 2 === 0 ? 'watermark-drift-left' : 'watermark-drift-right'
            }`}
          >
            {repeated.map((label, idx) => (
              <span
                key={`${row}-${idx}`}
                className="font-sans font-bold tracking-[0.28em] text-2xl sm:text-4xl lg:text-5xl text-slate-900/[0.045] dark:text-cyan-100/[0.042] uppercase shrink-0"
              >
                {label}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
