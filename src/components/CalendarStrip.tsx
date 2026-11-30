import { useRef } from 'react';
import { ArrowRight, Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { CIRCUIT_SVGS } from '../data/seedSeries';
import type { CalendarTrackItem, VenueSelection, ViewName } from '../types/motorsport';

interface CalendarStripProps {
  items: CalendarTrackItem[];
  leagueId: string;
  onNavigate: (view: ViewName) => void;
  onOpenVenueResults: (selection: VenueSelection) => void;
}

export function CalendarStrip({
  items,
  leagueId,
  onNavigate,
  onOpenVenueResults,
}: CalendarStripProps) {
  const stripRef = useRef<HTMLDivElement | null>(null);

  const scrollBy = (delta: number) => {
    stripRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  return (
    <section className="xl:col-span-8 bento-card rounded-2xl p-5">
      <div className="flex items-center justify-between mb-3.5">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-gray-300" />
          <h2 className="font-display font-bold text-sm tracking-wider uppercase text-white">
            Race Calendar 2026
          </h2>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('events')}
            className="text-xs font-medium text-sky-400 hover:text-sky-300 transition-colors inline-flex items-center gap-1"
          >
            <span>Full Schedule</span>
            <ArrowRight className="w-3 h-3" />
          </button>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Scroll calendar left"
              onClick={() => scrollBy(-240)}
              className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/15 flex items-center justify-center text-gray-300 transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Scroll calendar right"
              onClick={() => scrollBy(240)}
              className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/15 flex items-center justify-center text-gray-300 transition-colors"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="py-8 text-center text-xs text-gray-400">
          No upcoming calendar events returned by provider.
        </div>
      ) : (
        <div
          ref={stripRef}
          className="flex items-stretch gap-3 overflow-x-auto pb-1 scroll-smooth"
        >
          {items.map((item, idx) => (
            <button
              key={`${item.dateRange}-${item.country}-${idx}`}
              type="button"
              onClick={() =>
                onOpenVenueResults({
                  leagueId,
                  title: item.raceName || item.country,
                  circuitName: item.circuitName || item.country,
                  countryCode: item.cc,
                  dateIso: item.dateIso,
                  round: item.round,
                  eventRef: item.eventRef,
                  idEvent: item.idEvent,
                  status: item.status,
                })
              }
              title={`Open results for ${item.circuitName || item.country}`}
              className={`min-w-[144px] flex-1 rounded-xl border p-3 flex flex-col justify-between transition-all text-left focus:outline-none focus-visible:ring-1 focus-visible:ring-[#e10600] ${
                item.live
                  ? 'border-[#e10600] bg-gradient-to-b from-[#e10600]/25 to-[#0d0f14] shadow-lg shadow-[#e10600]/15 hover:from-[#e10600]/35'
                  : 'border-white/10 bg-[#0d0f14]/70 hover:border-[#e10600]/50 hover:bg-[#131722]'
              }`}
            >
              <div
                className={`w-full text-center text-[11px] font-bold tracking-wider ${
                  item.live ? 'text-white' : 'text-gray-400'
                }`}
              >
                {item.dateRange}
              </div>
              <div
                className="my-1.5 w-full flex items-center justify-center"
                dangerouslySetInnerHTML={{
                  __html: CIRCUIT_SVGS[item.svg] || CIRCUIT_SVGS.jeddah,
                }}
              />
              <div className="w-full">
                <div className="flex items-center justify-center gap-1.5">
                  <img
                    src={`https://flagcdn.com/w40/${item.cc}.png`}
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                    alt={item.country}
                    className="w-4 h-3 rounded-[2px] object-cover"
                  />
                  <span className="text-xs font-bold text-white truncate">{item.country}</span>
                </div>
                {item.live ? (
                  <div className="mt-1 flex items-center justify-center gap-1 text-[10px] font-extrabold tracking-widest text-[#e10600]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#e10600] animate-ping" /> ACTIVE
                  </div>
                ) : (
                  <div className="mt-1 h-3.5 text-center text-[9px] text-gray-500 font-semibold uppercase tracking-wider">
                    {item.status === 'COMPLETED' ? 'Results' : 'Details'}
                  </div>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
