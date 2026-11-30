import { useEffect, useState } from 'react';
import { ArrowUpRight, Flag, Timer } from 'lucide-react';
import type { SeriesBundle, VenueSelection, ViewName } from '../types/motorsport';
import { formatCountdown } from '../utils/formatters';

interface HeroCardProps {
  bundle: SeriesBundle;
  onOpenVenueResults: (selection: VenueSelection) => void;
  onNavigate: (view: ViewName) => void;
}

function getHeroTimingStatus(targetDateIso: string | undefined, nowMs: number) {
  if (!targetDateIso) {
    return {
      badge: 'SYNCED',
      badgeHot: false,
      label: 'SCHEDULE',
      value: 'Live API',
    };
  }

  const targetMs = Date.parse(targetDateIso);
  if (Number.isNaN(targetMs)) {
    return {
      badge: 'SCHEDULED',
      badgeHot: false,
      label: 'EVENT DATE',
      value: targetDateIso.slice(0, 10),
    };
  }

  const diffSec = Math.floor((targetMs - nowMs) / 1000);
  if (diffSec > 0) {
    const days = Math.floor(diffSec / 86400);
    const remSec = diffSec % 86400;
    const formatted = days > 0 ? `${days}d ${formatCountdown(remSec)}` : formatCountdown(remSec);
    return {
      badge: 'NEXT ROUND',
      badgeHot: true,
      label: 'STARTS IN',
      value: formatted,
    };
  }

  const elapsedSec = Math.abs(diffSec);
  if (elapsedSec <= 10800) {
    return {
      badge: 'LIVE',
      badgeHot: true,
      label: 'ELAPSED',
      value: formatCountdown(elapsedSec),
    };
  }

  const d = new Date(targetMs);
  return {
    badge: 'COMPLETED',
    badgeHot: false,
    label: 'EVENT DATE',
    value: d.toISOString().slice(0, 10),
  };
}

export function HeroCard({ bundle, onOpenVenueResults, onNavigate }: HeroCardProps) {
  const { config, heroEvent, heroSource } = bundle;
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const timing = getHeroTimingStatus(heroEvent.targetDateIso, nowMs);

  const openFeaturedVenue = () => {
    onOpenVenueResults({
      leagueId: bundle.leagueId,
      title: heroEvent.title,
      circuitName: heroEvent.circuit,
      countryCode: heroEvent.countryCode,
      dateIso: heroEvent.targetDateIso?.slice(0, 10),
      round: heroEvent.round,
      eventRef: heroEvent.eventRef,
      idEvent: heroEvent.idEvent,
      status: timing.badge,
    });
  };

  return (
    <section className="xl:col-span-8 bento-card rounded-2xl relative overflow-hidden min-h-[268px] flex flex-col justify-between p-6">
      <div className="absolute inset-0 z-0">
        <img
          src={config.heroBg}
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
          alt={`${config.displayTitle} Night Circuit`}
          className="w-full h-full object-cover object-right opacity-75 scale-105 transition-transform duration-700"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#090a0d] via-[#090a0d]/85 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#090a0d] via-transparent to-[#090a0d]/40" />
        <div className="absolute bottom-0 left-1/3 right-0 h-1.5 bg-gradient-to-r from-transparent via-[#e10600] to-white opacity-95" />
      </div>

      <div className="relative z-10 flex flex-wrap items-center gap-3">
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded font-bold text-xs tracking-wider uppercase ${
            timing.badgeHot
              ? 'bg-[#e10600] text-white shadow-lg shadow-[#e10600]/40'
              : 'bg-white/10 border border-white/15 text-gray-200'
          }`}
        >
          {timing.badge}
        </span>
        <div className="flex items-center gap-2 text-xs font-bold tracking-widest uppercase text-gray-200">
          <span className="w-3.5 h-3.5 bg-[#e10600] inline-block -skew-x-12 rounded-[2px]" />
          <span>{config.name}</span>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('api-inspector')}
          title="Open API Rate-Limit Shield Inspector"
          className="ml-auto text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-black/60 border border-white/10 hover:border-white/30 text-gray-300 hover:text-white transition-colors"
        >
          {heroSource}
        </button>
      </div>

      <div className="relative z-10 my-3 flex items-center gap-4 sm:gap-5">
        <div className="w-20 h-14 sm:w-24 sm:h-16 rounded-lg overflow-hidden border border-white/20 shadow-2xl shrink-0 bg-obsidian-900 flex items-center justify-center">
          <img
            src={`https://flagcdn.com/w160/${heroEvent.countryCode}.png`}
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            alt={`${heroEvent.title} Country Flag`}
            className="w-full h-full object-cover"
          />
        </div>
        <button
          type="button"
          onClick={openFeaturedVenue}
          className="text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e10600] rounded-lg"
        >
          <h1 className="font-sans font-extrabold text-3xl sm:text-4xl lg:text-[40px] text-white leading-[1.08] tracking-tight drop-shadow group-hover:text-sky-200 transition-colors inline-flex items-center gap-2">
            <span>{heroEvent.title}</span>
            <ArrowUpRight className="w-5 h-5 text-gray-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
          </h1>
          <p className="text-sm sm:text-base text-gray-300 font-medium mt-1.5 group-hover:text-white transition-colors">
            {heroEvent.circuit}
          </p>
        </button>
      </div>

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 pt-2">
        <div className="flex flex-wrap items-center gap-6 sm:gap-10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-[#e10600]/20 border border-[#e10600]/60 flex items-center justify-center text-[#e10600]">
              <Timer className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-gray-400">
                {timing.label}
              </div>
              <div className="font-display font-bold text-2xl sm:text-3xl text-white tracking-wider leading-none mt-0.5">
                {timing.value}
              </div>
            </div>
          </div>

          <div className="border-l border-white/15 pl-6">
            <div className="text-[10px] font-bold uppercase tracking-widest text-gray-400">
              {heroEvent.laps !== null ? 'RACE LAPS' : 'ROUND'}
            </div>
            <div className="font-display font-bold text-2xl sm:text-3xl text-white tracking-wider leading-none mt-0.5">
              {heroEvent.laps !== null ? `${heroEvent.laps} Laps` : heroEvent.roundLabel}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openFeaturedVenue}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
          >
            <Flag className="w-3.5 h-3.5 text-[#e10600]" />
            <span>Venue Results</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('timing')}
            className="px-3 py-1.5 rounded-lg bg-[#e10600]/20 hover:bg-[#e10600]/35 border border-[#e10600]/40 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
          >
            <Timer className="w-3.5 h-3.5 text-[#e10600]" />
            <span>Sector Timing</span>
          </button>
        </div>
      </div>
    </section>
  );
}
