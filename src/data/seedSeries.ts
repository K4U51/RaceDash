import type { SeriesConfig } from '../types/motorsport';

export const CIRCUIT_SVGS: Record<string, string> = {
  jeddah:
    '<svg viewBox="0 0 140 50" class="w-full h-11 stroke-gray-300 fill-none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 36 C25 36, 45 32, 68 26 C85 21, 105 12, 124 10 C131 9, 132 16, 122 20 C105 26, 85 33, 62 38 C40 42, 18 43, 10 40 C6 38, 8 36, 12 36 Z"/></svg>',
  miami:
    '<svg viewBox="0 0 140 50" class="w-full h-11 stroke-gray-300 fill-none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 32 L52 32 L62 24 L82 24 L94 14 L125 14 C130 14, 130 22, 122 24 L96 28 L88 38 L42 38 L24 35 L15 32 Z"/></svg>',
  imola:
    '<svg viewBox="0 0 140 50" class="w-full h-11 stroke-gray-300 fill-none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 36 L44 33 L64 25 L88 26 L108 16 L126 14 L129 22 L114 31 L84 36 L48 39 L15 41 Z"/></svg>',
  monaco:
    '<svg viewBox="0 0 140 50" class="w-full h-11 stroke-gray-300 fill-none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 38 L52 32 L78 24 L106 14 L124 14 L122 22 L98 28 L72 34 L44 39 L16 38 Z"/></svg>',
  montreal:
    '<svg viewBox="0 0 140 50" class="w-full h-11 stroke-gray-300 fill-none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 26 L26 16 L54 18 L86 24 L118 28 L126 35 L112 38 L78 32 L44 26 L22 33 L14 26 Z"/></svg>',
  suzuka:
    '<svg viewBox="0 0 140 50" class="w-full h-11 stroke-gray-300 fill-none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 34 C25 18, 45 18, 65 28 C85 38, 108 38, 124 26 C132 18, 118 10, 102 18 C85 26, 65 34, 42 38 C24 41, 10 39, 14 34 Z"/></svg>',
};

export const SERIES_METADATA: Record<string, SeriesConfig> = {
  '4370': {
    leagueId: '4370',
    key: 'f1',
    name: 'FORMULA 1',
    displayTitle: 'Formula 1®',
    tagline: 'FIA Formula One World Championship',
    logoColor: '#e10600',
    heroBg: '/src/assets/images/hero_f1_night_1796021044990.jpg',
    defaultCountryCode: 'un',
  },
  '4371': {
    leagueId: '4371',
    key: 'fe',
    name: 'ABB FIA FORMULA E',
    displayTitle: 'Formula E',
    tagline: 'Electric Street Racing',
    logoColor: '#0ea5e9',
    heroBg: '/src/assets/images/hero_track_night_1796021044920.jpg',
    defaultCountryCode: 'un',
  },
  '4413': {
    leagueId: '4413',
    key: 'wec',
    name: 'FIA WORLD ENDURANCE',
    displayTitle: 'FIA WEC',
    tagline: 'Hypercar & Endurance',
    logoColor: '#22c55e',
    heroBg: '/src/assets/images/hero_track_night_1796021044920.jpg',
    defaultCountryCode: 'un',
  },
  '4407': {
    leagueId: '4407',
    key: 'motogp',
    name: 'MOTOGP',
    displayTitle: 'MotoGP™',
    tagline: 'Premier Two-Wheel Racing',
    logoColor: '#f43f5e',
    heroBg: '/src/assets/images/hero_track_night_1796021044920.jpg',
    defaultCountryCode: 'un',
  },
  '4393': {
    leagueId: '4393',
    key: 'nascar',
    name: 'NASCAR CUP SERIES',
    displayTitle: 'NASCAR Cup',
    tagline: 'Stock Car Racing',
    logoColor: '#fbbf24',
    heroBg: '/src/assets/images/hero_track_night_1796021044920.jpg',
    defaultCountryCode: 'us',
  },
  '4373': {
    leagueId: '4373',
    key: 'indycar',
    name: 'NTT INDYCAR SERIES',
    displayTitle: 'INDYCAR',
    tagline: 'Fastest Open-Wheel Racing',
    logoColor: '#38bdf8',
    heroBg: '/src/assets/images/hero_track_night_1796021044920.jpg',
    defaultCountryCode: 'us',
  },
  imsa: {
    leagueId: 'imsa',
    key: 'imsa',
    name: 'IMSA WEATHERTECH',
    displayTitle: 'IMSA SportsCar',
    tagline: 'GTP • LMP2 • GTD Endurance',
    logoColor: '#e10600',
    heroBg: '/src/assets/images/hero_track_night_1796021044920.jpg',
    defaultCountryCode: 'us',
  },
};

export const EXTRA_SERIES_META: Record<
  string,
  { displayTitle: string; tagline: string; countryCode: string; key: string; logoColor: string }
> = {
  '4372': {
    displayTitle: 'BTCC Touring',
    tagline: 'British Touring Car Championship',
    countryCode: 'gb',
    key: 'btcc',
    logoColor: '#f59e0b',
  },
  '4409': {
    displayTitle: 'WRC Rally',
    tagline: 'FIA World Rally Championship',
    countryCode: 'mc',
    key: 'wrc',
    logoColor: '#ef4444',
  },
  '4489': {
    displayTitle: 'Supercars',
    tagline: 'Repco Supercars Championship',
    countryCode: 'au',
    key: 'v8sc',
    logoColor: '#38bdf8',
  },
};

export function getSeedConfigForLeague(leagueId: string): SeriesConfig {
  if (SERIES_METADATA[leagueId]) {
    return SERIES_METADATA[leagueId];
  }
  const extra = EXTRA_SERIES_META[leagueId];
  if (extra) {
    return {
      leagueId,
      key: extra.key,
      name: extra.displayTitle.toUpperCase(),
      displayTitle: extra.displayTitle,
      tagline: extra.tagline,
      logoColor: extra.logoColor,
      heroBg: '/src/assets/images/hero_track_night_1796021044920.jpg',
      defaultCountryCode: extra.countryCode,
    };
  }
  return {
    leagueId,
    key: leagueId,
    name: `SERIES ${leagueId}`,
    displayTitle: `Motorsport #${leagueId}`,
    tagline: 'Live Motorsport Feed',
    logoColor: '#e10600',
    heroBg: '/src/assets/images/hero_track_night_1796021044920.jpg',
    defaultCountryCode: 'un',
  };
}
