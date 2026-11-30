import { ArrowRight, Award } from 'lucide-react';
import type { RaceResultEntry, VenueSelection } from '../types/motorsport';

interface LatestResultsCardProps {
  subtitle: string;
  results: RaceResultEntry[];
  latestVenue?: VenueSelection | null;
  leagueId: string;
  fallbackTitle: string;
  fallbackCircuit: string;
  onOpenVenueResults: (selection: VenueSelection) => void;
}

export function LatestResultsCard({
  subtitle,
  results,
  latestVenue,
  leagueId,
  fallbackTitle,
  fallbackCircuit,
  onOpenVenueResults,
}: LatestResultsCardProps) {
  const openLatestVenue = () => {
    if (latestVenue) {
      onOpenVenueResults(latestVenue);
      return;
    }
    onOpenVenueResults({
      leagueId,
      title: fallbackTitle,
      circuitName: fallbackCircuit,
    });
  };

  return (
    <section className="lg:col-span-4 bento-card rounded-2xl p-5 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-gray-300" />
            <h2 className="font-display font-bold text-sm tracking-wider uppercase text-white">
              Latest Results
            </h2>
          </div>
          <button
            type="button"
            onClick={openLatestVenue}
            className="text-xs font-medium text-sky-400 hover:text-sky-300 transition-colors inline-flex items-center gap-1"
          >
            <span>View All</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        <button
          type="button"
          onClick={openLatestVenue}
          className="text-[11px] text-gray-400 hover:text-sky-300 mb-2 truncate block w-full text-left transition-colors"
        >
          {subtitle}
        </button>

        {results.length === 0 ? (
          <div className="py-10 text-center text-xs text-gray-400">
            No driver classification returned by upstream provider.
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {results.slice(0, 5).map((res) => (
              <button
                key={`${res.pos}-${res.name}`}
                type="button"
                onClick={openLatestVenue}
                className="w-full text-left grid grid-cols-12 items-center py-2 px-1 text-xs hover:bg-white/[0.04] rounded-lg transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[#e10600]"
              >
                <div className="col-span-1 font-display font-bold text-sm text-gray-300">
                  {res.pos}
                </div>
                <div className="col-span-6 flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-1.5 h-4 rounded-xs shrink-0"
                    style={{ backgroundColor: res.color }}
                  />
                  <span className="font-semibold text-white truncate">{res.name}</span>
                </div>
                <div className="col-span-2 flex justify-center">
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold tracking-tighter bg-white/10 text-gray-200 border border-white/10">
                    {res.badge}
                  </span>
                </div>
                <div className="col-span-3 text-right font-mono font-bold text-gray-200">
                  {res.time}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
