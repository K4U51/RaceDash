import { ArrowRight, Trophy } from 'lucide-react';
import type { StandingEntry, ViewName } from '../types/motorsport';

interface StandingsCardProps {
  drivers: StandingEntry[];
  constructors: StandingEntry[];
  mode: 'drivers' | 'constructors';
  onChangeMode: (mode: 'drivers' | 'constructors') => void;
  onNavigate: (view: ViewName) => void;
}

export function StandingsCard({
  drivers,
  constructors,
  mode,
  onChangeMode,
  onNavigate,
}: StandingsCardProps) {
  const list = (mode === 'drivers' ? drivers : constructors).slice(0, 5);

  return (
    <section className="xl:col-span-4 bento-card rounded-2xl p-5 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
            <h2 className="font-display font-bold text-[13px] tracking-wider uppercase text-white truncate">
              Standings
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex rounded-lg bg-black/60 p-0.5 border border-white/10">
              <button
                type="button"
                onClick={() => onChangeMode('drivers')}
                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-all ${
                  mode === 'drivers'
                    ? 'bg-[#e10600] text-white'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                Drivers
              </button>
              <button
                type="button"
                onClick={() => onChangeMode('constructors')}
                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-all ${
                  mode === 'constructors'
                    ? 'bg-[#e10600] text-white'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                Constructors
              </button>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('standings')}
              aria-label="View full championship standings"
              className="text-xs font-medium text-sky-400 hover:text-sky-300 transition-colors inline-flex items-center gap-1"
            >
              <span>Full</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-12 text-[10px] font-bold uppercase tracking-wider text-gray-400 pb-2 border-b border-white/10 px-1">
          <div className="col-span-2">POS</div>
          <div className="col-span-5">{mode === 'drivers' ? 'DRIVER' : 'CONSTRUCTOR'}</div>
          <div className="col-span-3">{mode === 'drivers' ? 'TEAM' : 'POWER UNIT'}</div>
          <div className="col-span-2 text-right">PTS</div>
        </div>

        {list.length === 0 ? (
          <div className="py-10 text-center text-xs text-gray-400">
            No {mode === 'drivers' ? 'driver' : 'constructor'} standings returned by upstream provider.
          </div>
        ) : (
          <div className="divide-y divide-white/5 mt-0.5">
            {list.map((row) => (
              <button
                key={`${mode}-${row.pos}-${row.name}`}
                type="button"
                onClick={() => onNavigate('standings')}
                className="w-full text-left grid grid-cols-12 items-center py-2.5 px-1 text-xs hover:bg-white/[0.04] rounded-lg transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[#e10600]"
              >
                <div className="col-span-2 font-display font-bold text-sm text-gray-300">
                  {row.pos}
                </div>
                <div className="col-span-5 flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-1.5 h-4 rounded-xs shrink-0"
                    style={{ backgroundColor: row.color }}
                  />
                  <span className="font-semibold text-white truncate">{row.name}</span>
                </div>
                <div className="col-span-3 flex items-center gap-1.5 min-w-0">
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-white/10 text-gray-200 shrink-0">
                    {row.badge}
                  </span>
                  <span className="text-gray-400 truncate text-[11px]">{row.team}</span>
                </div>
                <div className="col-span-2 text-right font-display font-bold text-sm text-white">
                  {row.pts}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
