import { useCallback, useEffect, useRef, useState } from 'react';
import { ForestAudioEngine } from './audio/ForestAudioEngine';
import { ForestHud } from './components/ForestHud';
import { WelcomeOverlay } from './components/WelcomeOverlay';
import { ForestSimulation } from './three/ForestSimulation';
import {
  AudioChannel,
  AudioVolumes,
  DEFAULT_VOLUMES,
  LoadingStatus,
  MoodKey,
} from './types/forest';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<ForestSimulation | null>(null);
  const audioRef = useRef<ForestAudioEngine | null>(null);

  const [loading, setLoading] = useState<LoadingStatus>({
    percent: 0,
    label: 'Loading CC0 assets from Poly Haven…',
    ready: false,
    usedFallback: false,
  });
  const [welcomeVisible, setWelcomeVisible] = useState(true);
  const [contextLost, setContextLost] = useState(false);

  const [hudVisible, setHudVisible] = useState(true);
  const [highDetail, setHighDetail] = useState(true);
  const [isWalking, setIsWalking] = useState(true);
  const [isAutoWalk, setIsAutoWalk] = useState(true);
  const [mood, setMood] = useState<MoodKey>('twilight');
  const [walkSpeed, setWalkSpeed] = useState(1.0);
  const [fov, setFov] = useState(54);

  const [volumes, setVolumes] = useState<AudioVolumes>({ ...DEFAULT_VOLUMES });
  const [audioInitialized, setAudioInitialized] = useState(false);
  const [isMuted, setIsMuted] = useState(false);

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const audio = new ForestAudioEngine();
    audioRef.current = audio;

    const sim = new ForestSimulation(mountEl, audio, {
      onLoadProgress: (status) => setLoading(status),
      onContextLost: (lost) => setContextLost(lost),
    });
    simRef.current = sim;

    return () => {
      sim.dispose();
      audio.dispose();
      simRef.current = null;
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') {
        setHudVisible((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleStart = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.init();
      audio.resume();
      setAudioInitialized(true);
    }
    setWelcomeVisible(false);
  }, []);

  const handleToggleHud = useCallback(() => {
    setHudVisible((prev) => !prev);
  }, []);

  const handleToggleQuality = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    const next = sim.toggleQuality();
    setHighDetail(next);
  }, []);

  const handleToggleWalking = useCallback(() => {
    setIsWalking((prev) => {
      const next = !prev;
      simRef.current?.setWalking(next);
      return next;
    });
  }, []);

  const handleToggleAutoWalk = useCallback(() => {
    setIsAutoWalk((prev) => {
      const next = !prev;
      simRef.current?.setAutoWalk(next);
      return next;
    });
  }, []);

  const handleSelectMood = useCallback((nextMood: MoodKey) => {
    setMood(nextMood);
    simRef.current?.setMood(nextMood);
  }, []);

  const handleChangeWalkSpeed = useCallback((speed: number) => {
    setWalkSpeed(speed);
    simRef.current?.setWalkSpeed(speed);
  }, []);

  const handleChangeFov = useCallback((nextFov: number) => {
    setFov(nextFov);
    simRef.current?.setFov(nextFov);
  }, []);

  const handleChangeVolume = useCallback(
    (channel: AudioChannel, value: number) => {
      setVolumes((prev) => ({ ...prev, [channel]: value }));
      audioRef.current?.setVolume(channel, value);
    },
    []
  );

  const handleToggleMute = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.initialized) {
      audio.init();
      setAudioInitialized(true);
    }
    const muted = audio.toggleMute();
    setIsMuted(muted);
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0b131a]">
      {/* Isolated WebGL canvas mount container */}
      <div
        ref={canvasMountRef}
        className="fixed inset-0 z-0 cursor-grab active:cursor-grabbing"
      />

      {/* Atmospheric vignette */}
      <div
        className="fixed inset-0 pointer-events-none z-10"
        style={{
          background:
            'radial-gradient(circle at center, transparent 58%, rgba(5,10,14,0.78) 100%)',
        }}
      />

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070d12]/90 px-4">
          <div className="hud-panel rounded-2xl p-6 max-w-sm text-center space-y-2">
            <h2 className="font-display text-xl text-slate-100">
              WebGL Context Paused
            </h2>
            <p className="text-xs text-slate-300/80">
              Graphics hardware temporarily reset. Rendering will resume
              automatically once restored.
            </p>
          </div>
        </div>
      )}

      <WelcomeOverlay
        loading={loading}
        visible={welcomeVisible}
        onStart={handleStart}
      />

      <ForestHud
        hudVisible={hudVisible}
        onToggleHud={handleToggleHud}
        highDetail={highDetail}
        onToggleQuality={handleToggleQuality}
        isWalking={isWalking}
        onToggleWalking={handleToggleWalking}
        isAutoWalk={isAutoWalk}
        onToggleAutoWalk={handleToggleAutoWalk}
        mood={mood}
        onSelectMood={handleSelectMood}
        walkSpeed={walkSpeed}
        onChangeWalkSpeed={handleChangeWalkSpeed}
        fov={fov}
        onChangeFov={handleChangeFov}
        volumes={volumes}
        onChangeVolume={handleChangeVolume}
        audioInitialized={audioInitialized}
        isMuted={isMuted}
        onToggleMute={handleToggleMute}
      />
    </div>
  );
}
