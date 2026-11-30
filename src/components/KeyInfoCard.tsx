import { ArrowRight } from 'lucide-react';
import type {
  FeaturedEvent,
  SeriesConfig,
  VenueSelection,
  ViewName,
} from '../types/motorsport';

interface KeyInfoCardProps {
  heroEvent: FeaturedEvent;
  config: SeriesConfig;
  leagueId: string;
  onNavigate: (view: ViewName) => void;
  onOpenVenueResults: (selection: VenueSelection) => void;
}

export function KeyInfoCard({
  heroEvent,
  config,
  leagueId,
  onNavigate,
  onOpenVenueResults,
}: KeyInfoCardProps) {
  const openFeaturedVenue = () => {
    onOpenVenueResults({
      leagueId,
      title: heroEvent.title,
      circuitName: heroEvent.circuit,
      countryCode: heroEvent.countryCode,
      dateIso: heroEvent.targetDateIso?.slice(0, 10),
      round: heroEvent.round,
      eventRef: heroEvent.eventRef,
      idEvent: heroEvent.idEvent,
    });
  };

  return (
    <section className="xl:col-span-4 bento-card rounded-2xl p-5 flex items-center justify-between gap-3">
      <div className="flex-1 space-y-2 min-w-0">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-4 h-4 rounded-full bg-white text-[#08090c] font-bold text-[10px] flex items-center justify-center shrink-0">
              i
            </span>
            <h2 className="font-display font-bold text-[13px] tracking-wider uppercase text-white whitespace-nowrap">
              Key Information
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('timing')}
            className="text-xs font-medium text-sky-400 hover:text-sky-300 transition-colors inline-flex items-center gap-1 shrink-0"
          >
            <span>Splits</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-y-2 text-xs">
          <span className="text-gray-400">Session</span>
          <button
            type="button"
            onClick={() => onNavigate('timing')}
            className="font-bold text-white hover:text-sky-300 truncate text-left transition-colors"
          >
            {heroEvent.session}
          </button>

          <span className="text-gray-400">Race Laps</span>
          <span className="font-bold text-white">
            {heroEvent.laps !== null ? heroEvent.laps : '—'}
          </span>

          <span className="text-gray-400">Round</span>
          <button
            type="button"
            onClick={openFeaturedVenue}
            className="font-bold text-white hover:text-sky-300 truncate text-left transition-colors"
          >
            {heroEvent.roundLabel}
          </button>

          <span className="text-gray-400">Fastest Lap</span>
          <button
            type="button"
            onClick={() => onNavigate('timing')}
            className="min-w-0 text-left group"
          >
            <div className="font-bold text-white group-hover:text-sky-300 truncate transition-colors">
              {heroEvent.record}
            </div>
            {heroEvent.recordHolder && (
              <div className="text-[10px] text-gray-500 truncate">{heroEvent.recordHolder}</div>
            )}
          </button>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onNavigate('events')}
        title={`Browse ${config.displayTitle} Season Events`}
        className="shrink-0 flex flex-col items-center justify-center pl-3 border-l border-white/10 text-center w-[114px] hover:opacity-90 transition-opacity focus:outline-none focus-visible:ring-1 focus-visible:ring-[#e10600] rounded-lg"
      >
        <div
          className={`font-display font-black italic tracking-tighter leading-none select-none ${
            config.key.length > 4 ? 'text-2xl sm:text-3xl' : 'text-5xl'
          }`}
          style={{ color: config.logoColor }}
        >
          {config.key.toUpperCase()}
        </div>
        <div className="font-bold text-xs text-white mt-2">{config.displayTitle}</div>
        <div className="text-[10px] text-gray-400 leading-tight mt-0.5">{config.tagline}</div>
      </button>
    </section>
  );
}
