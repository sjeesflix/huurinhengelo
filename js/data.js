// Datalaag: één interface, twee implementaties.
//  - SupabaseBackend: met database (als config.js is ingevuld)
//  - DemoBackend: zonder database; alles in de browser van de bezoeker, met voorbeeldpanden
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js?v=202612101934';
import { makeTitle } from './fields.js?v=202612101934';

export const REPORT_REASONS = {
  klopt_niet: 'Informatie klopt niet',
  oplichting: 'Vermoeden van oplichting',
  discriminatie: 'Discriminerende eisen',
  ongepast: 'Ongepaste inhoud',
  anders: 'Anders',
};

// Foto verkleinen in de browser voor upload (max 1600px, JPEG)
export async function resizeImage(file, max = 1600, quality = 0.82) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality));
}

const toUser = (id, email, profile) => {
  const isAdmin = !!profile?.is_admin;
  const role = profile?.role || 'huurder';
  return {
    id, email,
    name: profile?.display_name || '',
    phone: profile?.phone || '',
    company: profile?.company_name || '',
    kvk: profile?.kvk || '',
    role,
    isAdmin,
    isVerhuurder: role === 'verhuurder' || isAdmin,
  };
};

// ───────────────────────────────────────────── Supabase
class SupabaseBackend {
  constructor(client) { this.sb = client; this.mode = 'live'; this._user = null; this._profile = null; }
  static async create() {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true },
    });
    const b = new SupabaseBackend(sb);
    await b._loadUser();
    sb.auth.onAuthStateChange(async () => { await b._loadUser(); b.onChange?.(); });
    if (location.search.includes('code=')) history.replaceState(null, '', location.pathname + location.hash);
    return b;
  }
  async _loadUser() {
    const { data } = await this.sb.auth.getUser();
    this._user = data.user || null;
    this._profile = null;
    if (this._user) {
      const { data: p } = await this.sb.from('profiles').select('*').eq('id', this._user.id).maybeSingle();
      this._profile = p;
    }
  }
  user() { return this._user ? toUser(this._user.id, this._user.email, this._profile) : null; }
  async signIn(email) {
    const { error } = await this.sb.auth.signInWithOtp({
      email, options: { emailRedirectTo: location.origin + location.pathname + '#/mijn' },
    });
    if (error) throw error;
    return { sent: true };
  }
  async signOut() { await this.sb.auth.signOut(); }
  async updateProfile(d) {
    const row = { display_name: d.name, phone: d.phone || null };
    if (d.company !== undefined) row.company_name = d.company || null;
    if (d.kvk !== undefined) row.kvk = d.kvk || null;
    const { error } = await this.sb.from('profiles').update(row).eq('id', this._user.id);
    if (error) throw error;
    await this._loadUser();
  }
  async becomeVerhuurder(d) {
    const { error } = await this.sb.from('profiles').update({
      display_name: d.name, phone: d.phone, company_name: d.company || null, kvk: d.kvk || null,
      role: 'verhuurder', accepted_rules_at: new Date().toISOString(),
    }).eq('id', this._user.id);
    if (error) throw error;
    await this._loadUser();
  }

  async listProperties(f = {}) {
    let q = this.sb.from('properties').select('*').eq('moderation', 'approved');
    if (f.category) q = q.eq('category', f.category);
    if (f.categories) q = q.in('category', f.categories);
    if (f.status) q = q.eq('status', f.status);
    if (f.maxPrice) q = q.lte('rent_price', f.maxPrice);
    if (f.q) q = q.or(['title', 'description', 'city', 'street', 'postcode'].map((c) => `${c}.ilike.%${f.q}%`).join(','));
    q = q.order('status', { ascending: true }).order('updated_at', { ascending: false });
    const { data, error } = await q;
    if (error) throw error;
    return this._withCounts(data);
  }
  async _withCounts(list) {
    if (!list.length) return list;
    const { data } = await this.sb.rpc('interest_counts', { ids: list.map((p) => p.id) });
    const m = Object.fromEntries((data || []).map((r) => [r.property_id, Number(r.n)]));
    return list.map((p) => ({ ...p, interest_count: m[p.id] || 0 }));
  }
  async getProperty(id) {
    const { data, error } = await this.sb.from('properties').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return data ? (await this._withCounts([data]))[0] : null;
  }
  async myProperties() {
    const { data, error } = await this.sb.from('properties').select('*').eq('owner_id', this._user.id)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return this._withCounts(data);
  }
  async saveProperty(p, newFiles = []) {
    const photos = [...(p.photos || [])];
    for (const file of newFiles) {
      const blob = await resizeImage(file);
      const path = `${this._user.id}/${crypto.randomUUID()}.jpg`;
      const { error } = await this.sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' });
      if (error) throw error;
      photos.push(this.sb.storage.from('photos').getPublicUrl(path).data.publicUrl);
    }
    const row = { ...p, photos, title: makeTitle(p) };
    ['interest_count', 'moderation', 'moderation_note', 'created_at', 'updated_at'].forEach((k) => delete row[k]);
    if (row.id) {
      const { data, error } = await this.sb.from('properties').update(row).eq('id', row.id).select().single();
      if (error) throw error;
      return data;
    }
    delete row.id;
    row.owner_id = this._user.id;
    const { data, error } = await this.sb.from('properties').insert(row).select().single();
    if (error) throw error;
    return data;
  }
  async setStatus(id, status, available_from = null) {
    const { error } = await this.sb.from('properties').update({ status, available_from }).eq('id', id);
    if (error) throw error;
  }
  async deleteProperty(id) {
    const { error } = await this.sb.from('properties').delete().eq('id', id);
    if (error) throw error;
  }

  async myInterestFor(propertyId) {
    if (!this._user) return null;
    const { data } = await this.sb.from('interests').select('*')
      .eq('property_id', propertyId).eq('user_id', this._user.id).maybeSingle();
    return data;
  }
  async addInterest(propertyId, d) {
    const { error } = await this.sb.from('interests').insert({
      property_id: propertyId, user_id: this._user.id,
      contact_name: d.name, contact_email: d.email, contact_phone: d.phone || null, message: d.message || null,
    });
    if (error) throw error;
  }
  async removeInterest(id) { const { error } = await this.sb.from('interests').delete().eq('id', id); if (error) throw error; }
  async renewInterest(id) { const { error } = await this.sb.rpc('renew_interest', { interest_id: id }); if (error) throw error; }
  async myInterests() {
    const { data, error } = await this.sb.from('interests').select('*, property:properties(*)')
      .eq('user_id', this._user.id).order('created_at', { ascending: false });
    if (error) throw error;
    return data;
  }
  async shortlist(propertyId) {
    const { data, error } = await this.sb.from('interests').select('*')
      .eq('property_id', propertyId).order('created_at', { ascending: true });
    if (error) throw error;
    return data;
  }

  async report(propertyId, reason, details) {
    const { error } = await this.sb.from('reports').insert({ property_id: propertyId, reason, details, reporter_id: this._user.id });
    if (error) throw error;
  }
  async moderationQueue() {
    const { data, error } = await this.sb.from('properties').select('*').eq('moderation', 'pending').order('updated_at');
    if (error) throw error;
    return data;
  }
  async moderate(id, moderation, note = null) {
    const { error } = await this.sb.from('properties').update({ moderation, moderation_note: note }).eq('id', id);
    if (error) throw error;
  }
  async reports() {
    const { data, error } = await this.sb.from('reports').select('*, property:properties(id,title)')
      .eq('handled', false).order('created_at', { ascending: false });
    if (error) throw error;
    return data;
  }
  async handleReport(id) { const { error } = await this.sb.from('reports').update({ handled: true }).eq('id', id); if (error) throw error; }
  async landlords() {
    const { data, error } = await this.sb.from('profiles').select('*').eq('role', 'verhuurder').order('created_at', { ascending: false });
    if (error) throw error;
    return data;
  }
}

// ───────────────────────────────────────────── Demo (zonder database)
const KEY = 'hih-demo-v5';
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
const now = () => new Date().toISOString();
const plusMonths = (n) => { const d = new Date(); d.setMonth(d.getMonth() + n); return d.toISOString(); };
const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

function seed() {
  const owner = 'demo-verhuurder';
  // Fictieve adressen: dit zijn voorbeeldpanden, geen echte woningen.
  const P = (o) => {
    const p = {
      id: uid(), owner_id: owner, city: 'Hengelo (Gld)', house_addition: null, photos: [], exterior_only: false,
      moderation: 'approved', moderation_note: null, description: '', selection_criteria: null,
      price_on_request: false, service_costs: null, vat_applicable: false, plot_m2: null, rooms: null,
      build_year: null, energy_label: null, available_from: null, features: {},
      created_at: now(), updated_at: now(), ...o,
    };
    p.title = makeTitle(p);
    return p;
  };
  const props = [
    P({ category: 'woning', subtype: 'twee_onder_een_kap', street: 'Voorbeeldstraat', house_number: '12', postcode: '7255 AA', status: 'verhuurd',
      rent_price: 1450, service_costs: 25, surface_m2: 128, plot_m2: 310, rooms: 5, build_year: 1998, energy_label: 'B',
      features: { bedrooms: 3, bathrooms: 1, floors: 3, interior: 'Kaal', outdoor: ['Tuin'], parking: ['Eigen oprit', 'Garage'], pets: 'In overleg', contract: 'Onbepaalde tijd' },
      description: 'Ruime twee-onder-een-kapwoning met diepe achtertuin op het zuiden en een vrijstaande garage. Fietsafstand tot het dorpscentrum.' }),
    P({ category: 'kantoor', subtype: 'deel_pand', street: 'Proefweg', house_number: '3', house_addition: 'A', postcode: '7255 AB', status: 'binnenkort',
      available_from: inDays(75), rent_price: 725, service_costs: 90, vat_applicable: true, surface_m2: 65, rooms: 3, build_year: 1985, energy_label: 'C',
      features: { floor: '1e verdieping', parking: ['Openbaar parkeren'], parking_spaces: 2, min_term: '1 jaar', amenities: ['Glasvezel', 'Pantry', 'Eigen sanitair', 'Eigen ingang'] },
      description: 'Lichte kantoorruimte op de eerste verdieping met drie werkkamers en een pantry.' }),
    P({ category: 'bedrijfsruimte', subtype: 'vrijstaand', street: 'Demoweg', house_number: '8', postcode: '7255 AC', status: 'verhuurd',
      rent_price: null, price_on_request: true, vat_applicable: true, surface_m2: 420, plot_m2: 1200, build_year: 2006, energy_label: 'Onbekend',
      features: { clear_height: 6.5, parking_spaces: 6, min_term: '5 jaar', amenities: ['Overheaddeur', 'Krachtstroom', 'Kantoorruimte', 'Sanitair'] } }),
    P({ category: 'appartement', subtype: 'bovenwoning', street: 'Schetsplein', house_number: '1', house_addition: '-1', postcode: '7255 AD', status: 'beschikbaar',
      available_from: inDays(14), rent_price: 995, service_costs: 40, surface_m2: 78, rooms: 3, build_year: 1960, energy_label: 'D',
      features: { bedrooms: 2, bathrooms: 1, floor: '1e verdieping', interior: 'Gestoffeerd', outdoor: ['Balkon'], parking: ['Openbaar parkeren'], pets: 'Niet toegestaan', contract: 'Onbepaalde tijd' },
      description: 'Appartement boven een winkel in het dorpscentrum, met balkon op het zuiden en een eigen berging.' }),
    P({ category: 'opslag', subtype: 'schuur', street: 'Modelakker', house_number: '20', postcode: '7255 AE', status: 'verhuurd',
      rent_price: 175, surface_m2: 60, features: { clear_height: 3.2, min_term: 'Per maand opzegbaar', amenities: ['Elektra', 'Verlichting'] },
      description: 'Droge, afsluitbare schuur op een erf in het buitengebied. Geschikt voor caravan, boot of materiaalopslag.' }),
    P({ category: 'winkel', subtype: 'zelfstandig', city: 'Zelhem', street: 'Testmarkt', house_number: '5', postcode: '7021 AA', status: 'verhuurd',
      rent_price: 1250, vat_applicable: true, surface_m2: 110, build_year: 1972, energy_label: 'C',
      features: { parking: ['Openbaar parkeren'], min_term: '5 jaar', amenities: ['Etalage', 'Opslagruimte', 'Sanitair'] } }),
    P({ category: 'kamer', subtype: 'studio', city: 'Vorden', street: 'Oefenlaan', house_number: '4', house_addition: 'B', postcode: '7251 AA', status: 'verhuurd',
      rent_price: 690, surface_m2: 32, features: { interior: 'Gemeubileerd', outdoor: ['Terras'], pets: 'Niet toegestaan', contract: 'Onbepaalde tijd', floor: 'Begane grond' },
      description: 'Zelfstandige studio in een verbouwde boerderij, met eigen keuken, badkamer en terras.' }),
  ];
  const names = ['Sanne', 'Mark', 'Fatima', 'Joris', 'Eva', 'Tim', 'Lotte', 'Bas', 'Noor', 'Daan', 'Iris', 'Ruben'];
  const counts = [9, 4, 2, 1, 6, 3, 11];
  const interests = [];
  props.forEach((p, i) => {
    for (let k = 0; k < counts[i]; k++) {
      const n = names[(i * 3 + k) % names.length];
      interests.push({
        id: uid(), property_id: p.id, user_id: `demo-huurder-${i}-${k}`, contact_name: `${n} (voorbeeld)`,
        contact_email: `${n.toLowerCase()}@voorbeeld.nl`, contact_phone: '', message: 'Voorbeeldaanmelding.',
        created_at: new Date(Date.now() - (counts[i] - k) * 6 * 864e5).toISOString(), expires_at: plusMonths(6),
      });
    }
  });
  return { users: {}, session: null, properties: props, interests, reports: [] };
}

class DemoBackend {
  constructor() {
    this.mode = 'demo';
    try { this.db = JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { this.db = seed(); }
    this._save();
  }
  _save() { try { localStorage.setItem(KEY, JSON.stringify(this.db)); } catch (e) { console.warn('Demo-opslag vol', e); } }
  reset() { this.db = seed(); this._save(); }
  _count(id) { const t = now(); return this.db.interests.filter((i) => i.property_id === id && i.expires_at > t).length; }
  _c(p) { return p && { ...p, interest_count: this._count(p.id) }; }
  user() {
    const u = this.db.session && this.db.users[this.db.session];
    return u ? toUser(u.id, u.email, u) : null;
  }
  // demoRole: 'huurder' | 'verhuurder' | 'admin' — alleen in de demo kies je zelf je rol
  async signIn(email, demoRole = 'huurder') {
    email = email.trim().toLowerCase();
    let u = Object.values(this.db.users).find((x) => x.email === email);
    if (!u) { u = { id: uid(), email, display_name: email.split('@')[0], phone: '', role: 'huurder', is_admin: false }; this.db.users[u.id] = u; }
    if (demoRole === 'admin') u.is_admin = true;
    if (demoRole === 'verhuurder' && u.role !== 'verhuurder') { u.role = 'verhuurder'; u.phone = u.phone || '06-00000000'; }
    this.db.session = u.id; this._save();
    return { sent: false };
  }
  async signOut() { this.db.session = null; this._save(); }
  async updateProfile(d) {
    const u = this.db.users[this.db.session];
    Object.assign(u, { display_name: d.name, phone: d.phone });
    if (d.company !== undefined) u.company_name = d.company;
    if (d.kvk !== undefined) u.kvk = d.kvk;
    this._save();
  }
  async becomeVerhuurder(d) {
    Object.assign(this.db.users[this.db.session], {
      display_name: d.name, phone: d.phone, company_name: d.company, kvk: d.kvk, role: 'verhuurder', accepted_rules_at: now(),
    });
    this._save();
  }

  async listProperties(f = {}) {
    const order = { beschikbaar: 0, binnenkort: 1, verhuurd: 2 };
    const q = (f.q || '').toLowerCase();
    return this.db.properties
      .filter((p) => p.moderation === 'approved')
      .filter((p) => !f.category || p.category === f.category)
      .filter((p) => !f.categories || f.categories.includes(p.category))
      .filter((p) => !f.status || p.status === f.status)
      .filter((p) => !f.maxPrice || (p.rent_price != null && p.rent_price <= f.maxPrice))
      .filter((p) => !q || [p.title, p.description, p.city, p.street, p.postcode].join(' ').toLowerCase().includes(q))
      .sort((a, b) => order[a.status] - order[b.status] || b.updated_at.localeCompare(a.updated_at))
      .map((p) => this._c(p));
  }
  async getProperty(id) {
    const p = this.db.properties.find((x) => x.id === id);
    const u = this.user();
    if (!p || (p.moderation !== 'approved' && p.owner_id !== u?.id && !u?.isAdmin)) return null;
    return this._c(p);
  }
  async myProperties() { const u = this.user(); return this.db.properties.filter((p) => p.owner_id === u.id).map((p) => this._c(p)); }
  async saveProperty(p, newFiles = []) {
    const u = this.user();
    if (!u?.isVerhuurder) throw new Error('Alleen verhuurders kunnen panden plaatsen.');
    const photos = [...(p.photos || [])];
    for (const f of newFiles) {
      const blob = await resizeImage(f, 900, 0.7);
      photos.push(await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); }));
    }
    const title = makeTitle(p);
    if (p.id) {
      const old = this.db.properties.find((x) => x.id === p.id);
      const changed = ['description', 'category', 'subtype', 'street', 'house_number'].some((k) => (old[k] || '') !== (p[k] || ''))
        || JSON.stringify(old.photos) !== JSON.stringify(photos);
      Object.assign(old, { ...p, photos, title, owner_id: old.owner_id, updated_at: now(), moderation: changed && !u.isAdmin ? 'pending' : old.moderation });
      delete old.interest_count;
      this._save(); return old;
    }
    const row = { ...p, photos, title, id: uid(), owner_id: u.id, moderation: u.isAdmin ? 'approved' : 'pending', created_at: now(), updated_at: now() };
    this.db.properties.push(row); this._save(); return row;
  }
  async setStatus(id, status, available_from = null) {
    Object.assign(this.db.properties.find((x) => x.id === id), { status, available_from, updated_at: now() }); this._save();
  }
  async deleteProperty(id) {
    this.db.properties = this.db.properties.filter((x) => x.id !== id);
    this.db.interests = this.db.interests.filter((x) => x.property_id !== id); this._save();
  }

  async myInterestFor(pid) { const u = this.user(); return u && this.db.interests.find((i) => i.property_id === pid && i.user_id === u.id); }
  async addInterest(pid, d) {
    const u = this.user();
    if (this.db.interests.some((i) => i.property_id === pid && i.user_id === u.id)) throw new Error('Je staat al op deze shortlist.');
    this.db.interests.push({ id: uid(), property_id: pid, user_id: u.id, contact_name: d.name, contact_email: d.email,
      contact_phone: d.phone || '', message: d.message || '', created_at: now(), expires_at: plusMonths(6) });
    this._save();
  }
  async removeInterest(id) { this.db.interests = this.db.interests.filter((i) => i.id !== id); this._save(); }
  async renewInterest(id) { this.db.interests.find((i) => i.id === id).expires_at = plusMonths(6); this._save(); }
  async myInterests() {
    const u = this.user();
    return this.db.interests.filter((i) => i.user_id === u.id)
      .map((i) => ({ ...i, property: this.db.properties.find((p) => p.id === i.property_id) }));
  }
  async shortlist(pid) { return this.db.interests.filter((i) => i.property_id === pid).sort((a, b) => a.created_at.localeCompare(b.created_at)); }
  async report(pid, reason, details) { this.db.reports.push({ id: uid(), property_id: pid, reason, details, handled: false, created_at: now() }); this._save(); }
  async moderationQueue() { return this.db.properties.filter((p) => p.moderation === 'pending'); }
  async moderate(id, moderation, note = null) { Object.assign(this.db.properties.find((p) => p.id === id), { moderation, moderation_note: note }); this._save(); }
  async reports() {
    return this.db.reports.filter((r) => !r.handled).map((r) => ({ ...r, property: this.db.properties.find((p) => p.id === r.property_id) }));
  }
  async handleReport(id) { this.db.reports.find((r) => r.id === id).handled = true; this._save(); }
  async landlords() { return Object.values(this.db.users).filter((u) => u.role === 'verhuurder'); }
}

export async function createBackend() {
  if (SUPABASE_URL && SUPABASE_ANON_KEY) return SupabaseBackend.create();
  return new DemoBackend();
}
