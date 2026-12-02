import { useEffect, useState } from 'react';
import { ChevronDown, SatelliteDish } from 'lucide-react';

interface SeriesHeaderProps {
  activeLeagueId: string;
  onSelectLeague: (leagueId: string) => void;
  onSyncAllLeagues: () => void;
}

const EXTRA_LEAGUES = [
  { id: '4409', label: 'WRC Rally Championship' },
  { id: '4372', label: 'BTCC Touring Cars' },
  { id: '4489', label: 'V8 Supercars Championship' },
];

export function SeriesHeader({
  activeLeagueId,
  onSelectLeague,
  onSyncAllLeagues,
}: SeriesHeaderProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [utcTime, setUtcTime] = useState(() => new Date().toISOString().substring(11, 19) + ' UTC');
  const [utcDate, setUtcDate] = useState(() => new Date().toUTCString().substring(0, 16));

  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      setUtcTime(now.toISOString().substring(11, 19) + ' UTC');
      setUtcDate(now.toUTCString().substring(0, 16));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!moreOpen) return;
    const handleDocClick = () => setMoreOpen(false);
    window.addEventListener('click', handleDocClick);
    return () => window.removeEventListener('click', handleDocClick);
  }, [moreOpen]);

  const tabClass = (id: string) =>
    `shrink-0 flex flex-col items-center justify-center px-3.5 xl:px-4 py-1.5 rounded-xl transition-all min-w-[90px] ${
      activeLeagueId === id ? 'series-tab-active' : 'hover:bg-white/5'
    }`;

  return (
    <header className="bg-[#0d0f14]/95 backdrop-blur-md border-b border-white/10 px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-30">
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 max-w-full">
        {/* Formula 1 */}
        <button
          type="button"
          onClick={() => onSelectLeague('4370')}
          className={tabClass('4370')}
        >
          <svg className="h-5 w-14" viewBox="0 0 80 24" fill="none" aria-hidden="true">
            <path d="M12 4H54L49 10H8L12 4Z" fill="#e10600" />
            <path d="M8 12H36L32 18H4L8 12Z" fill="#e10600" />
            <path d="M60 4H70L63 22H53L60 4Z" fill="#e10600" />
          </svg>
          <span
            className={`text-[11px] font-semibold mt-1 ${
              activeLeagueId === '4370' ? 'text-white' : 'text-gray-400'
            }`}
          >
            Formula 1
          </span>
        </button>

        {/* Formula E */}
        <button
          type="button"
          onClick={() => onSelectLeague('4371')}
          className={tabClass('4371')}
        >
          <span className="font-display font-black italic text-xl tracking-tighter text-gray-300 leading-none">
            F<span className="text-sky-400">E</span>
          </span>
          <span
            className={`text-[11px] font-medium mt-1 ${
              activeLeagueId === '4371' ? 'text-white' : 'text-gray-400'
            }`}
          >
            Formula E
          </span>
        </button>

        {/* FIA WEC */}
        <button
          type="button"
          onClick={() => onSelectLeague('4413')}
          className={tabClass('4413')}
        >
          <span className="font-display font-black italic text-lg tracking-wider text-gray-200 leading-none border-b-2 border-emerald-500 pb-0.5">
            WEC
          </span>
          <span
            className={`text-[11px] font-medium mt-1 ${
              activeLeagueId === '4413' ? 'text-white' : 'text-gray-400'
            }`}
          >
            FIA WEC
          </span>
        </button>

        {/* MotoGP */}
        <button
          type="button"
          onClick={() => onSelectLeague('4407')}
          className={tabClass('4407')}
        >
          <div className="flex items-center gap-1">
            <span className="w-3.5 h-3.5 rounded-xs bg-white/90 text-[#08090c] font-black text-[9px] flex items-center justify-center">
              M
            </span>
            <span className="font-display font-extrabold italic text-base tracking-tight text-white leading-none">
              MotoGP
            </span>
          </div>
          <span
            className={`text-[11px] font-medium mt-1 ${
              activeLeagueId === '4407' ? 'text-white' : 'text-gray-400'
            }`}
          >
            MotoGP
          </span>
        </button>

        {/* NASCAR */}
        <button
          type="button"
          onClick={() => onSelectLeague('4393')}
          className={tabClass('4393')}
        >
          <div className="flex items-center gap-1.5">
            <div className="flex gap-0.5 -skew-x-12" aria-hidden="true">
              <span className="w-1 h-3.5 bg-amber-400" />
              <span className="w-1 h-3.5 bg-red-600" />
              <span className="w-1 h-3.5 bg-sky-500" />
            </div>
            <span className="font-display font-black italic text-base tracking-wide text-white leading-none">
              NASCAR
            </span>
          </div>
          <span
            className={`text-[11px] font-medium mt-1 ${
              activeLeagueId === '4393' ? 'text-white' : 'text-gray-400'
            }`}
          >
            NASCAR
          </span>
        </button>

        {/* INDYCAR */}
        <button
          type="button"
          onClick={() => onSelectLeague('4373')}
          className={tabClass('4373')}
        >
          <span className="font-display font-black italic text-base tracking-wider text-sky-400 leading-none">
            INDY<span className="text-white">CAR</span>
          </span>
          <span
            className={`text-[11px] font-medium mt-1 ${
              activeLeagueId === '4373' ? 'text-white' : 'text-gray-400'
            }`}
          >
            INDYCAR
          </span>
        </button>

        {/* IMSA WeatherTech */}
        <button
          type="button"
          onClick={() => onSelectLeague('imsa')}
          className={tabClass('imsa')}
        >
          <span className="font-display font-black italic text-base tracking-wider leading-none border-b-2 border-[#e10600] pb-0.5 text-white">
            IM<span className="text-[#e10600]">SA</span>
          </span>
          <span
            className={`text-[11px] font-medium mt-1 ${
              activeLeagueId === 'imsa' ? 'text-white' : 'text-gray-400'
            }`}
          >
            IMSA
          </span>
        </button>

        {/* More Dropdown */}
        <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((v) => !v)}
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-medium text-gray-300 hover:text-white hover:bg-white/5 transition-colors"
          >
            <span>More</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          {moreOpen && (
            <div className="absolute right-0 mt-2 w-60 rounded-xl bg-[#12151c] border border-white/15 shadow-2xl py-1.5 z-50">
              <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-gray-400">
                Additional Motorsport Series
              </div>
              {EXTRA_LEAGUES.map((lg) => (
                <button
                  key={lg.id}
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onSelectLeague(lg.id);
                  }}
                  className="w-full text-left px-4 py-2 text-xs text-gray-200 hover:bg-[#e10600]/20 hover:text-white flex items-center justify-between"
                >
                  <span>{lg.label}</span>
                  <span className="text-[10px] text-gray-500">ID: {lg.id}</span>
                </button>
              ))}
              <div className="border-t border-white/10 my-1" />
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onSyncAllLeagues();
                }}
                className="w-full text-left px-4 py-2 text-xs text-emerald-400 hover:bg-emerald-500/10 flex items-center gap-2"
              >
                <SatelliteDish className="w-3.5 h-3.5" />
                <span>Sync All Motorsport Leagues</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Right UTC Status */}
      <div className="hidden sm:flex items-center gap-3.5 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-live-dot" />
          <span className="font-semibold text-emerald-400">Live</span>
        </div>
        <div className="text-gray-300 font-medium">{utcDate}</div>
        <div className="font-mono font-semibold text-gray-100">{utcTime}</div>
      </div>
    </header>
  );
}
