/** Real distances to walk, shortest first. Every one was checked against the source beside it (2026-12-01). */
export type PlanetId =
  | 'marathon'
  | 'panama'
  | 'space'
  | 'suez'
  | 'country'
  | 'through_moon'
  | 'around_moon'
  | 'great_wall'
  | 'around_earth';

export interface PlanetDistance {
  id: PlanetId;
  /** Null for the person's own country, which depends on their setting. */
  km: number | null;
  /** Listed on the Planet screen without being an achievement. */
  listOnly?: true;
}

export const PLANET: readonly PlanetDistance[] = [
  // World Athletics: 26 miles 385 yards, 42.195 km. https://worldathletics.org/disciplines/road-running/marathon
  { id: 'marathon', km: 42.195 },
  // Encyclopædia Britannica: about 82 km, deep water to deep water. https://www.britannica.com/topic/Panama-Canal
  { id: 'panama', km: 82 },
  // FAI: the Kármán line is the 100 km altitude. https://www.fai.org/news/statement-about-karman-line
  { id: 'space', km: 100 },
  // Suez Canal Authority, overall length 193.30 km.
  // https://www.suezcanal.gov.eg/English/About/SuezCanal/Pages/CanalCharacteristics.aspx
  { id: 'suez', km: 193.3 },
  { id: 'country', km: null },
  // NASA Moon fact sheet: mean radius 1,737.4 km, so 3,474.8 km across.
  // https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html
  { id: 'through_moon', km: 3474.8 },
  // NASA, Earth and the Moon by the numbers: equatorial circumference 10,917.0 km. Same figure at the
  // Natural History Museum, https://www.nhm.ac.uk/discover/factfile-the-moon.html
  { id: 'around_moon', km: 10917 },
  // China's State Administration of Cultural Heritage survey, 2012: 21,196.18 km of wall from every period.
  // https://www.cbc.ca/news/world/great-wall-of-china-even-longer-than-previously-thought-1.1263111
  { id: 'great_wall', km: 21196, listOnly: true },
  // NASA Earth fact sheet: equatorial radius 6,378.137 km, so 40,075 km around.
  // https://nssdc.gsfc.nasa.gov/planetary/factsheet/earthfact.html
  { id: 'around_earth', km: 40075 },
];

/**
 * Countries whose end-to-end distance is known. Add one with an official
 * figure and its source.
 */
export const COUNTRIES = {
  // Government of India: about 3,214 km from north to south between the extreme latitudes.
  // https://knowindia.india.gov.in/profile/
  IN: { name: 'India', km: 3214 },
} as const satisfies Record<string, { name: string; km: number }>;

export type CountryCode = keyof typeof COUNTRIES;

export function isCountry(code: string | undefined): code is CountryCode {
  return code !== undefined && code in COUNTRIES;
}

/** The distance in km, or null for a country that isn't set. */
export function planetKm(p: PlanetDistance, country: string | undefined): number | null {
  if (p.id !== 'country') return p.km;
  return isCountry(country) ? COUNTRIES[country].km : null;
}
