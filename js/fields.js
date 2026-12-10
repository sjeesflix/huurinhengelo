// Alle keuzelijsten en kenmerken van een pand op één plek.
// Welke velden je ziet, hangt af van de categorie.

export const CATEGORIES = {
  woning: 'Woning',
  appartement: 'Appartement',
  kamer: 'Kamer / studio',
  kantoor: 'Kantoorruimte',
  bedrijfsruimte: 'Bedrijfsruimte',
  winkel: 'Winkel / horeca',
  opslag: 'Opslag / garage',
  overig: 'Overig',
};
export const HOUSING = ['woning', 'appartement', 'kamer'];
export const BUSINESS = ['kantoor', 'bedrijfsruimte', 'winkel'];

// Type per categorie. Het label wordt ook gebruikt in de titel ("Twee-onder-een-kapwoning, Dorpsstraat 12").
export const SUBTYPES = {
  woning: {
    vrijstaand: 'Vrijstaande woning',
    twee_onder_een_kap: 'Twee-onder-een-kapwoning',
    hoekwoning: 'Hoekwoning',
    tussenwoning: 'Rijtjeswoning (tussenwoning)',
    geschakeld: 'Geschakelde woning',
    bungalow: 'Bungalow',
    woonboerderij: 'Woonboerderij',
    villa: 'Villa',
  },
  appartement: {
    benedenwoning: 'Benedenwoning',
    bovenwoning: 'Bovenwoning',
    portiek: 'Portiekflat',
    galerij: 'Galerijflat',
    complex: 'Appartement in complex',
    maisonnette: 'Maisonnette',
    penthouse: 'Penthouse',
  },
  kamer: {
    kamer: 'Kamer (gedeelde voorzieningen)',
    studio: 'Studio (zelfstandig)',
  },
  kantoor: {
    zelfstandig: 'Zelfstandig kantoorpand',
    verzamelgebouw: 'Kantoorruimte in verzamelgebouw',
    deel_pand: 'Kantoorruimte, deel van pand',
    bij_woning: 'Kantoorruimte bij woning',
    werkplek: 'Flexwerkplek',
  },
  bedrijfsruimte: {
    vrijstaand: 'Vrijstaande bedrijfshal',
    unit: 'Bedrijfsunit in verzamelgebouw',
    deel_pand: 'Bedrijfsruimte, deel van pand',
    werkplaats: 'Werkplaats',
    agrarisch: 'Agrarische schuur / loods',
  },
  winkel: {
    zelfstandig: 'Zelfstandig winkelpand',
    met_woning: 'Winkelpand met bovenwoning',
    winkelcentrum: 'Winkelruimte in winkelcentrum',
    horeca: 'Horecapand',
  },
  opslag: {
    garagebox: 'Garagebox',
    berging: 'Opslagruimte / berging',
    schuur: 'Schuur',
    loods: 'Loods',
    stalling: 'Stalling / buitenterrein',
  },
  overig: {
    parkeerplaats: 'Parkeerplaats',
    praktijk: 'Praktijkruimte',
    maatschappelijk: 'Maatschappelijk vastgoed',
    anders: 'Overig',
  },
};

export const STATUSES = {
  beschikbaar: 'Beschikbaar',
  binnenkort: 'Binnenkort beschikbaar',
  verhuurd: 'Verhuurd',
};

const ALL = Object.keys(CATEGORIES);
const WITH_PLOT = ['woning', 'kantoor', 'bedrijfsruimte', 'winkel', 'overig'];
const BUILDINGS = ['woning', 'appartement', 'kantoor', 'bedrijfsruimte', 'winkel'];

// Kenmerken. col: eigen kolom in de database; anders opgeslagen in 'features'.
// type: number | select | multi | bool
export const FIELDS = [
  { k: 'surface_m2', col: true, type: 'number', unit: 'm²', cats: ALL,
    label: (c) => (HOUSING.includes(c) ? 'Woonoppervlakte' : 'Oppervlakte') },
  { k: 'plot_m2', col: true, type: 'number', unit: 'm²', cats: WITH_PLOT, label: 'Perceeloppervlakte' },
  { k: 'rooms', col: true, type: 'number', cats: ['woning', 'appartement', 'kantoor'],
    label: (c) => (c === 'kantoor' ? 'Aantal werkruimtes' : 'Aantal kamers') },
  { k: 'bedrooms', type: 'number', cats: ['woning', 'appartement'], label: 'Slaapkamers' },
  { k: 'bathrooms', type: 'number', cats: ['woning', 'appartement'], label: 'Badkamers' },
  { k: 'floors', type: 'number', cats: ['woning'], label: 'Woonlagen' },
  { k: 'floor', type: 'select', cats: ['appartement', 'kantoor', 'kamer'], label: 'Verdieping',
    options: ['Begane grond', '1e verdieping', '2e verdieping', '3e verdieping', '4e of hoger'] },
  { k: 'build_year', col: true, type: 'number', cats: BUILDINGS, label: 'Bouwjaar' },
  { k: 'energy_label', col: true, type: 'select', cats: BUILDINGS, label: 'Energielabel',
    options: ['A++++', 'A+++', 'A++', 'A+', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'Onbekend'] },
  { k: 'interior', type: 'select', cats: HOUSING, label: 'Oplevering', options: ['Kaal', 'Gestoffeerd', 'Gemeubileerd'] },
  { k: 'outdoor', type: 'multi', cats: HOUSING, label: 'Buitenruimte',
    options: ['Tuin', 'Balkon', 'Dakterras', 'Terras', 'Gedeelde tuin'] },
  { k: 'parking', type: 'multi', cats: ['woning', 'appartement', 'kamer', 'kantoor', 'winkel'], label: 'Parkeren',
    options: ['Eigen oprit', 'Garage', 'Eigen parkeerplaats', 'Openbaar parkeren', 'Betaald parkeren'] },
  { k: 'parking_spaces', type: 'number', cats: ['kantoor', 'bedrijfsruimte', 'winkel'], label: 'Parkeerplaatsen' },
  { k: 'clear_height', type: 'number', unit: 'm', step: 0.1, cats: ['bedrijfsruimte', 'opslag'], label: 'Vrije hoogte' },
  { k: 'pets', type: 'select', cats: HOUSING, label: 'Huisdieren', options: ['Toegestaan', 'In overleg', 'Niet toegestaan'] },
  { k: 'contract', type: 'select', cats: HOUSING, label: 'Huurcontract', options: ['Onbepaalde tijd', 'Bepaalde tijd'] },
  { k: 'min_term', type: 'select', cats: BUSINESS.concat('opslag'), label: 'Minimale huurtermijn',
    options: ['Per maand opzegbaar', '1 jaar', '2 jaar', '5 jaar', 'In overleg'] },
  { k: 'amenities', type: 'multi', label: 'Voorzieningen',
    cats: ['kantoor', 'bedrijfsruimte', 'winkel', 'opslag', 'overig'],
    options: (c) => ({
      kantoor: ['Glasvezel', 'Pantry', 'Eigen sanitair', 'Airco', 'Lift', 'Eigen ingang', 'Vergaderruimte', 'Alarm'],
      bedrijfsruimte: ['Overheaddeur', 'Krachtstroom', 'Laadperron', 'Kantoorruimte', 'Kantine', 'Sanitair', 'Verwarming', 'Glasvezel', 'Alarm'],
      winkel: ['Etalage', 'Opslagruimte', 'Sanitair', 'Pantry / keuken', 'Afzuiging', 'Terras', 'Eigen ingang', 'Alarm'],
      opslag: ['Elektra', 'Verlichting', 'Water', 'Verwarmd', '24/7 toegankelijk', 'Alarm'],
      overig: ['Elektra', 'Water', 'Sanitair', 'Eigen ingang'],
    }[c] || []) },
];

export const fieldLabel = (f, cat) => (typeof f.label === 'function' ? f.label(cat) : f.label);
export const fieldOptions = (f, cat) => (typeof f.options === 'function' ? f.options(cat) : f.options);
export const fieldsFor = (cat) => FIELDS.filter((f) => f.cats.includes(cat));

export function subtypeLabel(p) {
  return SUBTYPES[p.category]?.[p.subtype] || CATEGORIES[p.category];
}
export function addressLine(p) {
  return [p.street, [p.house_number, p.house_addition].filter(Boolean).join('')].filter(Boolean).join(' ');
}
export function makeTitle(p) {
  return `${subtypeLabel(p).replace(/\s*\(.*\)$/, '')}, ${addressLine(p)}`;
}
export function normalizePostcode(s) {
  const m = String(s || '').toUpperCase().replace(/\s+/g, '').match(/^([1-9]\d{3})([A-Z]{2})$/);
  return m ? `${m[1]} ${m[2]}` : null;
}
// waarde van een kenmerk ophalen (kolom of features)
export const getVal = (p, f) => (f.col ? p[f.k] : p.features?.[f.k]);
