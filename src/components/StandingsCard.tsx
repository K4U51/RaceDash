import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Trophy } from 'lucide-react';
import type { StandingEntry, ViewName } from '../types/motorsport';

interface StandingsCardProps {
  drivers: StandingEntry[];
  constructors: StandingEntry[];
  mode: 'drivers' | 'constructors';
  onChangeMode: (mode: 'drivers' | 'constructors') => void;
  onNavigate: (view: ViewName) => void;
}

const CLASS_ORDER = ['GTP', 'LMP2', 'GTD Pro', 'GTD', 'Hypercar', 'LMGT3'];

export function sortClassLabels(classes: string[]): string[] {
  return [...classes].sort((a, b) => {
    const ia = CLASS_ORDER.indexOf(a);
    const ib = CLASS_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });
}

export function StandingsCard({
  drivers,
  constructors,
  mode,
  onChangeMode,
  onNavigate,
}: StandingsCardProps) {
  const [selectedClass, setSelectedClass] = useState<string>('All');
  const [pointsKind, setPointsKind] = useState<'overall' | 'mec'>('overall');

  const rawList = mode === 'drivers' ? drivers : constructors;

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of rawList) {
      if (r.carClass) set.add(r.carClass);
    }
    return sortClassLabels([...set]);
  }, [rawList]);

  useEffect(() => {
    if (selectedClass !== 'All' && !classOptions.includes(selectedClass)) {
      setSelectedClass('All');
    }
  }, [classOptions, selectedClass]);

  const hasMec = useMemo(
    () => rawList.some((r) => typeof r.mecPts === 'number'),
    [rawList]
  );

  useEffect(() => {
    if (!hasMec && pointsKind === 'mec') {
      setPointsKind('overall');
    }
  }, [hasMec, pointsKind]);

  const filteredList = useMemo(() => {
    const byClass =
      selectedClass === 'All' || classOptions.length === 0
        ? rawList
        : rawList.filter((r) => r.carClass === selectedClass);

    const sorted =
      hasMec && pointsKind === 'mec'
        ? [...byClass].sort((a, b) => (b.mecPts ?? 0) - (a.mecPts ?? 0) || a.pos - b.pos)
        : byClass;

    return sorted.slice(0, 5);
  }, [rawList, selectedClass, classOptions.length, hasMec, pointsKind]);

  return (
    <section className="xl:col-span-4 bento-card rounded-2xl p-5 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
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

        {(classOptions.length > 1 || hasMec) && (
          <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2.5">
            {classOptions.length > 1 && (
              <div className="flex flex-wrap items-center gap-1">
                {['All', ...classOptions].map((cls) => (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => setSelectedClass(cls)}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold border transition-colors ${
                      selectedClass === cls
                        ? 'bg-[#e10600] border-[#e10600] text-white'
                        : 'bg-black/40 border-white/10 text-gray-400 hover:text-white'
                    }`}
                  >
                    {cls}
                  </button>
                ))}
              </div>
            )}

            {hasMec && (
              <div className="inline-flex rounded bg-black/60 p-0.5 border border-white/10">
                <button
                  type="button"
                  onClick={() => setPointsKind('overall')}
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                    pointsKind === 'overall' ? 'bg-white/15 text-white' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  Pts
                </button>
                <button
                  type="button"
                  onClick={() => setPointsKind('mec')}
                  title="IMSA Michelin Endurance Cup Points"
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                    pointsKind === 'mec' ? 'bg-amber-500/25 text-amber-300' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  MEC
                </button>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-12 text-[10px] font-bold uppercase tracking-wider text-gray-400 pb-2 border-b border-white/10 px-1">
          <div className="col-span-2">POS</div>
          <div className="col-span-5">{mode === 'drivers' ? 'DRIVER' : 'CONSTRUCTOR'}</div>
          <div className="col-span-3">{mode === 'drivers' ? 'TEAM' : 'POWER UNIT'}</div>
          <div className="col-span-2 text-right">
            {hasMec && pointsKind === 'mec' ? 'MEC' : 'PTS'}
          </div>
        </div>

        {filteredList.length === 0 ? (
          <div className="py-10 text-center text-xs text-gray-400">
            No {mode === 'drivers' ? 'driver' : 'constructor'} standings returned by upstream provider.
          </div>
        ) : (
          <div className="divide-y divide-white/5 mt-0.5">
            {filteredList.map((row, idx) => (
              <button
                key={`${mode}-${row.carClass || 'all'}-${row.pos}-${row.name}-${idx}`}
                type="button"
                onClick={() => onNavigate('standings')}
                className="w-full text-left grid grid-cols-12 items-center py-2.5 px-1 text-xs hover:bg-white/[0.04] rounded-lg transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[#e10600]"
              >
                <div className="col-span-2 font-display font-bold text-sm text-gray-300">
                  {pointsKind === 'mec' ? idx + 1 : row.pos}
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
                  {hasMec && pointsKind === 'mec' ? (row.mecPts ?? 0) : row.pts}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
