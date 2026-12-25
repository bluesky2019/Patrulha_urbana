import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Car,
  ChevronDown,
  ChevronUp,
  Footprints,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Volume2,
  VolumeX,
  Radio,
} from 'lucide-react';
import { PatrolEngine } from './game/engine';
import { CityLayout, HudSnapshot } from './game/types';
import { RadarCanvas } from './components/RadarCanvas';

const INITIAL_HUD: HudSnapshot = {
  phase: 'menu',
  score: 0,
  highScore: 0,
  arrests: 0,
  shift: 1,
  shiftArrests: 0,
  shiftTarget: 3,
  timeLeft: 95,
  speedKmh: 0,
  turbo: 100,
  sirenOn: true,
  inVehicle: true,
  muted: false,
  cameraMode: 'chase',
  nearestDistance: null,
  nearestKind: null,
  nearestAngleDeg: null,
  captureProgress: 0,
  captureTargetKind: null,
  playerX: 0,
  playerZ: 0,
  playerYaw: 0,
  blips: [],
  toastText: null,
  toastTone: 'info',
  toastKey: 0,
  combo: 0,
  canToggleVehicle: true,
  carDistance: 0,
};

function formatTime(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<PatrolEngine | null>(null);
  const [cityLayout, setCityLayout] = useState<CityLayout | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new PatrolEngine(container, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    setCityLayout(engine.getCityLayout());

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH' && !e.repeat) {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const remainingInShift = Math.max(0, hud.shiftTarget - hud.shiftArrests);
  const timeUrgent = hud.timeLeft <= 15 && hud.phase === 'playing';

  const setTouch = (key: 'forward' | 'backward' | 'left' | 'right' | 'turbo', active: boolean) => {
    engineRef.current?.setVirtualInput({ [key]: active });
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 text-slate-100">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* MENU OVERLAY */}
      {hud.phase === 'menu' && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center px-6 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-slate-950/25">
          <div className="max-w-lg w-full text-center space-y-6">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-slate-900/90 border border-amber-400/50 text-amber-400 shadow-lg">
              <Shield className="w-7 h-7" />
            </div>

            <div className="space-y-2.5">
              <h1 className="font-display text-5xl sm:text-6xl font-bold tracking-tight text-white [text-wrap:balance]">
                Patrulha Urbana
              </h1>
              <p className="text-base sm:text-lg text-slate-200 max-w-md mx-auto leading-relaxed">
                Persiga bandidos a pé ou de viatura pela cidade, acione a sirene e faça prisões antes que o tempo acabe.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => engineRef.current?.startGame()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-[0.98] text-slate-950 font-display font-bold text-lg transition-all cursor-pointer whitespace-nowrap shadow-lg"
              >
                <Play className="w-5 h-5 fill-slate-950" />
                Iniciar Patrulha
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-300 pt-2">
              <span>WASD / Setas para mover</span>
              <span aria-hidden="true">·</span>
              <span>Shift para turbo</span>
              <span aria-hidden="true">·</span>
              <span>V para sair ou entrar na viatura</span>
              <span aria-hidden="true">·</span>
              <span>F para sirene</span>
            </div>

            {hud.highScore > 0 && (
              <div className="text-xs text-slate-300 font-mono-tabular">
                Recorde atual: <span className="text-amber-300 font-semibold">{hud.highScore}</span> pts
              </div>
            )}
          </div>
        </div>
      )}

      {/* ACTIVE GAME HUD */}
      {(hud.phase === 'playing' || hud.phase === 'shift_clear' || hud.phase === 'paused') && (
        <>
          {/* Top-Left Minimal Score & Shift Strip */}
          <div className="pointer-events-none absolute top-4 left-4 z-10 flex flex-col gap-2">
            <div className="bg-slate-950/85 border border-slate-700/70 rounded-xl px-4 py-2.5 shadow-lg">
              <div className="flex items-baseline gap-4 flex-wrap">
                <div>
                  <div className="text-[11px] text-slate-400">Turno {hud.shift}</div>
                  <div className="font-display text-2xl font-bold leading-none text-white font-mono-tabular">
                    {hud.shiftArrests}/{hud.shiftTarget}
                  </div>
                </div>

                <div className="h-7 w-px bg-slate-700/80" />

                <div>
                  <div className="text-[11px] text-slate-400">Tempo</div>
                  <div
                    className={`font-display text-2xl font-bold leading-none font-mono-tabular ${
                      timeUrgent ? 'text-red-400' : 'text-amber-300'
                    }`}
                  >
                    {formatTime(hud.timeLeft)}
                  </div>
                </div>

                <div className="h-7 w-px bg-slate-700/80" />

                <div>
                  <div className="text-[11px] text-slate-400">Pontos</div>
                  <div className="font-display text-2xl font-bold leading-none text-sky-300 font-mono-tabular">
                    {hud.score}
                  </div>
                </div>
              </div>

              <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-300">
                <span>
                  {remainingInShift === 0
                    ? 'Turno concluído'
                    : `${remainingInShift} ${remainingInShift === 1 ? 'foragido' : 'foragidos'} restante${remainingInShift === 1 ? '' : 's'}`}
                </span>
                {hud.nearestDistance !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      Mais próximo: {hud.nearestDistance} m ({hud.nearestKind === 'car' ? 'carro' : 'a pé'})
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Active intercept / arrest progress meter */}
            {hud.captureProgress > 0.08 && hud.captureTargetKind && (
              <div className="bg-slate-950/90 border border-amber-400/60 rounded-lg px-3 py-2 max-w-[260px]">
                <div className="flex items-center justify-between text-xs text-amber-300 mb-1">
                  <span>{hud.captureTargetKind === 'car' ? 'Interceptando veículo' : 'Alvo próximo'}</span>
                  <span className="font-mono-tabular">{Math.round(hud.captureProgress * 100)}%</span>
                </div>
                <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-[width] duration-75"
                    style={{ width: `${Math.min(100, Math.round(hud.captureProgress * 100))}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Top-Right Tactical Radar */}
          <div className="pointer-events-none absolute top-4 right-4 z-10 hidden sm:flex flex-col items-center gap-1.5">
            <RadarCanvas
              layout={cityLayout}
              playerX={hud.playerX}
              playerZ={hud.playerZ}
              playerYaw={hud.playerYaw}
              blips={hud.blips}
              sirenOn={hud.sirenOn}
            />
            <div className="bg-slate-950/85 border border-slate-700/70 rounded-md px-2.5 py-0.5 text-[11px] text-slate-300 flex items-center gap-2">
              <span className="text-red-400 font-medium">A pé</span>
              <span aria-hidden="true">·</span>
              <span className="text-orange-400 font-medium">Fuga</span>
              <span aria-hidden="true">·</span>
              <span className="text-sky-300 font-medium">Você</span>
            </div>
          </div>

          {/* Center-Top Event Toast */}
          {hud.toastText && (
            <div
              key={hud.toastKey}
              className="pointer-events-none animate-toast absolute top-24 left-1/2 z-20 px-4 py-2 rounded-lg text-sm font-semibold shadow-lg whitespace-nowrap border"
              style={{
                backgroundColor:
                  hud.toastTone === 'arrest'
                    ? 'rgba(20, 83, 45, 0.94)'
                    : hud.toastTone === 'alert'
                      ? 'rgba(127, 29, 29, 0.94)'
                      : 'rgba(15, 23, 42, 0.92)',
                borderColor:
                  hud.toastTone === 'arrest'
                    ? 'rgba(74, 222, 128, 0.65)'
                    : hud.toastTone === 'alert'
                      ? 'rgba(248, 113, 113, 0.65)'
                      : 'rgba(148, 163, 184, 0.45)',
              }}
            >
              {hud.toastText}
            </div>
          )}

          {/* Mobile Touch Controls */}
          <div className="sm:hidden pointer-events-none absolute inset-x-3 bottom-24 z-10 flex items-end justify-between">
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                aria-label="Virar à esquerda"
                onPointerDown={() => setTouch('left', true)}
                onPointerUp={() => setTouch('left', false)}
                onPointerLeave={() => setTouch('left', false)}
                className="w-12 h-12 rounded-xl bg-slate-950/85 border border-slate-700 text-white font-display text-lg active:bg-slate-800"
              >
                ←
              </button>
              <button
                type="button"
                aria-label="Virar à direita"
                onPointerDown={() => setTouch('right', true)}
                onPointerUp={() => setTouch('right', false)}
                onPointerLeave={() => setTouch('right', false)}
                className="w-12 h-12 rounded-xl bg-slate-950/85 border border-slate-700 text-white font-display text-lg active:bg-slate-800"
              >
                →
              </button>
            </div>

            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                aria-label="Ré"
                onPointerDown={() => setTouch('backward', true)}
                onPointerUp={() => setTouch('backward', false)}
                onPointerLeave={() => setTouch('backward', false)}
                className="w-12 h-12 rounded-xl bg-slate-950/85 border border-slate-700 text-slate-200 font-display text-sm active:bg-slate-800"
              >
                Ré
              </button>
              <button
                type="button"
                aria-label="Acelerar"
                onPointerDown={() => setTouch('forward', true)}
                onPointerUp={() => setTouch('forward', false)}
                onPointerLeave={() => setTouch('forward', false)}
                className="w-14 h-12 rounded-xl bg-amber-400 text-slate-950 font-display font-bold text-sm active:bg-amber-300"
              >
                Ir
              </button>
            </div>
          </div>

          {/* Collapsible Bottom Center Control Dock */}
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center max-w-[94vw]">
            <button
              type="button"
              onClick={() => setDockCollapsed((v) => !v)}
              className="mb-1 inline-flex items-center gap-1 px-3 py-1 rounded-t-lg bg-slate-950/85 border border-b-0 border-slate-700/70 text-[11px] text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              {dockCollapsed ? 'Mostrar controles (H)' : 'Ocultar controles (H)'}
            </button>

            {!dockCollapsed && (
              <div className="bg-slate-950/88 border border-slate-700/80 rounded-xl px-4 py-2.5 shadow-xl flex items-center gap-3 flex-wrap justify-center">
                {/* Speed & Nitro */}
                <div className="flex items-center gap-3 pr-2 border-r border-slate-700/80">
                  <div className="min-w-[68px]">
                    <div className="text-[10px] text-slate-400">{hud.inVehicle ? 'Velocidade' : 'Modo'}</div>
                    <div className="font-display font-bold text-lg leading-none text-white font-mono-tabular whitespace-nowrap">
                      {hud.inVehicle ? `${hud.speedKmh} km/h` : 'A pé'}
                    </div>
                  </div>
                  <div className="w-20">
                    <div className="flex items-center justify-between text-[10px] text-slate-400 mb-0.5">
                      <span>Turbo</span>
                      <span className="font-mono-tabular">{hud.turbo}%</span>
                    </div>
                    <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-sky-400 transition-[width] duration-75"
                        style={{ width: `${hud.turbo}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleSiren()}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap border ${
                      hud.sirenOn
                        ? 'bg-sky-500/20 border-sky-400/70 text-sky-200'
                        : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Radio className="w-3.5 h-3.5" />
                    Sirene (F)
                  </button>

                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleVehicle()}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap border ${
                      hud.canToggleVehicle
                        ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                        : 'bg-slate-900/50 border-slate-800 text-slate-500'
                    }`}
                  >
                    {hud.inVehicle ? <Footprints className="w-3.5 h-3.5" /> : <Car className="w-3.5 h-3.5" />}
                    {hud.inVehicle ? 'Descer (V)' : `Viatura (${hud.carDistance}m)`}
                  </button>

                  <button
                    type="button"
                    onClick={() => engineRef.current?.cycleCamera()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Câmera (C)
                  </button>

                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleMute()}
                    aria-label={hud.muted ? 'Ativar som' : 'Silenciar som'}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {hud.muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => engineRef.current?.togglePause()}
                    aria-label={hud.phase === 'paused' ? 'Continuar' : 'Pausar'}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {hud.phase === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* PAUSE MODAL */}
      {hud.phase === 'paused' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/65 px-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 max-w-sm w-full text-center space-y-5 shadow-2xl">
            <h2 className="font-display text-3xl font-bold text-white">Patrulha Pausada</h2>
            <p className="text-sm text-slate-300">
              {hud.arrests} {hud.arrests === 1 ? 'prisão realizada' : 'prisões realizadas'} · Turno {hud.shift} ·{' '}
              <span className="font-mono-tabular">{hud.score}</span> pts
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-base transition-colors cursor-pointer"
              >
                Continuar
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.startGame()}
                className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium text-sm transition-colors cursor-pointer"
              >
                Reiniciar patrulha
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER MODAL */}
      {hud.phase === 'gameover' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 px-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl p-7 max-w-md w-full text-center space-y-5 shadow-2xl">
            <div className="space-y-1">
              <h2 className="font-display text-4xl font-bold text-white">Tempo Esgotado</h2>
              <p className="text-sm text-slate-300">Relatório final da patrulha urbana</p>
            </div>

            <div className="grid grid-cols-3 gap-3 py-3 border-y border-slate-800">
              <div>
                <div className="text-xs text-slate-400">Prisões</div>
                <div className="font-display text-2xl font-bold text-white font-mono-tabular">{hud.arrests}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Pontos</div>
                <div className="font-display text-2xl font-bold text-sky-300 font-mono-tabular">{hud.score}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Recorde</div>
                <div className="font-display text-2xl font-bold text-amber-300 font-mono-tabular">{hud.highScore}</div>
              </div>
            </div>

            <div className="text-xs text-slate-400">Turno alcançado: {hud.shift}</div>

            <button
              type="button"
              onClick={() => engineRef.current?.startGame()}
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-lg transition-colors cursor-pointer"
            >
              <RotateCcw className="w-5 h-5" />
              Jogar novamente
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
