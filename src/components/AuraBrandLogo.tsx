'use client';

import React from 'react';

interface AuraBrandLogoProps {
  status?: 'ONLINE' | 'AWAKE' | 'LISTENING' | 'THINKING' | 'SPEAKING';
  compact?: boolean;
}

export default function AuraBrandLogo({ status = 'ONLINE', compact = false }: AuraBrandLogoProps) {
  const isActive = status !== 'ONLINE';
  const ringSpeed = status === 'AWAKE' ? '4s' : isActive ? '7s' : '16s';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className={`relative flex items-center justify-center ${compact ? 'h-8 w-8' : 'h-10 w-10'}`}>
        <svg viewBox="0 0 64 64" className="h-full w-full overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id="auraCrestGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="50%" stopColor="#818cf8" />
              <stop offset="100%" stopColor="#c084fc" />
            </linearGradient>
          </defs>

          {/* 24-tick laser azimuth bezel */}
          <g style={{ transformOrigin: '32px 32px', animation: `spin ${ringSpeed} linear infinite` }}>
            {Array.from({ length: 24 }).map((_, i) => {
              const angle = (i * 15 * Math.PI) / 180;
              const r1 = i % 6 === 0 ? 27 : 28.5;
              const r2 = 30.5;
              return (
                <line
                  key={i}
                  x1={32 + r1 * Math.cos(angle)}
                  y1={32 + r1 * Math.sin(angle)}
                  x2={32 + r2 * Math.cos(angle)}
                  y2={32 + r2 * Math.sin(angle)}
                  stroke="url(#auraCrestGrad)"
                  strokeWidth={i % 6 === 0 ? 1.5 : 0.8}
                  strokeOpacity={i % 6 === 0 ? 0.9 : 0.45}
                />
              );
            })}
          </g>

          {/* Counter-rotating gyro ring */}
          <circle
            cx="32"
            cy="32"
            r="23"
            fill="none"
            stroke="url(#auraCrestGrad)"
            strokeWidth="1.2"
            strokeDasharray="10 6 4 6"
            strokeOpacity="0.8"
            style={{ transformOrigin: '32px 32px', animation: `spin ${ringSpeed} linear infinite reverse` }}
          />

          {/* Hexagonal Neural-Prism Crest */}
          <polygon
            points="32,12 49,22 49,42 32,52 15,42 15,22"
            fill="rgba(15, 23, 42, 0.78)"
            stroke="url(#auraCrestGrad)"
            strokeWidth="1.6"
          />

          {/* Sculpted A-Prism Monogram */}
          <path
            d="M32 19 L41 42 L36.8 42 L34.8 36.5 L29.2 36.5 L27.2 42 L23 42 Z M32 25.5 L30.2 32.5 L33.8 32.5 Z"
            fill="url(#auraCrestGrad)"
          />
        </svg>
      </div>

      <div className="flex flex-col leading-none">
        <div className="flex items-center gap-2">
          <span
            className={`font-bold tracking-[0.26em] bg-gradient-to-r from-cyan-300 via-indigo-300 to-purple-300 bg-clip-text text-transparent ${
              compact ? 'text-sm' : 'text-base'
            }`}
          >
            AURA
          </span>
          <span
            className={`rounded-full border px-1.5 py-0.5 text-[9px] font-semibold tracking-wider ${
              isActive
                ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200 animate-pulse'
                : 'border-indigo-400/30 bg-indigo-500/10 text-indigo-200'
            }`}
          >
            {status}
          </span>
        </div>
        {!compact && <span className="mt-0.5 text-[10px] tracking-wide text-slate-400">v2.0 · Autonomous Core</span>}
      </div>
    </div>
  );
}
