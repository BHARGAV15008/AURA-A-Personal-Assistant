'use client';

export default function Waveform({
  active = false,
  bars = 32,
  color = 'indigo',
  className = '',
}: {
  active?: boolean;
  bars?: number;
  color?: 'indigo' | 'emerald' | 'cyan' | 'rose' | 'amber';
  className?: string;
}) {
  const colorClass: Record<string, string> = {
    indigo: 'bg-indigo-400',
    emerald: 'bg-emerald-400',
    cyan: 'bg-cyan-400',
    rose: 'bg-rose-400',
    amber: 'bg-amber-400',
  };
  return (
    <div className={`flex h-10 items-center gap-[3px] ${className}`} aria-hidden>
      {Array.from({ length: bars }).map((_, i) => {
        const seed = (i * 37) % 61;
        const height = 18 + (seed % 58);
        return (
          <span
            key={i}
            className={`w-[3px] rounded-full ${colorClass[color] ?? colorClass.indigo} ${
              active ? 'animate-wave' : 'opacity-30'
            }`}
            style={{
              height: `${active ? height : 12}%`,
              animationDelay: `${(i % 9) * 70}ms`,
              animationDuration: `${700 + (seed % 5) * 120}ms`,
            }}
          />
        );
      })}
    </div>
  );
}
