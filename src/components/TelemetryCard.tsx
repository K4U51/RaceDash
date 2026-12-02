import { useEffect, useRef, useState } from 'react';
import { Activity, ArrowRight, CloudRain, Sun } from 'lucide-react';
import type {
  F1RaceControlItem,
  F1WeatherSummary,
  TelemetrySample,
  ViewName,
} from '../types/motorsport';
import { computeGaugeOffset } from '../utils/formatters';

interface TelemetryCardProps {
  samples: TelemetrySample[];
  sourceLabel: string;
  emptyMessage?: string;
  weather?: F1WeatherSummary | null;
  latestRaceControl?: F1RaceControlItem | null;
  onNavigate?: (view: ViewName) => void;
}

export function TelemetryCard({
  samples,
  sourceLabel,
  emptyMessage,
  weather,
  latestRaceControl,
  onNavigate,
}: TelemetryCardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const queueRef = useRef<TelemetrySample[]>([]);
  const historyRef = useRef<{ speed: number[]; throttle: number[] }>({
    speed: [],
    throttle: [],
  });

  const [readout, setReadout] = useState<{
    speed: number | null;
    throttle: number | null;
    brake: number | null;
  }>({ speed: null, throttle: null, brake: null });

  const hasSamples = samples.length > 0;

  useEffect(() => {
    if (samples.length === 0) {
      queueRef.current = [];
      historyRef.current = { speed: [], throttle: [] };
      setReadout({ speed: null, throttle: null, brake: null });
      return;
    }

    const seedWindow = samples.slice(0, Math.min(20, samples.length));
    historyRef.current = {
      speed: seedWindow.map((s) => Math.round(s.speed)),
      throttle: seedWindow.map((s) => Math.round(s.throttle)),
    };
    const rest = samples.slice(seedWindow.length);
    queueRef.current = [...rest, ...seedWindow];

    const latest = seedWindow[seedWindow.length - 1];
    setReadout({
      speed: Math.round(latest.speed),
      throttle: Math.round(latest.throttle),
      brake: Math.round(latest.brake),
    });
  }, [samples]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const drawChart = () => {
      if (!canvas || !ctx || !canvas.parentElement) return;
      const w = canvas.parentElement.clientWidth;
      const h = canvas.parentElement.clientHeight;
      if (w <= 0 || h <= 0) return;

      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const len = historyRef.current.speed.length;
      if (len >= 2) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.lineWidth = 1;
        [0.25, 0.5, 0.75].forEach((ratio) => {
          ctx.beginPath();
          ctx.moveTo(22, h * ratio);
          ctx.lineTo(w - 4, h * ratio);
          ctx.stroke();
        });

        ctx.fillStyle = 'rgba(156, 163, 175, 0.75)';
        ctx.font = '9px Inter, sans-serif';
        ctx.fillText('300', 2, 11);
        ctx.fillText('200', 2, h * 0.42);
        ctx.fillText('100', 2, h * 0.72);
        ctx.fillText('0', 8, h - 3);

        const plotW = w - 28;
        const startX = 24;
        const stepX = plotW / (len - 1);

        ctx.beginPath();
        ctx.strokeStyle = '#e10600';
        ctx.lineWidth = 2;
        historyRef.current.speed.forEach((spd, idx) => {
          const x = startX + idx * stepX;
          const y = h - 6 - (spd / 350) * (h - 14);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();

        ctx.beginPath();
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 1.8;
        historyRef.current.throttle.forEach((thr, idx) => {
          const x = startX + idx * stepX;
          const y = h - 6 - (thr / 100) * (h - 14);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }
      ctx.restore();
    };

    drawChart();
    window.addEventListener('resize', drawChart);

    if (samples.length === 0) {
      return () => {
        window.removeEventListener('resize', drawChart);
      };
    }

    const interval = setInterval(() => {
      if (queueRef.current.length === 0) return;
      const pt = queueRef.current.shift()!;
      queueRef.current.push(pt);
      const nextSpeed = Math.round(pt.speed);
      const nextThrottle = Math.round(pt.throttle);
      const nextBrake = Math.round(pt.brake);

      historyRef.current.speed.push(nextSpeed);
      if (historyRef.current.speed.length > 20) historyRef.current.speed.shift();
      historyRef.current.throttle.push(nextThrottle);
      if (historyRef.current.throttle.length > 20) historyRef.current.throttle.shift();

      setReadout({ speed: nextSpeed, throttle: nextThrottle, brake: nextBrake });
      drawChart();
    }, 750);

    return () => {
      clearInterval(interval);
      window.removeEventListener('resize', drawChart);
    };
  }, [samples]);

  const speedOffset = computeGaugeOffset(readout.speed ?? 0, 350);
  const throttleOffset = computeGaugeOffset(readout.throttle ?? 0, 100);
  const brakeOffset = computeGaugeOffset(readout.brake ?? 0, 100);

  return (
    <section className="lg:col-span-4 bento-card rounded-2xl p-5 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <Activity className="w-4 h-4 text-gray-300 shrink-0" />
            <h2 className="font-display font-bold text-sm tracking-wider uppercase text-white truncate">
              Live Telemetry
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                hasSamples
                  ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                  : 'text-gray-400 bg-white/5 border-white/10'
              }`}
            >
              {sourceLabel}
            </span>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('telemetry')}
                aria-label="Open Telemetry stream view"
                className="text-xs font-medium text-sky-400 hover:text-sky-300 transition-colors inline-flex items-center gap-1"
              >
                <span>Stream</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 my-1">
          <div className="flex flex-col items-center">
            <div className="relative w-24 h-24 flex items-center justify-center">
              <svg className="w-full h-full -rotate-[225deg]" viewBox="0 0 100 100" aria-hidden="true">
                <circle
                  cx="50"
                  cy="50"
                  r="40"
                  fill="none"
                  stroke="rgba(255,255,255,0.1)"
                  strokeWidth="8"
                  strokeDasharray="188.5 251.3"
                  strokeLinecap="round"
                />
                <circle
                  className="gauge-arc"
                  cx="50"
                  cy="50"
                  r="40"
                  fill="none"
                  stroke="#e10600"
                  strokeWidth="8"
                  strokeDasharray="188.5 251.3"
                  strokeDashoffset={speedOffset}
                  strokeLinecap="round"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
                <span className="font-display font-extrabold text-2xl text-white leading-none">
                  {readout.speed ?? '—'}
                </span>
                <span className="text-[9px] font-bold tracking-wider text-gray-400 mt-0.5">
                  KM/H
                </span>
                <span className="text-[9px] font-bold tracking-widest text-gray-300 mt-1">
                  SPEED
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center">
            <div className="relative w-24 h-24 flex items-center justify-center">
              <svg className="w-full h-full -rotate-[225deg]" viewBox="0 0 100 100" aria-hidden="true">
                <circle
                  cx="50"
                  cy="50"
                  r="40"
                  fill="none"
                  stroke="rgba(255,255,255,0.1)"
                  strokeWidth="8"
                  strokeDasharray="188.5 251.3"
                  strokeLinecap="round"
                />
                <circle
                  className="gauge-arc"
                  cx="50"
                  cy="50"
                  r="40"
                  fill="none"
                  stroke="#22c55e"
                  strokeWidth="8"
                  strokeDasharray="188.5 251.3"
                  strokeDashoffset={throttleOffset}
                  strokeLinecap="round"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
                <span className="font-display font-extrabold text-2xl text-white leading-none">
                  {readout.throttle !== null ? `${readout.throttle}%` : '—'}
                </span>
                <span className="text-[9px] font-bold tracking-widest text-gray-300 mt-2">
                  THROTTLE
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center">
            <div className="relative w-24 h-24 flex items-center justify-center">
              <svg className="w-full h-full -rotate-[225deg]" viewBox="0 0 100 100" aria-hidden="true">
                <circle
                  cx="50"
                  cy="50"
                  r="40"
                  fill="none"
                  stroke="rgba(255,255,255,0.1)"
                  strokeWidth="8"
                  strokeDasharray="188.5 251.3"
                  strokeLinecap="round"
                />
                <circle
                  className="gauge-arc"
                  cx="50"
                  cy="50"
                  r="40"
                  fill="none"
                  stroke="#0ea5e9"
                  strokeWidth="8"
                  strokeDasharray="188.5 251.3"
                  strokeDashoffset={brakeOffset}
                  strokeLinecap="round"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
                <span className="font-display font-extrabold text-2xl text-white leading-none">
                  {readout.brake !== null ? `${readout.brake}%` : '—'}
                </span>
                <span className="text-[9px] font-bold tracking-widest text-gray-300 mt-2">
                  BRAKE
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center gap-4 text-[11px] font-medium text-gray-300 mb-1">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#e10600]" /> Speed
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500" /> Throttle
          </span>
        </div>
      </div>

      <div className="space-y-2">
        <div className="w-full h-24 rounded-xl bg-black/40 border border-white/5 p-1.5 relative">
          <canvas
            ref={canvasRef}
            data-testid="telemetry-canvas"
            className="w-full h-full block"
          />
          {!hasSamples && (
            <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-[#090a0d]/85 px-3 text-center text-[11px] text-gray-400">
              {emptyMessage || 'Car telemetry stream available for Formula 1 via OpenF1'}
            </div>
          )}
        </div>

        {(weather || latestRaceControl) && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-[10px] text-gray-300">
            {weather && (
              <span className="inline-flex items-center gap-1.5 font-mono">
                {weather.rainfall ? (
                  <CloudRain className="w-3 h-3 text-sky-400 shrink-0" />
                ) : (
                  <Sun className="w-3 h-3 text-amber-400 shrink-0" />
                )}
                <span>
                  Track {weather.trackTempC !== null ? `${weather.trackTempC}°C` : '—'} • Air{' '}
                  {weather.airTempC !== null ? `${weather.airTempC}°C` : '—'} •{' '}
                  {weather.rainfall ? 'Wet' : 'Dry'}
                </span>
              </span>
            )}
            {latestRaceControl && (
              <span className="truncate max-w-[200px] text-gray-400" title={latestRaceControl.message}>
                RC:{' '}
                {latestRaceControl.flag ||
                  (latestRaceControl.category && latestRaceControl.category !== 'Other'
                    ? latestRaceControl.category
                    : latestRaceControl.message)}
              </span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
