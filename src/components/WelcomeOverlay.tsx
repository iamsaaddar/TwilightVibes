import React from 'react';
import { LoadingStatus } from '../types/forest';

interface WelcomeOverlayProps {
  loading: LoadingStatus;
  visible: boolean;
  onStart: () => void;
}

export const WelcomeOverlay: React.FC<WelcomeOverlayProps> = ({
  loading,
  visible,
  onStart,
}) => {
  if (!visible) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#070d12]/88 px-4 transition-opacity duration-500"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
    >
      <div className="hud-panel rounded-2xl p-8 max-w-md w-full text-center space-y-6">
        <div className="font-mono-tabular text-xs tracking-wide text-emerald-300/90">
          <span>47.9390° N, 124.3855° W</span>
          <span className="mx-2 text-slate-500" aria-hidden="true">
            ·
          </span>
          <span>Forks, WA</span>
        </div>

        <div className="space-y-2.5">
          <h1
            id="welcome-title"
            className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-100 text-balance"
          >
            Photoreal Twilight Forest
          </h1>
          <p className="text-sm text-slate-300/85 leading-relaxed">
            PBR pine bark, damp Hoh River forest floor, alpha-cut fir branches
            and sword ferns lit by volumetric god rays, paired with procedural
            lo-fi chords and synced footsteps.
          </p>
        </div>

        <div className="space-y-2">
          <div className="w-full bg-slate-800/70 rounded-full h-1.5 overflow-hidden">
            <div
              className="h-full bg-emerald-400/85 rounded-full transition-[width] duration-300 ease-out"
              style={{ width: `${loading.percent}%` }}
            />
          </div>
          <p className="font-mono-tabular text-[11px] text-slate-400">
            {loading.label}
          </p>
        </div>

        <button
          type="button"
          disabled={!loading.ready}
          onClick={onStart}
          className={`w-full py-3.5 px-6 rounded-xl font-medium text-sm tracking-wide transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 ${
            loading.ready
              ? 'bg-emerald-500/20 hover:bg-emerald-500/30 active:scale-[0.99] border border-emerald-400/35 text-emerald-100 shadow-lg shadow-emerald-950/40 cursor-pointer'
              : 'bg-emerald-500/10 border border-emerald-400/15 text-emerald-200/45 cursor-not-allowed'
          }`}
        >
          {loading.ready
            ? 'Begin Forest Walk & Enable Audio'
            : 'Preparing Forest…'}
        </button>

        <p className="font-mono-tabular text-[11px] text-slate-400/75">
          [H] Hide HUD · Drag mouse to look · WASD in manual mode
        </p>
      </div>
    </div>
  );
};
