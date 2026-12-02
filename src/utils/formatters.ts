export interface TeamStyle {
  color: string;
  badge: string;
}

export const TEAM_STYLES: Record<string, TeamStyle> = {
  'red bull': { color: '#3671C6', badge: 'RB' },
  'mclaren': { color: '#FF8000', badge: 'MCL' },
  'ferrari': { color: '#E8002D', badge: 'FER' },
  'mercedes': { color: '#27F4D2', badge: 'MER' },
  'aston martin': { color: '#229971', badge: 'AST' },
  'williams': { color: '#64C4FF', badge: 'WIL' },
  'alpine': { color: '#FF87BC', badge: 'ALP' },
  'haas': { color: '#B6BABD', badge: 'HAS' },
  'racing bulls': { color: '#6692FF', badge: 'VCARB' },
  'vcarb': { color: '#6692FF', badge: 'VCARB' },
  'sauber': { color: '#52E252', badge: 'SAU' },
  'audi': { color: '#F50537', badge: 'AUD' },
  'cadillac': { color: '#F59E0B', badge: 'CAD' },
  'porsche': { color: '#D5001C', badge: 'POR' },
  'nissan': { color: '#C3002F', badge: 'NIS' },
  'jaguar': { color: '#10B981', badge: 'JAG' },
  'toyota': { color: '#EB0A1E', badge: 'TOY' },
  'ducati': { color: '#CC0000', badge: 'DUC' },
  'aprilia': { color: '#10B981', badge: 'APR' },
  'ktm': { color: '#FF6600', badge: 'KTM' },
  'yamaha': { color: '#1D4ED8', badge: 'YAM' },
  'honda': { color: '#E10600', badge: 'HON' },
  'chevrolet': { color: '#FACC15', badge: 'CHV' },
  'corvette': { color: '#FACC15', badge: 'COR' },
  'ford': { color: '#2563EB', badge: 'FRD' },
  'acura': { color: '#EF4444', badge: 'ACU' },
  'bmw': { color: '#2563EB', badge: 'BMW' },
  'lamborghini': { color: '#84CC16', badge: 'LAM' },
  'lexus': { color: '#F59E0B', badge: 'LEX' },
  'vasser sullivan': { color: '#F59E0B', badge: 'LEX' },
  'ganassi': { color: '#E10600', badge: 'CGR' },
  'penske': { color: '#DC2626', badge: 'PEN' },
  'andretti': { color: '#FACC15', badge: 'AND' },
  'hendrick': { color: '#3B82F6', badge: 'HMS' },
  'gibbs': { color: '#EF4444', badge: 'JGR' },
  'wayne taylor': { color: '#38BDF8', badge: 'WTR' },
  'meyer shank': { color: '#EC4899', badge: 'MSR' },
  'winward': { color: '#10B981', badge: 'WIN' },
  'paul miller': { color: '#3B82F6', badge: 'PMR' },
  'pfaff': { color: '#F43F5E', badge: 'PFA' },
  'crowdstrike': { color: '#E11D48', badge: 'APR' },
  'united autosports': { color: '#38BDF8', badge: 'UAD' },
  'inter europol': { color: '#84CC16', badge: 'IEC' },
  'ao racing': { color: '#22C55E', badge: 'AOR' },
  'af corse': { color: '#E8002D', badge: 'AFC' },
};

export function getTeamStyle(teamName = ''): TeamStyle {
  const lower = teamName.toLowerCase();
  for (const [key, val] of Object.entries(TEAM_STYLES)) {
    if (lower.includes(key)) return val;
  }
  const clean = teamName.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return {
    color: '#9ca3af',
    badge: clean.slice(0, 3) || 'DRV',
  };
}

export function guessCountryCode(str = ''): string {
  const s = str.toLowerCase();
  if (s.includes('saudi') || s.includes('jeddah')) return 'sa';
  if (
    s.includes('canada') ||
    s.includes('canadian') ||
    s.includes('montreal') ||
    s.includes('toronto') ||
    s.includes('bowmanville') ||
    s.includes('ontario')
  ) {
    return 'ca';
  }
  if (
    s.includes('miami') ||
    s.includes('united states') ||
    /\busa\b/.test(s) ||
    s.includes('austin') ||
    s.includes('vegas') ||
    s.includes('talladega') ||
    s.includes('indianapolis') ||
    s.includes('barber') ||
    s.includes('monterey') ||
    s.includes('daytona') ||
    s.includes('sebring') ||
    s.includes('long beach') ||
    s.includes('watkins glen') ||
    s.includes('elkhart lake') ||
    s.includes('road america') ||
    s.includes('road atlanta') ||
    s.includes('braselton') ||
    s.includes('alton, virginia') ||
    s.includes('virginia international') ||
    s.includes('florida') ||
    s.includes('california') ||
    s.includes('michigan') ||
    s.includes('new york') ||
    s.includes('wisconsin') ||
    s.includes('indiana') ||
    s.includes('georgia') ||
    s.includes('phoenix') ||
    s.includes('charlotte') ||
    s.includes('texas') ||
    s.includes('kansas') ||
    s.includes('st. petersburg') ||
    s.includes('arlington') ||
    s.includes('homestead') ||
    s.includes('milwaukee') ||
    s.includes('washington') ||
    s.includes('nashville') ||
    s.includes('portland') ||
    s.includes('laguna seca') ||
    s.includes('detroit') ||
    s.includes('gateway')
  ) {
    return 'us';
  }
  if (s.includes('imola') || s.includes('italy') || s.includes('italian') || s.includes('monza') || s.includes('mugello')) return 'it';
  if (s.includes('monaco') || s.includes('monte carlo')) return 'mc';
  if (s.includes('japan') || s.includes('japanese') || s.includes('suzuka') || s.includes('tokyo') || s.includes('fuji')) return 'jp';
  if (s.includes('spain') || s.includes('spanish') || s.includes('jerez') || s.includes('barcelona') || s.includes('madrid') || s.includes('valencia') || s.includes('aragon') || s.includes('catalunya')) return 'es';
  if (s.includes('britain') || s.includes('british') || s.includes('silverstone') || s.includes('london') || /\buk\b/.test(s) || s.includes('united kingdom')) return 'gb';
  if (s.includes('belgium') || s.includes('belgian') || /\bspa\b/.test(s)) return 'be';
  if (s.includes('france') || s.includes('french') || s.includes('le mans')) return 'fr';
  if (s.includes('brazil') || s.includes('paulo') || s.includes('interlagos')) return 'br';
  if (s.includes('china') || s.includes('chinese') || s.includes('shanghai')) return 'cn';
  if (s.includes('australia') || s.includes('australian') || s.includes('melbourne')) return 'au';
  if (s.includes('bahrain') || s.includes('sakhir')) return 'bh';
  if (s.includes('abu dhabi') || s.includes('uae') || s.includes('yas marina')) return 'ae';
  if (s.includes('qatar') || s.includes('lusail')) return 'qa';
  if (s.includes('hungary') || s.includes('hungarian') || s.includes('budapest')) return 'hu';
  if (s.includes('netherlands') || s.includes('dutch') || s.includes('zandvoort')) return 'nl';
  if (s.includes('austria') || s.includes('austrian') || s.includes('spielberg')) return 'at';
  if (s.includes('singapore')) return 'sg';
  if (s.includes('mexico') || s.includes('mexican')) return 'mx';
  if (s.includes('azerbaijan') || s.includes('baku')) return 'az';
  if (s.includes('germany') || s.includes('berlin') || s.includes('hockenheim') || s.includes('norisring')) return 'de';
  if (s.includes('portugal') || s.includes('portimao') || s.includes('algarve')) return 'pt';
  if (s.includes('thailand') || s.includes('buriram')) return 'th';
  return 'un';
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = String(Math.floor(safe / 3600)).padStart(2, '0');
  const mins = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return `${hrs}:${mins}:${secs}`;
}

export function formatMonthDay(dateInput?: string): { month: string; day: string } {
  if (!dateInput) return { month: 'TBD', day: '--' };
  const normalized = dateInput.includes('T') ? dateInput : `${dateInput}T12:00:00Z`;
  const dt = new Date(normalized);
  if (Number.isNaN(dt.getTime())) return { month: 'TBD', day: '--' };
  return {
    month: dt.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }).toUpperCase(),
    day: String(dt.getUTCDate()).padStart(2, '0'),
  };
}

export function computeGaugeOffset(value: number, maxValue: number, maxArc = 188.5): number {
  const clamped = Math.max(0, Math.min(value, maxValue));
  const ratio = maxValue > 0 ? clamped / maxValue : 0;
  return Number((maxArc - ratio * maxArc).toFixed(1));
}
