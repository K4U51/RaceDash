import { ArrowRight, CalendarDays } from 'lucide-react';
import type { UpcomingRace, VenueSelection, ViewName } from '../types/motorsport';

interface UpcomingRacesCardProps {
  upcoming: UpcomingRace[];
  leagueId: string;
  onNavigate: (view: ViewName) => void;
  onOpenVenueResults: (selection: VenueSelection) => void;
}

export function UpcomingRacesCard({
  upcoming,
  leagueId,
  onNavigate,
  onOpenVenueResults,
}: UpcomingRacesCardProps) {
  return (
    <section className="lg:col-span-4 bento-card rounded-2xl p-5 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-3.5">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-gray-300" />
            <h2 className="font-display font-bold text-sm tracking-wider uppercase text-white">
              Upcoming Races
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('calendar')}
            className="text-xs font-medium text-sky-400 hover:text-sky-300 transition-colors inline-flex items-center gap-1"
          >
            <span>View Calendar</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        {upcoming.length === 0 ? (
          <div className="py-10 text-center text-xs text-gray-400">
            No upcoming schedule events published by provider yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {upcoming.slice(0, 3).map((race, idx) => {
              const isLive = race.status === 'LIVE';
              return (
                <button
                  key={`${race.name}-${idx}`}
                  type="button"
                  onClick={() =>
                    onOpenVenueResults({
                      leagueId,
                      title: race.name,
                      circuitName: race.circuitName || race.city,
                      countryCode: race.cc,
                      dateIso: race.dateIso,
                      round: race.round,
                      eventRef: race.eventRef,
                      idEvent: race.idEvent,
                      status: race.status,
                    })
                  }
                  className="w-full text-left flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/5 hover:border-[#e10600]/45 transition-all focus:outline-none focus-visible:ring-1 focus-visible:ring-[#e10600]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={`https://flagcdn.com/w80/${race.cc}.png`}
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      alt={race.name}
                      className="w-10 h-6 rounded object-cover border border-white/15 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">{race.name}</div>
                      <div className="text-[11px] text-gray-400 truncate">
                        {race.circuitName || race.city}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right leading-tight">
                      <div className="text-[10px] font-bold text-gray-400">{race.month}</div>
                      <div className="font-display font-extrabold text-base text-white">
                        {race.day}
                      </div>
                    </div>
                    {isLive ? (
                      <span className="px-2.5 py-1 rounded bg-[#e10600] text-white font-bold text-[10px] tracking-wider uppercase shadow shadow-[#e10600]/40">
                        LIVE
                      </span>
                    ) : race.status === 'COMPLETED' ? (
                      <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 font-semibold text-[10px] tracking-wider uppercase">
                        RESULT
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full bg-white/5 border border-white/15 text-gray-300 font-semibold text-[10px] tracking-wider uppercase">
                        UPCOMING
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
