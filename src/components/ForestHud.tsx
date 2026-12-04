import React from 'react';
import { Eye, EyeOff, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import {
  AudioChannel,
  AudioVolumes,
  MOOD_PRESETS,
  MoodKey,
} from '../types/forest';

interface ForestHudProps {
  hudVisible: boolean;
  onToggleHud: () => void;
  highDetail: boolean;
  onToggleQuality: () => void;
  isWalking: boolean;
  onToggleWalking: () => void;
  isAutoWalk: boolean;
  onToggleAutoWalk: () => void;
  mood: MoodKey;
  onSelectMood: (mood: MoodKey) => void;
  walkSpeed: number;
  onChangeWalkSpeed: (speed: number) => void;
  fov: number;
  onChangeFov: (fov: number) => void;
  volumes: AudioVolumes;
  onChangeVolume: (channel: AudioChannel, value: number) => void;
  audioInitialized: boolean;
  isMuted: boolean;
  onToggleMute: () => void;
}

function describePace(speed: number): string {
  if (speed < 0.75) return 'Slow Stroll';
  if (speed > 1.35) return 'Brisk';
  return 'Normal';
}

export const ForestHud: React.FC<ForestHudProps> = ({
  hudVisible,
  onToggleHud,
  highDetail,
  onToggleQuality,
  isWalking,
  onToggleWalking,
  isAutoWalk,
  onToggleAutoWalk,
  mood,
  onSelectMood,
  walkSpeed,
  onChangeWalkSpeed,
  fov,
  onChangeFov,
  volumes,
  onChangeVolume,
  audioInitialized,
  isMuted,
  onToggleMute,
}) => {
  const currentPreset = MOOD_PRESETS[mood];
  const moodOrder: MoodKey[] = ['dawn', 'overcast', 'twilight'];

  return (
    <>
      <header
        className={`hud-transition fixed top-0 left-0 right-0 z-20 p-4 sm:p-6 flex items-center justify-between gap-4 pointer-events-none ${
          hudVisible
            ? 'opacity-100 translate-y-0'
            : 'opacity-0 -translate-y-2 pointer-events-none'
        }`}
      >
        <div className="hud-panel rounded-xl px-4 py-2.5 pointer-events-auto">
          <div className="flex flex-col">
            <span className="text-sm font-medium tracking-wide text-sky-100 whitespace-nowrap">
              Hoh River Trail
            </span>
            <span className="font-mono-tabular text-[11px] text-slate-400 whitespace-nowrap">
              {currentPreset.label}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={onToggleQuality}
            className="hud-panel hover:bg-slate-800/80 rounded-xl px-3.5 py-2 font-mono-tabular text-xs text-slate-200 transition cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          >
            Detail:{' '}
            <span className="text-sky-300">
              {highDetail ? 'High' : 'Perf'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleHud}
            title="Hide HUD (H)"
            aria-label="Hide HUD"
            className="hud-panel hover:bg-slate-800/80 rounded-xl px-3 py-2 text-slate-200 transition cursor-pointer flex items-center gap-1.5 text-xs whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          >
            <EyeOff className="w-4 h-4" />
            <span className="hidden sm:inline">Hide</span>
          </button>
        </div>
      </header>

      {!hudVisible && (
        <button
          type="button"
          onClick={onToggleHud}
          className="fixed bottom-5 right-5 z-30 hud-panel rounded-xl px-3.5 py-2 font-mono-tabular text-xs text-slate-200 hover:text-white transition cursor-pointer flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
        >
          <Eye className="w-3.5 h-3.5 text-sky-300" />
          <span>Show HUD [H]</span>
        </button>
      )}

      <footer
        className={`hud-transition fixed bottom-0 left-0 right-0 z-20 p-4 sm:p-5 flex justify-center pointer-events-none ${
          hudVisible
            ? 'opacity-100 translate-y-0'
            : 'opacity-0 translate-y-6 pointer-events-none'
        }`}
      >
        <div
          className={`hud-panel rounded-2xl p-4 sm:p-5 w-full max-w-[1040px] grid grid-cols-1 lg:grid-cols-12 gap-5 ${
            hudVisible ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          {/* Trail & Optics Controls */}
          <div className="lg:col-span-7 flex flex-col gap-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleWalking}
                  disabled={!isAutoWalk}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-medium transition whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                    isAutoWalk
                      ? 'bg-sky-500/20 hover:bg-sky-500/30 border-sky-400/30 text-sky-100 cursor-pointer'
                      : 'bg-slate-800/40 border-slate-700/40 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  {isWalking ? (
                    <Pause className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  <span>{isWalking ? 'Pause Walk' : 'Resume Walk'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleAutoWalk}
                  className="px-3.5 py-2 rounded-xl bg-slate-800/70 hover:bg-slate-700/70 border border-slate-600/35 text-slate-200 text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                >
                  Mode:{' '}
                  <span
                    className={
                      isAutoWalk ? 'text-emerald-300' : 'text-amber-300'
                    }
                  >
                    {isAutoWalk ? 'Auto-Walk' : 'Manual WASD'}
                  </span>
                </button>
              </div>

              <div
                className="flex items-center bg-slate-950/60 p-1 rounded-xl border border-slate-700/35 text-[11px]"
                role="group"
                aria-label="Atmosphere lighting preset"
              >
                {moodOrder.map((key) => {
                  const active = mood === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onSelectMood(key)}
                      className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                        active
                          ? 'bg-sky-500/25 text-sky-100 font-medium'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {MOOD_PRESETS[key].buttonLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-700/35">
              <label className="space-y-1.5 block">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-300">Walking Pace</span>
                  <span className="font-mono-tabular text-sky-300">
                    {describePace(walkSpeed)} ({walkSpeed.toFixed(2)}x)
                  </span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={1.8}
                  step={0.05}
                  value={walkSpeed}
                  onChange={(e) =>
                    onChangeWalkSpeed(parseFloat(e.target.value))
                  }
                  className="forest-slider w-full"
                />
              </label>

              <label className="space-y-1.5 block">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-300">
                    Lens Focal Length (FOV)
                  </span>
                  <span className="font-mono-tabular text-sky-300">
                    {Math.round(1900 / fov)}mm ({fov}°)
                  </span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={75}
                  step={1}
                  value={fov}
                  onChange={(e) => onChangeFov(parseInt(e.target.value, 10))}
                  className="forest-slider w-full"
                />
              </label>
            </div>

            {!isAutoWalk && (
              <div className="font-mono-tabular text-[11px] text-emerald-300/90 pt-0.5">
                Manual Explore: [W A S D] or Arrow Keys to walk · Drag mouse to
                look around
              </div>
            )}
          </div>

          {/* Audio Soundscape Mixer */}
          <div className="lg:col-span-5 lg:border-l lg:border-slate-700/35 lg:pl-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-medium text-slate-100 truncate">
                  Lo-Fi &amp; Forest Soundscape
                </span>
                <span className="font-mono-tabular text-[11px] text-slate-400 whitespace-nowrap">
                  {isMuted
                    ? '· Muted'
                    : audioInitialized
                      ? '· Active'
                      : '· Standby'}
                </span>
              </div>

              <button
                type="button"
                onClick={onToggleMute}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-mono-tabular transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                  isMuted
                    ? 'bg-rose-950/50 border-rose-500/35 text-rose-200 hover:bg-rose-900/50'
                    : 'bg-slate-800/70 border-slate-600/35 text-slate-200 hover:bg-slate-700/70'
                }`}
              >
                {isMuted ? (
                  <VolumeX className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                <span>{isMuted ? 'Unmute' : 'Mute All'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 pt-2 border-t border-slate-700/35">
              {(
                [
                  ['master', 'Master', 'text-slate-200'],
                  ['lofi', 'Lo-Fi Piano', 'text-sky-300'],
                  ['nature', 'Rain & Wind', 'text-emerald-300'],
                  ['steps', 'Footsteps', 'text-amber-200/90'],
                ] as const
              ).map(([channel, label, valClass]) => (
                <label key={channel} className="space-y-1 block">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-300">{label}</span>
                    <span className={`font-mono-tabular ${valClass}`}>
                      {Math.round(volumes[channel] * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={volumes[channel]}
                    onChange={(e) =>
                      onChangeVolume(channel, parseFloat(e.target.value))
                    }
                    className="forest-slider w-full"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      </footer>
    </>
  );
};
