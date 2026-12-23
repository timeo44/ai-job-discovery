// Offline-Ortsverzeichnis der Schweiz (Auswahl grösserer Orte) für die Geokodierung
// von Stellenanzeigen. Koordinaten sind Ortszentren (WGS84), keine Firmenadressen.

export interface Place { name: string; canton: string; lat: number; lng: number; aliases?: string[] }

const p = (name: string, canton: string, lat: number, lng: number, aliases: string[] = []): Place => ({ name, canton, lat, lng, aliases });

export const PLACES: Place[] = [
  p("Zürich", "ZH", 47.3769, 8.5417, ["zurich", "zuerich", "oerlikon", "zürich-oerlikon", "altstetten", "zürich-altstetten", "zh"]),
  p("Genf", "GE", 46.2044, 6.1432, ["genève", "geneve", "geneva", "ginevra"]),
  p("Basel", "BS", 47.5596, 7.5886, ["bâle", "basle", "basilea"]),
  p("Lausanne", "VD", 46.5197, 6.6323, ["losanna"]),
  p("Bern", "BE", 46.948, 7.4474, ["berne", "berna"]),
  p("Winterthur", "ZH", 47.4988, 8.7237),
  p("Luzern", "LU", 47.0502, 8.3093, ["lucerne", "lucerna"]),
  p("St. Gallen", "SG", 47.4245, 9.3767, ["st.gallen", "sankt gallen", "saint gallen", "st gallen", "saint-gall"]),
  p("Lugano", "TI", 46.0037, 8.9511),
  p("Biel", "BE", 47.1368, 7.2468, ["bienne", "biel/bienne"]),
  p("Thun", "BE", 46.758, 7.628),
  p("Köniz", "BE", 46.9244, 7.4146, ["koeniz", "liebefeld", "wabern"]),
  p("La Chaux-de-Fonds", "NE", 47.1035, 6.8328),
  p("Freiburg", "FR", 46.8065, 7.162, ["fribourg"]),
  p("Schaffhausen", "SH", 47.6973, 8.6349, ["schaffhouse"]),
  p("Chur", "GR", 46.8508, 9.532, ["coire"]),
  p("Neuenburg", "NE", 46.99, 6.9293, ["neuchâtel", "neuchatel"]),
  p("Vernier", "GE", 46.217, 6.085),
  p("Uster", "ZH", 47.3471, 8.7209),
  p("Sitten", "VS", 46.2331, 7.3606, ["sion"]),
  p("Emmen", "LU", 47.078, 8.304, ["emmenbrücke"]),
  p("Zug", "ZG", 47.1662, 8.5155, ["zoug"]),
  p("Yverdon-les-Bains", "VD", 46.7785, 6.641, ["yverdon"]),
  p("Kriens", "LU", 47.034, 8.276),
  p("Rapperswil-Jona", "SG", 47.2266, 8.8184, ["rapperswil", "jona"]),
  p("Dübendorf", "ZH", 47.3972, 8.6187, ["duebendorf"]),
  p("Dietikon", "ZH", 47.4044, 8.4001),
  p("Montreux", "VD", 46.4312, 6.9107),
  p("Frauenfeld", "TG", 47.556, 8.898),
  p("Wetzikon", "ZH", 47.3264, 8.7978),
  p("Baar", "ZG", 47.1963, 8.5295),
  p("Wil", "SG", 47.4615, 9.0455, ["wil sg"]),
  p("Bulle", "FR", 46.6195, 7.057),
  p("Kreuzlingen", "TG", 47.6505, 9.175),
  p("Aarau", "AG", 47.3925, 8.0442),
  p("Baden", "AG", 47.4733, 8.3059, ["baden ag"]),
  p("Wädenswil", "ZH", 47.2268, 8.6687),
  p("Riehen", "BS", 47.5788, 7.6468),
  p("Allschwil", "BL", 47.5507, 7.536),
  p("Renens", "VD", 46.5399, 6.5881),
  p("Wettingen", "AG", 47.4705, 8.3164),
  p("Horgen", "ZH", 47.2597, 8.5978),
  p("Nyon", "VD", 46.3833, 6.2396),
  p("Vevey", "VD", 46.4628, 6.8419),
  p("Bülach", "ZH", 47.521, 8.5405),
  p("Opfikon", "ZH", 47.4317, 8.5759, ["glattbrugg", "glattpark"]),
  p("Kloten", "ZH", 47.4515, 8.5849, ["zürich-flughafen", "zurich airport", "zürich flughafen"]),
  p("Reinach", "BL", 47.4935, 7.5912, ["reinach bl"]),
  p("Gossau", "SG", 47.4155, 9.2548, ["gossau sg"]),
  p("Olten", "SO", 47.352, 7.9079),
  p("Solothurn", "SO", 47.2088, 7.5323, ["soleure"]),
  p("Bellinzona", "TI", 46.1955, 9.0234),
  p("Locarno", "TI", 46.1708, 8.7995),
  p("Burgdorf", "BE", 47.059, 7.6279),
  p("Schlieren", "ZH", 47.3967, 8.4476),
  p("Adliswil", "ZH", 47.31, 8.5246),
  p("Volketswil", "ZH", 47.39, 8.6906),
  p("Thalwil", "ZH", 47.2917, 8.5635),
  p("Regensdorf", "ZH", 47.4341, 8.4687),
  p("Wallisellen", "ZH", 47.415, 8.5967),
  p("Pratteln", "BL", 47.5207, 7.6936),
  p("Muttenz", "BL", 47.5227, 7.6451),
  p("Liestal", "BL", 47.484, 7.7345),
  p("Lenzburg", "AG", 47.3885, 8.175),
  p("Zofingen", "AG", 47.2878, 7.9459),
  p("Langenthal", "BE", 47.2153, 7.7961),
  p("Herisau", "AR", 47.3861, 9.2792),
  p("Arbon", "TG", 47.5167, 9.4333),
  p("Buchs", "SG", 47.1674, 9.4779, ["buchs sg"]),
  p("Davos", "GR", 46.8027, 9.836),
  p("Brig", "VS", 46.3167, 7.9878, ["brig-glis"]),
  p("Visp", "VS", 46.2937, 7.8815),
  p("Martigny", "VS", 46.1028, 7.0728),
  p("Monthey", "VS", 46.2545, 6.9549),
  p("Siders", "VS", 46.2919, 7.5356, ["sierre"]),
  p("Delsberg", "JU", 47.3653, 7.3445, ["delémont", "delemont"]),
  p("Morges", "VD", 46.5113, 6.4985),
  p("Carouge", "GE", 46.1817, 6.139),
  p("Lancy", "GE", 46.1897, 6.116),
  p("Meyrin", "GE", 46.2342, 6.0802),
  p("Ecublens", "VD", 46.5296, 6.5611),
  p("Pully", "VD", 46.5103, 6.6618),
  p("Stans", "NW", 46.9581, 8.366),
  p("Sarnen", "OW", 46.896, 8.2456),
  p("Schwyz", "SZ", 47.0207, 8.653),
  p("Altdorf", "UR", 46.8804, 8.6444),
  p("Glarus", "GL", 47.0404, 9.0672),
  p("Appenzell", "AI", 47.331, 9.4096),
  p("Cham", "ZG", 47.1821, 8.4636),
  p("Rotkreuz", "ZG", 47.1415, 8.4313, ["risch-rotkreuz", "risch"]),
  p("Steinhausen", "ZG", 47.1951, 8.4858),
  p("Pfäffikon SZ", "SZ", 47.201, 8.778, ["pfäffikon", "freienbach"]),
  p("Küsnacht", "ZH", 47.3181, 8.584),
  p("Meilen", "ZH", 47.27, 8.643),
  p("Stäfa", "ZH", 47.24, 8.723),
  p("Effretikon", "ZH", 47.426, 8.688, ["illnau-effretikon"]),
  p("Sursee", "LU", 47.171, 8.111),
  p("Rheinfelden", "AG", 47.5544, 7.794),
  p("Brugg", "AG", 47.481, 8.208, ["windisch"]),
  p("Spreitenbach", "AG", 47.42, 8.363),
  p("Ittigen", "BE", 46.974, 7.478),
  p("Ostermundigen", "BE", 46.956, 7.487),
  p("Zollikofen", "BE", 46.999, 7.458),
  p("Interlaken", "BE", 46.6863, 7.8632),
  p("Grenchen", "SO", 47.1921, 7.3959),
  p("St. Moritz", "GR", 46.4908, 9.8355),
  p("Mendrisio", "TI", 45.87, 8.981),
  p("Chiasso", "TI", 45.832, 9.031),
  p("Kaiseraugst", "AG", 47.539, 7.726),
  p("Stein", "AG", 47.544, 7.952, ["stein ag"]),
  p("Root", "LU", 47.115, 8.39, ["root d4"]),
  p("Urdorf", "ZH", 47.385, 8.425),
  p("Vaduz", "LI", 47.141, 9.5209),
  p("Schaan", "LI", 47.165, 9.509),
];

export const CANTONS: Record<string, string> = {
  ZH: "Zürich", BE: "Bern", LU: "Luzern", UR: "Uri", SZ: "Schwyz", OW: "Obwalden", NW: "Nidwalden",
  GL: "Glarus", ZG: "Zug", FR: "Freiburg", SO: "Solothurn", BS: "Basel-Stadt", BL: "Basel-Landschaft",
  SH: "Schaffhausen", AR: "Appenzell Ausserrhoden", AI: "Appenzell Innerrhoden", SG: "St. Gallen",
  GR: "Graubünden", AG: "Aargau", TG: "Thurgau", TI: "Tessin", VD: "Waadt", VS: "Wallis",
  NE: "Neuenburg", GE: "Genf", JU: "Jura", LI: "Liechtenstein",
};

export function norm(s: string): string {
  return s.toLowerCase().normalize("NFKC").replace(/\s+/g, " ").trim();
}

const INDEX: { key: string; place: Place }[] = PLACES.flatMap((pl) =>
  [pl.name, ...(pl.aliases ?? [])].map((k) => ({ key: norm(k), place: pl })),
).sort((a, b) => b.key.length - a.key.length);

/** Sucht den ersten bekannten Schweizer Ort in einem Freitext ("Zurich, Switzerland"). */
export function findPlace(text: string): Place | undefined {
  if (!text) return undefined;
  const t = ` ${norm(text).replace(/[(),;/|]/g, " ")} `;
  for (const { key, place } of INDEX) {
    if (key.length <= 3) { if (t.includes(` ${key} `)) return place; continue; }
    const i = t.indexOf(key);
    if (i >= 0) {
      const before = t[i - 1] ?? " ";
      if (!/[\p{L}]/u.test(before)) return place;
    }
  }
  return undefined;
}

export function isSwissLocation(text: string, country?: string): boolean {
  if (country && /^(ch|che|switzerland|schweiz|suisse|svizzera)$/i.test(country.trim())) return true;
  if (/\b(switzerland|schweiz|suisse|svizzera)\b/i.test(text)) return true;
  return !!findPlace(text);
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Grobe Schätzung der Pendelzeit (Tür zu Tür) aus der Luftlinie. Bewusst konservativ;
 * exakte ÖV-Zeiten liefert die Detailansicht über transport.opendata.ch.
 */
export function estimateCommuteMinutes(km: number): number {
  if (km < 1) return 10;
  const road = km * 1.3;
  const speed = km < 10 ? 28 : km < 40 ? 48 : 62; // km/h inkl. Zu-/Abgang
  return Math.round(10 + (road / speed) * 60);
}

/** Schweizer PLZ → sehr grobe Region (erste Ziffer) für die Plausibilisierung. */
export function findPlaceByNameOrPlz(city: string): Place | undefined {
  return findPlace(city);
}
