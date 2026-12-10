import { createBackend, REPORT_REASONS } from './data.js?v=202612101945';
import {
  CATEGORIES, HOUSING, SUBTYPES, STATUSES, fieldsFor, fieldLabel, fieldOptions,
  subtypeLabel, addressLine, makeTitle, normalizePostcode, getVal,
} from './fields.js?v=202612101945';
import { SITE_NAME, DEFAULT_CITY } from './config.js?v=202612101945';

const app = document.getElementById('app');
let api;

// ───────────────────────────────────────────── hulpjes
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const euro = (n) => (n == null || n === '' ? null : new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n));
const datum = (d) => (d ? new Date(d).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const $ = (sel, root = document) => root.querySelector(sel);
const go = (h) => { location.hash = h; };

function toast(msg, kind = 'ok') {
  const t = document.createElement('div');
  t.className = `toast ${kind}`; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 3500);
}

function statusBadge(p) {
  const label = p.status === 'binnenkort' && p.available_from
    ? `Vrij per ${new Date(p.available_from).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })}`
    : STATUSES[p.status];
  return `<span class="status s-${p.status}">${esc(label)}</span>`;
}
function moderationBadge(p) {
  if (p.moderation === 'approved') return '';
  const m = { pending: ['In afwachting van goedkeuring', 'mod-pending'], rejected: ['Afgewezen', 'mod-rejected'] }[p.moderation];
  return `<span class="badge ${m[1]}">${m[0]}</span>`;
}
function priceText(p) {
  if (p.price_on_request || p.rent_price == null) return 'Prijs op aanvraag';
  const extra = [p.vat_applicable ? 'excl. btw' : '', p.service_costs ? `+ ${euro(p.service_costs)} servicekosten` : ''].filter(Boolean).join(', ');
  return `${euro(p.rent_price)} per maand${extra ? ` (${extra})` : ''}`;
}
const postcodeCity = (p) => [p.postcode, p.city].filter(Boolean).join(' ');

// Illustratie per categorie als er geen foto is
const ICONS = {
  woning: '<path d="M20 58 L60 24 L100 58 V96 H20 Z" /><rect x="50" y="70" width="20" height="26"/><rect x="30" y="64" width="14" height="12"/><rect x="76" y="64" width="14" height="12"/>',
  appartement: '<rect x="32" y="20" width="56" height="76"/>' + [0, 1, 2, 3].map((r) => [0, 1, 2].map((c) => `<rect x="${40 + c * 15}" y="${28 + r * 15}" width="9" height="9"/>`).join('')).join(''),
  kamer: '<rect x="24" y="36" width="72" height="56"/><rect x="34" y="62" width="34" height="14" rx="3"/><rect x="74" y="48" width="12" height="18"/>',
  kantoor: '<rect x="22" y="30" width="76" height="66"/>' + [0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => `<rect x="${29 + c * 17}" y="${38 + r * 17}" width="12" height="10"/>`).join('')).join(''),
  bedrijfsruimte: '<path d="M14 96 V52 L44 40 V52 L74 40 V52 L106 40 V96 Z"/><rect x="50" y="66" width="28" height="30"/>',
  winkel: '<rect x="22" y="44" width="76" height="52"/><path d="M18 44 L26 26 H94 L102 44 Z"/><rect x="30" y="56" width="34" height="26"/><rect x="72" y="56" width="18" height="40"/>',
  opslag: '<rect x="22" y="40" width="76" height="56"/>' + [0, 1, 2, 3, 4].map((r) => `<line x1="30" x2="90" y1="${52 + r * 8}" y2="${52 + r * 8}"/>`).join(''),
  overig: '<rect x="30" y="30" width="60" height="60" rx="6"/><circle cx="60" cy="60" r="12"/>',
};
const placeholder = (cat) => `<svg class="ph" viewBox="0 0 120 120" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round">${ICONS[cat] || ICONS.overig}</g></svg>`;
const cover = (p) => (p.photos?.length ? `<img src="${esc(p.photos[0])}" alt="" loading="lazy">` : placeholder(p.category));

function icon(name) {
  const paths = {
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>',
  };
  return `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
}

function card(p) {
  const facts = [
    p.surface_m2 && `${p.surface_m2} m²`,
    p.plot_m2 && `perceel ${p.plot_m2} m²`,
    p.rooms && HOUSING.includes(p.category) && `${p.rooms} ${p.rooms === 1 ? 'kamer' : 'kamers'}`,
    p.energy_label && p.energy_label !== 'Onbekend' && `label ${p.energy_label}`,
  ].filter(Boolean);
  const n = p.interest_count || 0;
  return `<a class="card" href="#/pand/${p.id}">
    <div class="card-img">${cover(p)}${statusBadge(p)}</div>
    <div class="card-body">
      <div class="card-type">${esc(subtypeLabel(p))}</div>
      <h3>${esc(addressLine(p))}</h3>
      <div class="card-loc">${esc(postcodeCity(p))}</div>
      <div class="card-price">${p.price_on_request || p.rent_price == null ? '<small>Prijs op aanvraag</small>' : `${euro(p.rent_price)} <small>per maand${p.vat_applicable ? ', excl. btw' : ''}</small>`}</div>
      <div class="card-facts">${facts.map((f) => `<span>${esc(f)}</span>`).join('')}</div>
      <div class="card-sl">${n ? `${n} ${n === 1 ? 'persoon' : 'mensen'} op de shortlist` : 'Nog niemand op de shortlist'}</div>
    </div>
  </a>`;
}

// Niet ingelogd → naar inloggen, en daarna terug. intent 'verhuurder' als iemand wil aanbieden.
function needLogin(next, intent) {
  if (api.user()) return false;
  sessionStorage.setItem('hih-next', next || location.hash);
  if (intent) sessionStorage.setItem('hih-intent', intent);
  go('#/inloggen');
  return true;
}
function needVerhuurder(next) {
  if (needLogin(next)) return true;
  if (api.user().isVerhuurder) return false;
  sessionStorage.setItem('hih-next', next);
  go('#/verhuurder');
  return true;
}
// Twee knoppen voor wie niet is ingelogd
function authButtons(next, role) {
  return `<div class="auth-buttons">
    <a class="btn primary" href="#/registreren${role ? '?rol=' + role : ''}" data-next="${esc(next)}">Account maken</a>
    <a class="btn" href="#/inloggen" data-next="${esc(next)}">Inloggen</a>
  </div>`;
}
function bindAuthButtons(root = app) {
  root.querySelectorAll('[data-next]').forEach((a) => a.addEventListener('click', () => sessionStorage.setItem('hih-next', a.dataset.next)));
}
function afterLogin() {
  const intent = sessionStorage.getItem('hih-intent');
  const next = sessionStorage.getItem('hih-next') || '#/mijn';
  sessionStorage.removeItem('hih-intent');
  if (intent === 'verhuurder' && !api.user().isVerhuurder) {
    sessionStorage.setItem('hih-next', next.includes('aanbieden') ? next : '#/aanbieden');
    go('#/verhuurder');
    return;
  }
  sessionStorage.removeItem('hih-next');
  go(next);
}
const noAccess = (msg = 'Geen toegang') => { app.innerHTML = `<div class="wrap page"><h1>${msg}</h1><p><a href="#/">Terug naar het aanbod</a></p></div>`; };

// ───────────────────────────────────────────── pagina's
const views = {};
const GROUPS = { '': 'Alles', wonen: 'Wonen', bedrijf: 'Bedrijfsmatig' };

views.home = async (params) => {
  const f = Object.fromEntries(params);
  const all = await api.listProperties({});
  const totalInterest = all.reduce((n, p) => n + (p.interest_count || 0), 0);
  const link = (over) => {
    const q = new URLSearchParams({ ...f, ...over });
    [...q.keys()].forEach((k) => { if (!q.get(k)) q.delete(k); });
    return '#/' + (q.toString() ? '?' + q : '');
  };
  const catOptions = Object.entries(CATEGORIES).filter(([k]) => !f.group || (f.group === 'wonen') === HOUSING.includes(k));
  app.innerHTML = `
  <section class="hero">
    <div class="wrap hero-inner">
      <h1>Huurpanden in Hengelo en omgeving</h1>
      <p class="lead">Ook panden die nu verhuurd zijn. Zet je op de shortlist en hoor het als eerste wanneer het vrijkomt.</p>
      <form class="search" id="search">
        <nav class="seg">${Object.entries(GROUPS).map(([k, v]) => `<a href="${link({ group: k, category: '' })}" class="${(f.group || '') === k ? 'on' : ''}">${v}</a>`).join('')}</nav>
        <div class="search-row">
          <input type="search" name="q" placeholder="Plaats, straat, postcode of trefwoord" value="${esc(f.q || '')}" aria-label="Zoeken">
          <button class="btn primary">Zoeken</button>
        </div>
      </form>
      ${all.length ? `<div class="stats"><span><b>${all.length}</b> ${all.length === 1 ? 'pand' : 'panden'}</span><span><b>${totalInterest}</b> mensen op een shortlist</span></div>` : ''}
    </div>
  </section>
  <section class="wrap">
    <div class="how">
      <div><span>1</span><section><h3>Panden blijven staan</h3><p>Ook als ze verhuurd zijn. Je ziet wat er te huur is én wat er bezet is.</p></section></div>
      <div><span>2</span><section><h3>Zet je op de shortlist</h3><p>Meld je aan voor het pand dat je wilt. Gratis, en zes maanden geldig.</p></section></div>
      <div><span>3</span><section><h3>Als eerste benaderd</h3><p>Wordt de huur opgezegd, dan neemt de verhuurder eerst contact op met de shortlist.</p></section></div>
    </div>
    <div class="toolbar" id="aanbod">
      <h2>Aanbod <small id="count"></small></h2>
      <div class="filters">
        <select id="f-cat" aria-label="Categorie"><option value="">Alle categorieën</option>
          ${catOptions.map(([k, v]) => `<option value="${k}" ${f.category === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
        <select id="f-status" aria-label="Status"><option value="">Elke status</option>
          ${Object.entries(STATUSES).map(([k, v]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
        <select id="f-price" aria-label="Maximale huur"><option value="">Elke prijs</option>
          ${[500, 750, 1000, 1500, 2000, 3000].map((n) => `<option value="${n}" ${String(f.maxPrice) === String(n) ? 'selected' : ''}>Tot ${euro(n)}</option>`).join('')}</select>
      </div>
    </div>
    <div id="results" class="grid"></div>
  </section>`;
  $('#search').addEventListener('submit', (e) => { e.preventDefault(); go(link({ q: new FormData(e.target).get('q') })); });
  $('#f-cat').addEventListener('change', (e) => go(link({ category: e.target.value })));
  $('#f-status').addEventListener('change', (e) => go(link({ status: e.target.value })));
  $('#f-price').addEventListener('change', (e) => go(link({ maxPrice: e.target.value })));
  const clean = { ...f };
  if (clean.q) clean.q = clean.q.replace(/[,()%*]/g, ' ').trim();
  if (clean.maxPrice) clean.maxPrice = Number(clean.maxPrice);
  if (clean.group) clean.categories = Object.keys(CATEGORIES).filter((k) => (clean.group === 'wonen') === HOUSING.includes(k));
  delete clean.group;
  const list = Object.keys(clean).length ? await api.listProperties(clean) : all;
  $('#count').textContent = `${list.length} ${list.length === 1 ? 'pand' : 'panden'}`;
  $('#results').innerHTML = list.length ? list.map(card).join('')
    : all.length ? `<div class="empty">Geen panden gevonden. <a href="#/">Wis de filters</a></div>`
      : `<div class="empty"><strong>Nog geen panden.</strong><br>Verhuur je zelf iets in Hengelo of omgeving? <a href="#/aanbieden">Zet je pand er als eerste op.</a></div>`;
};

views.pand = async (params, id) => {
  const p = await api.getProperty(id);
  if (!p) return noAccess('Pand niet gevonden');
  const u = api.user();
  const mine = u && (u.id === p.owner_id);
  const myInt = !mine && u ? await api.myInterestFor(p.id) : null;
  const facts = [
    ['Type', subtypeLabel(p)],
    ['Huurprijs', priceText(p)],
    ['Beschikbaar vanaf', p.status !== 'verhuurd' && p.available_from ? datum(p.available_from) : null],
    ...fieldsFor(p.category).map((f) => {
      const v = getVal(p, f);
      if (v == null || v === '' || (Array.isArray(v) && !v.length)) return [null, null];
      return [fieldLabel(f, p.category), Array.isArray(v) ? v.join(', ') : `${String(v).replace('.', ',')}${f.unit ? ' ' + f.unit : ''}`];
    }),
  ].filter(([k, v]) => k && v);

  let side;
  if (mine) {
    side = `<div class="panel">
      <h3>Jouw pand</h3>
      <div class="count-big"><b>${p.interest_count}</b> ${p.interest_count === 1 ? 'persoon staat' : 'mensen staan'} op de shortlist</div>
      <a class="btn primary block" href="#/shortlist/${p.id}">Shortlist bekijken</a>
      <a class="btn block" href="#/bewerk/${p.id}">Bewerken</a>
    </div>`;
  } else if (myInt) {
    side = `<div class="panel ok">
      <h3>${icon('bell')} Je staat op de shortlist</h3>
      <p>Aangemeld op ${datum(myInt.created_at)}. Geldig tot ${datum(myInt.expires_at)}.</p>
      <button class="btn block" id="withdraw">Afmelden</button>
    </div>`;
  } else {
    const intro = p.status === 'verhuurd'
      ? 'Dit pand is nu verhuurd. Zet je op de shortlist: komt het vrij, dan neemt de verhuurder eerst contact op met de shortlist.'
      : p.status === 'binnenkort'
        ? `De huur is opgezegd. Het pand is beschikbaar vanaf ${datum(p.available_from)}. Meld je nu aan.`
        : 'Dit pand is nu beschikbaar. Meld je aan, dan neemt de verhuurder contact met je op.';
    side = `<div class="panel">
      <h3>${p.status === 'verhuurd' ? 'Zet je op de shortlist' : 'Interesse tonen'}</h3>
      <p class="muted">${intro}</p>
      <div class="count-big">${p.interest_count ? `<b>${p.interest_count}</b> ${p.interest_count === 1 ? 'persoon staat' : 'mensen staan'} al op de shortlist` : 'Nog niemand op de shortlist. Wees de eerste.'}</div>
      ${u ? `<form id="interest" class="stack">
          <label>Naam<input name="name" required minlength="2" value="${esc(u.name || '')}"></label>
          <label>E-mail<input name="email" type="email" required value="${esc(u.email)}"></label>
          <label>Telefoon <span class="muted">(optioneel)</span><input name="phone" value="${esc(u.phone || '')}"></label>
          <label>Korte toelichting <span class="muted">(optioneel)</span>
            <textarea name="message" rows="3" maxlength="1000" placeholder="Bijv. wat je zoekt en per wanneer"></textarea></label>
          <p class="fine">Alleen de verhuurder van dit pand ziet je gegevens. Je aanmelding is 6 maanden geldig en kun je altijd intrekken.</p>
          <button class="btn primary block">${p.status === 'verhuurd' ? 'Zet mij op de shortlist' : 'Ik heb interesse'}</button>
        </form>`
        : `<p class="fine">Log in of maak een gratis account om je aan te melden.</p>${authButtons(`#/pand/${p.id}`)}`}
    </div>`;
  }

  app.innerHTML = `<div class="wrap page detail">
    <a href="#/" class="back">← Terug naar het aanbod</a>
    <div class="detail-grid">
      <div>
        <div class="gallery">${p.photos?.length ? p.photos.map((s) => `<img src="${esc(s)}" alt="">`).join('') : `<div class="ph-wrap">${placeholder(p.category)}</div>`}</div>
        <div class="title-row">${statusBadge(p)} ${moderationBadge(p)}</div>
        <p class="type">${esc(subtypeLabel(p))}</p>
        <h1>${esc(addressLine(p))}</h1>
        <p class="loc">${esc(postcodeCity(p))}</p>
        <dl class="facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        ${p.description ? `<h2>Omschrijving</h2><p class="pre">${esc(p.description)}</p>` : ''}
        ${HOUSING.includes(p.category) && p.selection_criteria ? `<h2>Selectiecriteria</h2><p class="pre">${esc(p.selection_criteria)}</p>` : ''}
        ${!mine ? `<p><button class="linkbtn" id="report">${icon('flag')} Dit pand melden</button></p>` : ''}
      </div>
      <aside>${side}</aside>
    </div>
  </div>`;

  bindAuthButtons();
  $('#interest')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api.addInterest(p.id, Object.fromEntries(new FormData(e.target))); toast('Je staat op de shortlist.'); render(); }
    catch (err) { toast(err.message, 'err'); }
  });
  $('#withdraw')?.addEventListener('click', async () => {
    if (!confirm('Weet je zeker dat je je afmeldt voor dit pand?')) return;
    await api.removeInterest(myInt.id); toast('Afgemeld.'); render();
  });
  $('#report')?.addEventListener('click', () => { if (!needLogin(`#/pand/${p.id}`)) reportDialog(p); });
};

function reportDialog(p) {
  const d = document.createElement('dialog');
  d.innerHTML = `<form method="dialog" class="stack">
    <h3>Pand melden</h3>
    <label>Reden<select name="reason">${Object.entries(REPORT_REASONS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
    <label>Toelichting<textarea name="details" rows="3" maxlength="1000"></textarea></label>
    <div class="row"><button value="cancel" class="btn">Annuleren</button><button value="ok" class="btn primary">Melding versturen</button></div>
  </form>`;
  document.body.appendChild(d);
  d.showModal();
  d.addEventListener('close', async () => {
    if (d.returnValue === 'ok') {
      const fd = new FormData($('form', d));
      try { await api.report(p.id, fd.get('reason'), fd.get('details')); toast('Melding verstuurd. We kijken ernaar.'); }
      catch (err) { toast(err.message, 'err'); }
    }
    d.remove();
  });
}

views.inloggen = async () => {
  if (api.user()) { afterLogin(); return; }
  app.innerHTML = `<div class="wrap page auth">
    <h1>Inloggen</h1>
    <form id="login" class="stack">
      <label>E-mailadres<input type="email" name="email" required autocomplete="email"></label>
      <label>Wachtwoord<input type="password" name="password" required autocomplete="current-password"></label>
      <button class="btn primary">Inloggen</button>
    </form>
    <p class="auth-links"><a href="#/wachtwoord-vergeten">Wachtwoord vergeten?</a></p>
    <p class="auth-switch">Nog geen account? <a href="#/registreren">Account maken</a></p>
  </div>`;
  $('#login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = e.target.querySelector('button'); btn.disabled = true;
    try { await api.signIn(fd.get('email').trim(), fd.get('password')); renderNav(); afterLogin(); }
    catch (err) { toast(err.message, 'err'); btn.disabled = false; }
  });
};

views.registreren = async (params) => {
  if (api.user()) { afterLogin(); return; }
  const role = params.get('rol') === 'verhuurder' ? 'verhuurder' : 'huurder';
  app.innerHTML = `<div class="wrap page auth">
    <h1>Account maken</h1>
    <form id="signup" class="stack">
      <div class="choice" role="radiogroup" aria-label="Wat wil je doen?">
        <label class="opt"><input type="radio" name="role" value="huurder" ${role === 'huurder' ? 'checked' : ''}>
          <span><strong>Ik zoek een pand</strong><small>Reageren op panden en je op shortlists zetten.</small></span></label>
        <label class="opt"><input type="radio" name="role" value="verhuurder" ${role === 'verhuurder' ? 'checked' : ''}>
          <span><strong>Ik verhuur panden</strong><small>Panden plaatsen en shortlists beheren. Zelf reageren kan ook.</small></span></label>
      </div>
      <label>Voor- en achternaam<input name="name" required minlength="2" autocomplete="name"></label>
      <label>E-mailadres<input type="email" name="email" required autocomplete="email"></label>
      <div class="two">
        <label>Wachtwoord <span class="muted">(min. 8 tekens)</span><input type="password" name="password" required minlength="8" autocomplete="new-password"></label>
        <label>Herhaal wachtwoord<input type="password" name="password2" required minlength="8" autocomplete="new-password"></label>
      </div>
      <label>Telefoonnummer <span class="muted" id="phoneHint">(optioneel)</span><input name="phone" autocomplete="tel"></label>
      <div id="landlordFields" class="stack">
        <div class="two">
          <label>Bedrijfsnaam <span class="muted">(optioneel)</span><input name="company" autocomplete="organization"></label>
          <label>KvK-nummer <span class="muted">(optioneel)</span><input name="kvk" inputmode="numeric" pattern="[0-9]{8}" title="8 cijfers"></label>
        </div>
        <label class="check"><input type="checkbox" name="rules"> <span>Ik verhuur alleen panden waarvan ik eigenaar of gemachtigd beheerder ben, en houd me aan de <a href="#/voorwaarden" target="_blank">huisregels</a>.</span></label>
      </div>
      <label class="check"><input type="checkbox" required> <span>Ik ga akkoord met de <a href="#/voorwaarden" target="_blank">voorwaarden</a> en de <a href="#/privacy" target="_blank">privacyverklaring</a>.</span></label>
      <button class="btn primary">Account maken</button>
    </form>
    <p class="auth-switch">Heb je al een account? <a href="#/inloggen">Inloggen</a></p>
  </div>`;
  const form = $('#signup');
  const sync = () => {
    const landlord = form.role.value === 'verhuurder';
    $('#landlordFields').style.display = landlord ? '' : 'none';
    form.phone.required = landlord;
    form.rules.required = landlord;
    $('#phoneHint').textContent = landlord ? '' : '(optioneel)';
  };
  form.querySelectorAll('input[name=role]').forEach((r) => r.addEventListener('change', sync));
  sync();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(form));
    if (fd.password !== fd.password2) { toast('De wachtwoorden zijn niet gelijk.', 'err'); form.password2.focus(); return; }
    const btn = form.querySelector('button'); btn.disabled = true; btn.textContent = 'Bezig…';
    try {
      const r = await api.signUp({ ...fd, email: fd.email.trim(), name: fd.name.trim() });
      if (r.needsConfirm) {
        app.innerHTML = `<div class="wrap page auth"><h1>Bevestig je e-mailadres</h1>
          <p>We hebben een mail gestuurd naar <strong>${esc(fd.email)}</strong>. Klik op de link in die mail om je account te activeren. Daarna kun je inloggen.</p>
          <p><a class="btn" href="#/inloggen">Naar inloggen</a></p></div>`;
        return;
      }
      toast('Je account is aangemaakt.');
      renderNav();
      if (fd.role === 'verhuurder' && !sessionStorage.getItem('hih-next')) sessionStorage.setItem('hih-next', '#/aanbieden');
      afterLogin();
    } catch (err) { toast(err.message, 'err'); btn.disabled = false; btn.textContent = 'Account maken'; }
  });
};

views['wachtwoord-vergeten'] = async () => {
  app.innerHTML = `<div class="wrap page auth">
    <h1>Wachtwoord vergeten</h1>
    <p class="muted">Vul je e-mailadres in. Je krijgt een mail met een link om een nieuw wachtwoord te kiezen.</p>
    <form id="forgot" class="stack">
      <label>E-mailadres<input type="email" name="email" required autocomplete="email"></label>
      <button class="btn primary">Stuur link</button>
    </form>
    <p class="auth-switch"><a href="#/inloggen">Terug naar inloggen</a></p>
  </div>`;
  $('#forgot').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api.resetPassword(new FormData(e.target).get('email').trim());
      e.target.outerHTML = '<div class="panel ok"><p>Als er een account bij dit e-mailadres hoort, staat er nu een mail voor je klaar.</p></div>';
    } catch (err) { toast(err.message, 'err'); }
  });
};

views['nieuw-wachtwoord'] = async () => {
  if (!api.user()) return noAccess('Deze link is verlopen');
  app.innerHTML = `<div class="wrap page auth">
    <h1>Nieuw wachtwoord</h1>
    <form id="newpw" class="stack">
      <label>Nieuw wachtwoord <span class="muted">(min. 8 tekens)</span><input type="password" name="password" required minlength="8" autocomplete="new-password"></label>
      <label>Herhaal wachtwoord<input type="password" name="password2" required minlength="8" autocomplete="new-password"></label>
      <button class="btn primary">Wachtwoord opslaan</button>
    </form>
  </div>`;
  $('#newpw').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    if (fd.password !== fd.password2) { toast('De wachtwoorden zijn niet gelijk.', 'err'); return; }
    try { await api.updatePassword(fd.password); toast('Wachtwoord opgeslagen.'); go('#/mijn'); }
    catch (err) { toast(err.message, 'err'); }
  });
};

views.verhuurder = async () => {
  if (!api.user()) { go('#/aanbieden'); return; }
  const u = api.user();
  if (u.isVerhuurder) {
    app.innerHTML = `<div class="wrap page narrow"><h1>Je bent verhuurder</h1><p>Je kunt panden plaatsen.</p><p><a class="btn primary" href="#/aanbieden">Pand aanbieden</a></p></div>`;
    return;
  }
  app.innerHTML = `<div class="wrap page narrow">
    <h1>Verhuurder worden</h1>
    <p class="muted">Om panden te plaatsen hebben we wat extra gegevens nodig. Zo weten huurders, en wij, met wie ze te maken hebben.
    Je account en de shortlists waar je op staat blijven gewoon bestaan.</p>
    <form id="become" class="stack">
      <label>Naam<input name="name" required minlength="2" value="${esc(u.name)}" autocomplete="name"></label>
      <label>Bedrijfsnaam <span class="muted">(optioneel)</span><input name="company" value="${esc(u.company)}" autocomplete="organization"></label>
      <div class="two">
        <label>Telefoonnummer<input name="phone" required value="${esc(u.phone)}" autocomplete="tel"></label>
        <label>KvK-nummer <span class="muted">(optioneel)</span><input name="kvk" inputmode="numeric" pattern="[0-9]{8}" title="8 cijfers" value="${esc(u.kvk)}"></label>
      </div>
      <label class="check"><input type="checkbox" required> <span>Ik verhuur alleen panden waarvan ik eigenaar of gemachtigd beheerder ben, en houd me aan de <a href="#/voorwaarden" target="_blank">huisregels</a>.</span></label>
      <div><button class="btn primary">Verhuurder worden</button></div>
    </form>
  </div>`;
  $('#become').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api.becomeVerhuurder(Object.fromEntries(new FormData(e.target)));
      toast('Je bent nu verhuurder.');
      const next = sessionStorage.getItem('hih-next') || '#/aanbieden';
      sessionStorage.removeItem('hih-next');
      go(next);
    } catch (err) { toast(err.message, 'err'); }
  });
};

views.mijn = async (params) => {
  if (needLogin('#/mijn')) return;
  const u = api.user();
  const tab = params.get('tab') || (u.isVerhuurder ? 'panden' : 'shortlists');
  const tabs = [u.isVerhuurder && ['panden', 'Mijn panden'], ['shortlists', 'Mijn shortlists'], ['profiel', 'Profiel']].filter(Boolean);
  const roleName = u.isAdmin ? 'Beheerder' : u.isVerhuurder ? 'Verhuurder' : 'Huurder';
  app.innerHTML = `<div class="wrap page">
    <div class="dash-head">
      <div><h1>Mijn account</h1><p class="muted">${esc(u.email)} <span class="badge role">${roleName}</span></p></div>
      ${u.isVerhuurder ? '<a class="btn primary" href="#/aanbieden">Pand aanbieden</a>' : ''}
    </div>
    <nav class="tabs">${tabs.map(([k, v]) => `<a href="#/mijn?tab=${k}" class="${tab === k ? 'on' : ''}">${v}</a>`).join('')}</nav>
    <div id="tab"></div>
  </div>`;
  const el = $('#tab');

  if (tab === 'panden' && u.isVerhuurder) {
    const list = await api.myProperties();
    el.innerHTML = list.length ? `<div class="rows">${list.map((p) => `
      <div class="rowcard">
        <div class="thumb">${cover(p)}</div>
        <div class="grow">
          <div class="title-row">${statusBadge(p)} ${moderationBadge(p)}</div>
          <a href="#/pand/${p.id}" class="h">${esc(p.title)}</a>
          ${p.moderation === 'rejected' && p.moderation_note ? `<div class="fine err">Reden: ${esc(p.moderation_note)}</div>` : ''}
          <div class="muted">${p.interest_count} op de shortlist</div>
        </div>
        <div class="actions">
          <select data-status="${p.id}" aria-label="Status">
            ${Object.entries(STATUSES).map(([k, v]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
          <a class="btn small" href="#/shortlist/${p.id}">Shortlist</a>
          <a class="btn small" href="#/bewerk/${p.id}">Bewerken</a>
        </div>
      </div>`).join('')}</div>`
      : `<div class="empty">Je hebt nog geen panden. <a href="#/aanbieden">Bied je eerste pand aan</a>, ook als het nu verhuurd is.</div>`;
    el.querySelectorAll('[data-status]').forEach((s) => s.addEventListener('change', async () => {
      const pid = s.dataset.status;
      let from = null;
      if (s.value !== 'verhuurd') {
        from = prompt('Beschikbaar vanaf (JJJJ-MM-DD)?', new Date().toISOString().slice(0, 10));
        if (from === null) { render(); return; }
      }
      await api.setStatus(pid, s.value, from || null);
      toast(s.value === 'binnenkort' ? 'Status bijgewerkt. Benader nu je shortlist.' : 'Status bijgewerkt.');
      if (s.value === 'binnenkort') go(`#/shortlist/${pid}`); else render();
    }));
  }

  if (tab === 'shortlists') {
    const list = await api.myInterests();
    const t = new Date().toISOString();
    el.innerHTML = list.length ? `<div class="rows">${list.map((i) => `
      <div class="rowcard">
        <div class="thumb">${i.property ? cover(i.property) : ''}</div>
        <div class="grow">
          ${i.property ? `<div class="title-row">${statusBadge(i.property)}</div><a class="h" href="#/pand/${i.property_id}">${esc(i.property.title)}</a>` : '<span class="muted">Pand verwijderd</span>'}
          <div class="muted">${icon('clock')} ${i.expires_at < t ? '<span class="err">Verlopen</span>' : `Geldig tot ${datum(i.expires_at)}`}</div>
        </div>
        <div class="actions">
          <button class="btn small" data-renew="${i.id}">Verlengen</button>
          <button class="btn small" data-del="${i.id}">Afmelden</button>
        </div>
      </div>`).join('')}</div>`
      : `<div class="empty">Je staat nog op geen enkele shortlist. <a href="#/">Bekijk het aanbod</a>.</div>`;
    el.querySelectorAll('[data-renew]').forEach((b) => b.addEventListener('click', async () => { await api.renewInterest(b.dataset.renew); toast('Verlengd met 6 maanden.'); render(); }));
    el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => { if (confirm('Afmelden?')) { await api.removeInterest(b.dataset.del); render(); } }));
  }

  if (tab === 'profiel') {
    el.innerHTML = `<form id="profile" class="stack narrow">
      <label>Naam<input name="name" value="${esc(u.name)}"></label>
      <label>Telefoon<input name="phone" value="${esc(u.phone)}" ${u.isVerhuurder ? 'required' : ''}></label>
      ${u.isVerhuurder ? `<label>Bedrijfsnaam <span class="muted">(optioneel)</span><input name="company" value="${esc(u.company)}"></label>
        <label>KvK-nummer <span class="muted">(optioneel)</span><input name="kvk" pattern="[0-9]{8}" title="8 cijfers" value="${esc(u.kvk)}"></label>` : ''}
      <div><button class="btn primary">Profiel opslaan</button></div>
      ${!u.isVerhuurder ? `<div class="panel note"><strong>Zelf iets te huur?</strong> <a href="#/verhuurder">Word verhuurder</a> om panden te plaatsen. Je account blijft hetzelfde.</div>` : ''}
      <p class="fine">Account verwijderen? Mail ons via het contactadres in de privacyverklaring.</p>
    </form>`;
    $('#profile').addEventListener('submit', async (e) => {
      e.preventDefault();
      await api.updateProfile(Object.fromEntries(new FormData(e.target)));
      toast('Profiel opgeslagen.');
    });
  }
};

// ───── pand aanbieden / bewerken
function fieldInput(f, cat, value) {
  const label = fieldLabel(f, cat);
  const name = `f_${f.k}`;
  if (f.type === 'number') {
    return `<label>${esc(label)}${f.unit ? ` <span class="muted">(${f.unit})</span>` : ''}
      <input type="number" name="${name}" min="0" step="${f.step || 1}" value="${esc(value ?? '')}"></label>`;
  }
  if (f.type === 'select') {
    return `<label>${esc(label)}<select name="${name}"><option value="">Kies…</option>
      ${fieldOptions(f, cat).map((o) => `<option ${value === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
  }
  if (f.type === 'multi') {
    const vals = Array.isArray(value) ? value : [];
    return `<fieldset class="multi"><legend>${esc(label)}</legend>
      ${fieldOptions(f, cat).map((o) => `<label class="pill"><input type="checkbox" name="${name}" value="${esc(o)}" ${vals.includes(o) ? 'checked' : ''}><span>${esc(o)}</span></label>`).join('')}</fieldset>`;
  }
  return '';
}
const COL_FIELDS = ['surface_m2', 'plot_m2', 'rooms', 'build_year', 'energy_label'];

views.aanbieden = async (params, id) => {
  if (!api.user()) {
    app.innerHTML = `<div class="wrap page prose">
      <h1>Pand aanbieden</h1>
      <p class="lead">Zet je panden op Huur in Hengelo, ook als ze nu verhuurd zijn. Geïnteresseerden melden zich alvast aan,
      zodat je bij opzegging direct een lijst met kandidaten hebt.</p>
      <div class="steps">
        <div><span>1</span><h3>Maak een verhuurdersaccount</h3><p>Met je naam, e-mailadres, telefoonnummer en eventueel je bedrijfsgegevens.</p></div>
        <div><span>2</span><h3>Plaats je pand</h3><p>Kies het type, vul het adres en de huurprijs in, en voeg kenmerken en foto's toe.</p></div>
        <div><span>3</span><h3>Bouw je shortlist op</h3><p>Na een korte controle staat je pand online en kunnen mensen zich aanmelden.</p></div>
      </div>
      <p>Gratis, voor woningen, kantoren, bedrijfsruimte, winkels en opslag.</p>
      ${authButtons(id ? `#/bewerk/${id}` : '#/aanbieden', 'verhuurder')}
      <p class="fine">Heb je al een account als huurder? Log in; je kunt daarna met hetzelfde account verhuurder worden.</p>
    </div>`;
    bindAuthButtons();
    return;
  }
  if (needVerhuurder(location.hash)) return;
  const u = api.user();
  const p = id ? await api.getProperty(id)
    : { category: 'woning', subtype: '', status: 'verhuurd', city: DEFAULT_CITY, photos: [], features: {} };
  if (id && (!p || (p.owner_id !== u.id && !u.isAdmin))) return noAccess();
  const photos = [...(p.photos || [])];
  let newFiles = [];

  app.innerHTML = `<div class="wrap page narrow">
    <h1>${id ? 'Pand bewerken' : 'Pand aanbieden'}</h1>
    ${id ? '' : `<p class="muted">Ook als je pand nu verhuurd is: zet het erop. Geïnteresseerden melden zich alvast aan, zodat je bij opzegging direct een shortlist hebt.</p>`}
    <form id="prop" class="form" novalidate>
      <section>
        <h2>Soort pand</h2>
        <div class="two">
          <label>Categorie<select name="category">${Object.entries(CATEGORIES).map(([k, v]) => `<option value="${k}" ${p.category === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
          <label>Type<select name="subtype"></select></label>
        </div>
        <div class="two">
          <label>Status<select name="status">${Object.entries(STATUSES).map(([k, v]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
          <label id="fromWrap">Beschikbaar vanaf<input type="date" name="available_from" value="${esc(p.available_from || '')}"></label>
        </div>
      </section>

      <section>
        <h2>Adres</h2>
        <div class="addr">
          <label>Straat<input name="street" value="${esc(p.street)}" autocomplete="address-line1"></label>
          <label>Huisnummer<input name="house_number" inputmode="numeric" maxlength="6" value="${esc(p.house_number)}"></label>
          <label>Toevoeging <span class="muted">(optioneel)</span><input name="house_addition" maxlength="6" value="${esc(p.house_addition)}"></label>
        </div>
        <div class="two">
          <label>Postcode<input name="postcode" maxlength="7" value="${esc(p.postcode)}" placeholder="1234 AB" autocomplete="postal-code"></label>
          <label>Plaats<input name="city" value="${esc(p.city)}" autocomplete="address-level2"></label>
        </div>
        <p class="title-preview">Titel op de site: <strong id="titlePreview"></strong></p>
      </section>

      <section>
        <h2>Huur</h2>
        <div class="two">
          <label>Huurprijs per maand <span class="muted">(€)</span><input type="number" name="rent_price" min="0" step="1" value="${esc(p.rent_price ?? '')}"></label>
          <label>Servicekosten per maand <span class="muted">(€, optioneel)</span><input type="number" name="service_costs" min="0" step="1" value="${esc(p.service_costs ?? '')}"></label>
        </div>
        <div class="checks">
          <label class="check"><input type="checkbox" name="price_on_request" ${p.price_on_request ? 'checked' : ''}> Prijs op aanvraag</label>
          <label class="check" id="vatWrap"><input type="checkbox" name="vat_applicable" ${p.vat_applicable ? 'checked' : ''}> Huurprijs is exclusief btw</label>
        </div>
      </section>

      <section>
        <h2>Kenmerken</h2>
        <p class="fine">Alles optioneel. Hoe meer je invult, hoe beter geïnteresseerden kunnen inschatten of het pand bij ze past.</p>
        <div id="features" class="feature-grid"></div>
      </section>

      <section>
        <h2>Omschrijving en foto's</h2>
        <label>Omschrijving <span class="muted">(optioneel)</span><textarea name="description" rows="5" maxlength="5000">${esc(p.description)}</textarea></label>
        <label id="critWrap">Selectiecriteria <span class="muted">(optioneel)</span>
          <textarea name="selection_criteria" rows="2" maxlength="2000" placeholder="Bijv. bruto inkomen minimaal 3× de kale huur">${esc(p.selection_criteria)}</textarea></label>
        <div class="notice" id="occupiedNote">
          <strong>Bewoonde woning:</strong> plaats alleen foto's van de buitenkant, uit respect voor de privacy van de huidige huurder.
          <label class="check"><input type="checkbox" name="exterior_only" ${p.exterior_only ? 'checked' : ''}> Ik plaats alleen buitenfoto's van deze woning</label>
        </div>
        <div>
          <div class="lbl">Foto's <span class="muted">(optioneel)</span></div>
          <div class="photos" id="photos"></div>
          <input type="file" id="files" accept="image/jpeg,image/png,image/webp" multiple>
          <p class="fine">Maximaal 10 foto's. Ze worden automatisch verkleind.</p>
        </div>
      </section>

      <p class="fine">${id ? 'Wijzig je adres, omschrijving of foto\'s, dan wordt het pand opnieuw gecontroleerd. De status wijzigen gaat direct.' : 'Nieuwe panden worden eerst gecontroleerd voordat ze zichtbaar zijn.'}</p>
      <div class="row">
        ${id ? '<button type="button" class="btn danger" id="del">Pand verwijderen</button>' : ''}
        <button class="btn primary" type="submit">${id ? 'Wijzigingen opslaan' : 'Pand ter controle aanbieden'}</button>
      </div>
    </form>
  </div>`;

  const form = $('#prop');
  // waarden van kenmerken onthouden als de categorie wisselt
  const featState = { ...(p.features || {}) };
  COL_FIELDS.forEach((k) => { if (p[k] != null) featState[k] = p[k]; });
  const readFeatures = () => {
    fieldsFor(form.category.value).forEach((f) => {
      const els = form.querySelectorAll(`[name="f_${f.k}"]`);
      if (!els.length) return;
      if (f.type === 'multi') featState[f.k] = [...els].filter((x) => x.checked).map((x) => x.value);
      else featState[f.k] = els[0].value === '' ? null : (f.type === 'number' ? Number(els[0].value) : els[0].value);
    });
  };
  const drawFeatures = () => {
    const cat = form.category.value;
    const list = fieldsFor(cat);
    $('#features').innerHTML = list.filter((f) => f.type !== 'multi').map((f) => fieldInput(f, cat, featState[f.k])).join('')
      + list.filter((f) => f.type === 'multi').map((f) => fieldInput(f, cat, featState[f.k])).join('');
  };
  const drawSubtypes = (keep) => {
    form.subtype.innerHTML = '<option value="">Kies het type…</option>'
      + Object.entries(SUBTYPES[form.category.value]).map(([k, v]) => `<option value="${k}" ${keep === k ? 'selected' : ''}>${v}</option>`).join('');
  };
  const updateTitle = () => {
    const d = { category: form.category.value, subtype: form.subtype.value, street: form.street.value.trim(),
      house_number: form.house_number.value.trim(), house_addition: form.house_addition.value.trim() };
    $('#titlePreview').textContent = d.street && d.house_number ? makeTitle(d) : `${subtypeLabel(d).replace(/\s*\(.*\)$/, '')}, straat en huisnummer`;
  };
  const sync = () => {
    const housing = HOUSING.includes(form.category.value);
    $('#critWrap').style.display = housing ? '' : 'none';
    $('#vatWrap').style.display = housing ? 'none' : '';
    $('#fromWrap').style.visibility = form.status.value === 'verhuurd' ? 'hidden' : 'visible';
    $('#occupiedNote').style.display = housing && form.status.value !== 'beschikbaar' ? '' : 'none';
    form.rent_price.disabled = form.price_on_request.checked;
    updateTitle();
  };
  drawSubtypes(p.subtype); drawFeatures(); sync();
  form.category.addEventListener('change', () => { readFeatures(); drawSubtypes(''); drawFeatures(); sync(); });
  ['subtype', 'status', 'street', 'house_number', 'house_addition', 'price_on_request'].forEach((n) => {
    form[n].addEventListener('input', sync); form[n].addEventListener('change', sync);
  });
  form.postcode.addEventListener('blur', () => { const pc = normalizePostcode(form.postcode.value); if (pc) form.postcode.value = pc; });

  const drawPhotos = () => {
    $('#photos').innerHTML = photos.map((s, i) => `<div class="ph-item"><img src="${esc(s)}" alt=""><button type="button" data-rm="${i}" aria-label="Foto verwijderen">×</button></div>`).join('')
      + newFiles.map((f) => `<div class="ph-item new"><img src="${URL.createObjectURL(f)}" alt=""></div>`).join('');
    $('#photos').querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { photos.splice(+b.dataset.rm, 1); drawPhotos(); }));
  };
  drawPhotos();
  $('#files').addEventListener('change', (e) => {
    newFiles = [...newFiles, ...e.target.files].slice(0, Math.max(0, 10 - photos.length));
    e.target.value = ''; drawPhotos();
  });
  $('#del')?.addEventListener('click', async () => {
    if (!confirm('Pand en shortlist definitief verwijderen? Dit kan niet ongedaan worden gemaakt.')) return;
    await api.deleteProperty(id); toast('Pand verwijderd.'); go('#/mijn?tab=panden');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    readFeatures();
    const v = (n) => form[n].value.trim();
    const postcode = normalizePostcode(v('postcode'));
    const occupied = $('#occupiedNote').style.display !== 'none';
    const errors = [
      !v('subtype') && ['subtype', 'Kies het type pand.'],
      !v('street') && ['street', 'Vul de straat in.'],
      !/^\d{1,5}$/.test(v('house_number')) && ['house_number', 'Vul het huisnummer in (alleen cijfers; letters bij Toevoeging).'],
      !postcode && ['postcode', 'Vul een geldige postcode in, bijvoorbeeld 7255 AB.'],
      !v('city') && ['city', 'Vul de plaats in.'],
      !form.price_on_request.checked && v('rent_price') === '' && ['rent_price', 'Vul de huurprijs in, of kies "Prijs op aanvraag".'],
      occupied && photos.length + newFiles.length > 0 && !form.exterior_only.checked && ['exterior_only', 'Bevestig dat je bij een bewoonde woning alleen buitenfoto\'s plaatst.'],
    ].filter(Boolean);
    form.querySelectorAll('.invalid').forEach((x) => x.classList.remove('invalid'));
    if (errors.length) {
      errors.forEach(([n]) => form[n].classList.add('invalid'));
      form[errors[0][0]].focus();
      toast(errors[0][1], 'err');
      return;
    }
    const cat = v('category');
    const num = (x) => (x === '' || x == null ? null : Number(x));
    const row = {
      ...(id ? { id } : {}),
      category: cat, subtype: v('subtype'), status: v('status'),
      available_from: v('status') === 'verhuurd' ? null : (v('available_from') || null),
      street: v('street'), house_number: v('house_number'), house_addition: v('house_addition') || null,
      postcode, city: v('city'),
      rent_price: form.price_on_request.checked ? null : num(v('rent_price')),
      price_on_request: form.price_on_request.checked,
      service_costs: num(v('service_costs')),
      vat_applicable: !HOUSING.includes(cat) && form.vat_applicable.checked,
      description: v('description') || null,
      selection_criteria: HOUSING.includes(cat) ? (v('selection_criteria') || null) : null,
      exterior_only: occupied && form.exterior_only.checked,
      photos,
      features: {},
    };
    COL_FIELDS.forEach((k) => { row[k] = null; });
    fieldsFor(cat).forEach((f) => {
      const val = featState[f.k];
      if (f.col) row[f.k] = val ?? null;
      else if (val != null && !(Array.isArray(val) && !val.length)) row.features[f.k] = val;
    });
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Bezig met opslaan…';
    try {
      const saved = await api.saveProperty(row, newFiles);
      toast(saved.moderation === 'pending' ? 'Opgeslagen. Je pand wordt gecontroleerd.' : 'Wijzigingen opgeslagen.');
      go('#/mijn?tab=panden');
    } catch (err) { toast(err.message, 'err'); btn.disabled = false; btn.textContent = 'Opnieuw proberen'; }
  });
};
views.bewerk = (params, id) => views.aanbieden(params, id);

views.shortlist = async (params, id) => {
  if (needVerhuurder(location.hash)) return;
  const p = await api.getProperty(id);
  const u = api.user();
  if (!p || (p.owner_id !== u.id && !u.isAdmin)) return noAccess();
  const list = await api.shortlist(id);
  const t = new Date().toISOString();
  const active = list.filter((i) => i.expires_at > t);
  const bcc = active.map((i) => i.contact_email).join(',');
  const subject = encodeURIComponent(`${p.title} komt beschikbaar`);
  const body = encodeURIComponent(`Beste geïnteresseerde,\n\nJe staat via ${SITE_NAME} op de shortlist voor "${p.title}". `
    + `${p.available_from ? `Het pand is beschikbaar vanaf ${datum(p.available_from)}. ` : ''}`
    + `Heb je nog steeds interesse? Laat het me weten door op deze mail te reageren.\n\nMet vriendelijke groet,\n`);
  app.innerHTML = `<div class="wrap page">
    <a href="#/mijn?tab=panden" class="back">← Mijn panden</a>
    <div class="dash-head">
      <div><h1>Shortlist</h1><p class="muted">${esc(p.title)}</p></div>
      ${active.length ? `<a class="btn primary" href="mailto:?bcc=${encodeURIComponent(bcc)}&subject=${subject}&body=${body}">${icon('bell')} Mail de shortlist (${active.length})</a>` : ''}
    </div>
    ${p.status === 'verhuurd' ? `<div class="panel note">Wordt de huur opgezegd? Zet de status op <em>Binnenkort beschikbaar</em> en mail daarna de shortlist.</div>` : ''}
    ${list.length ? `<table class="table">
      <thead><tr><th>#</th><th>Naam</th><th>Contact</th><th>Toelichting</th><th>Aangemeld</th></tr></thead>
      <tbody>${list.map((i, n) => `<tr class="${i.expires_at < t ? 'expired' : ''}">
        <td>${n + 1}</td><td>${esc(i.contact_name)}${i.expires_at < t ? ' <span class="badge mod-rejected">verlopen</span>' : ''}</td>
        <td><a href="mailto:${esc(i.contact_email)}">${esc(i.contact_email)}</a>${i.contact_phone ? `<br>${esc(i.contact_phone)}` : ''}</td>
        <td class="pre">${esc(i.message || '')}</td><td>${datum(i.created_at)}</td></tr>`).join('')}</tbody>
    </table>
    <p class="fine">Op volgorde van aanmelding. Bij woonruimte: kies op basis van objectieve criteria en laat afgewezen kandidaten weten waarom.</p>`
    : `<div class="empty">Nog niemand op de shortlist. Deel de link naar je pand om geïnteresseerden te verzamelen.</div>`}
  </div>`;
};

views.admin = async () => {
  if (needLogin('#/admin')) return;
  if (!api.user().isAdmin) return noAccess();
  const me = api.user();
  const [queue, reports, users] = await Promise.all([api.moderationQueue(), api.reports(), api.users()]);
  app.innerHTML = `<div class="wrap page">
    <h1>Beheer</h1>
    <h2>Ter controle (${queue.length})</h2>
    ${queue.length ? `<div class="rows">${queue.map((p) => `
      <div class="rowcard">
        <div class="thumb">${cover(p)}</div>
        <div class="grow"><a class="h" href="#/pand/${p.id}">${esc(p.title)}</a>
          <div class="muted">${esc(postcodeCity(p))}, ${esc(STATUSES[p.status])}, ${p.photos?.length || 0} foto's</div>
          ${HOUSING.includes(p.category) && p.status !== 'beschikbaar' && p.photos?.length ? '<div class="fine err">Bewoonde woning: controleer dat er alleen buitenfoto\'s op staan.</div>' : ''}
          ${p.description ? `<details><summary>Omschrijving</summary><p class="pre">${esc(p.description)}</p></details>` : ''}</div>
        <div class="actions">
          <button class="btn small primary" data-ok="${p.id}">Goedkeuren</button>
          <button class="btn small danger" data-no="${p.id}">Afwijzen</button>
        </div>
      </div>`).join('')}</div>` : '<div class="empty">Niets te controleren.</div>'}
    <h2>Meldingen (${reports.length})</h2>
    ${reports.length ? `<div class="rows">${reports.map((r) => `
      <div class="rowcard"><div class="grow">
        <strong>${esc(REPORT_REASONS[r.reason])}</strong>: <a href="#/pand/${r.property_id}">${esc(r.property?.title || 'pand')}</a>
        <div class="muted">${datum(r.created_at)}</div><p class="pre">${esc(r.details || '')}</p></div>
        <div class="actions"><button class="btn small" data-handled="${r.id}">Afgehandeld</button></div>
      </div>`).join('')}</div>` : '<div class="empty">Geen open meldingen.</div>'}
    <h2>Gebruikers (${users.length})</h2>
    <table class="table"><thead><tr><th>Naam</th><th>E-mail</th><th>Rol</th><th>Telefoon</th><th>Bedrijf / KvK</th><th>Beheerder</th></tr></thead>
      <tbody>${users.map((x) => `<tr>
        <td>${esc(x.display_name || '')}</td><td>${esc(x.email || '')}</td>
        <td>${x.role === 'verhuurder' ? 'Verhuurder' : 'Huurder'}</td><td>${esc(x.phone || '')}</td>
        <td>${esc([x.company_name, x.kvk].filter(Boolean).join(', '))}</td>
        <td>${x.id === me.id ? '<span class="muted">Jij</span>'
          : `<label class="switch"><input type="checkbox" data-admin="${x.id}" ${x.is_admin ? 'checked' : ''}> <span>${x.is_admin ? 'Ja' : 'Nee'}</span></label>`}</td>
      </tr>`).join('')}</tbody></table>
    <p class="fine">Alleen beheerders kunnen andere gebruikers beheerder maken. Gebruikers kunnen dat nooit zelf.</p>
  </div>`;
  app.querySelectorAll('[data-admin]').forEach((c) => c.addEventListener('change', async () => {
    const make = c.checked;
    const who = users.find((x) => x.id === c.dataset.admin);
    if (!confirm(make ? `${who.display_name || who.email} beheerder maken? Diegene kan dan panden goedkeuren en alle gebruikers zien.` : `Beheerrechten van ${who.display_name || who.email} intrekken?`)) { c.checked = !make; return; }
    await api.setAdmin(c.dataset.admin, make);
    toast(make ? 'Beheerder toegevoegd.' : 'Beheerrechten ingetrokken.');
    render();
  }));
  app.querySelectorAll('[data-ok]').forEach((b) => b.addEventListener('click', async () => { await api.moderate(b.dataset.ok, 'approved'); toast('Pand goedgekeurd.'); render(); }));
  app.querySelectorAll('[data-no]').forEach((b) => b.addEventListener('click', async () => {
    const note = prompt('Reden van afwijzing (de verhuurder ziet dit):'); if (note === null) return;
    await api.moderate(b.dataset.no, 'rejected', note); toast('Pand afgewezen.'); render();
  }));
  app.querySelectorAll('[data-handled]').forEach((b) => b.addEventListener('click', async () => { await api.handleReport(b.dataset.handled); render(); }));
};

views['hoe-werkt-het'] = async () => {
  app.innerHTML = `<div class="wrap page prose">
    <h1>Hoe werkt het?</h1>
    <p class="lead">Op de meeste sites verdwijnt een pand zodra het verhuurd is. Hier blijft het staan.
    Zo kun je je aanmelden voor precies de plek die je wilt, ook als die nu bezet is.</p>
    <div class="steps">
      <div><span>1</span><h3>Verhuurder zet zijn panden erop</h3><p>Woningen, kantoren, bedrijfsruimte, winkels, opslag. Verhuurd of beschikbaar.</p></div>
      <div><span>2</span><h3>Jij zet je op de shortlist</h3><p>Zie je een pand dat je wilt? Meld je aan, ook als het verhuurd is. Je aanmelding is 6 maanden geldig en kun je verlengen.</p></div>
      <div><span>3</span><h3>Huur opgezegd? Shortlist eerst</h3><p>De verhuurder zet het pand op <em>Binnenkort beschikbaar</em> en neemt direct contact op met de shortlist.</p></div>
    </div>
    <h2>Twee soorten accounts</h2>
    <ul><li><strong>Huurder:</strong> je kunt reageren op panden en je op shortlists zetten.</li>
    <li><strong>Verhuurder:</strong> je vult ook je naam, telefoonnummer en eventueel bedrijfsgegevens in. Je kunt panden plaatsen en je shortlists bekijken. Reageren op andere panden kan ook.</li></ul>
    <p>Begonnen als huurder? Je kunt altijd verhuurder worden met hetzelfde account.</p>
    <h2>Voor verhuurders</h2>
    <ul><li>Kortere leegstand: je hebt al geïnteresseerden vóór het pand leeg is.</li>
    <li>Minder werk: geen nieuwe advertentie- en bezichtigingsronde vanaf nul.</li>
    <li>Inzicht: je ziet hoeveel vraag er naar je pand is.</li>
    <li>Gratis. Komen er ooit betaalde onderdelen, dan kondigen we dat ruim van tevoren aan.</li></ul>
    <h2>Voor huurders</h2>
    <ul><li>Altijd gratis.</li><li>Alleen de verhuurder van het pand ziet je gegevens.</li><li>Afmelden kan altijd.</li></ul>
    <p><a class="btn primary" href="#/aanbieden">Pand aanbieden</a></p>
  </div>`;
};

views.privacy = async () => {
  app.innerHTML = `<div class="wrap page prose">
    <h1>Privacyverklaring</h1>
    <p class="fine">Concept, nog juridisch te controleren.</p>
    <h2>Welke gegevens</h2>
    <ul><li>Iedereen: naam, e-mailadres, een versleuteld opgeslagen wachtwoord en optioneel een telefoonnummer.</li>
    <li>Verhuurders: daarnaast verplicht een telefoonnummer, en optioneel bedrijfsnaam en KvK-nummer.</li>
    <li>Shortlist-aanmelding: naam, e-mail, optioneel telefoon en toelichting. Alleen zichtbaar voor de verhuurder van dat pand.</li>
    <li>Panden: de gegevens die de verhuurder invult, inclusief adres.</li></ul>
    <h2>Waar</h2><p>Gegevens worden opgeslagen bij Supabase in een datacenter in de EU (Frankfurt). De website zelf wordt gehost via GitHub Pages.</p>
    <h2>Hoe lang</h2><p>Shortlist-aanmeldingen verlopen na 6 maanden, tenzij je ze verlengt. Je kunt ze altijd zelf intrekken. Accounts worden op verzoek verwijderd.</p>
    <h2>Cookies</h2><p>We gebruiken geen tracking- of advertentiecookies. Alleen de opslag die nodig is om je ingelogd te houden.</p>
    <h2>Je rechten</h2><p>Je kunt inzage, correctie of verwijdering van je gegevens vragen via info@huurinhengelo.nl.</p>
  </div>`;
};

views.voorwaarden = async () => {
  app.innerHTML = `<div class="wrap page prose">
    <h1>Voorwaarden en huisregels</h1>
    <p class="fine">Concept.</p>
    <ul>
      <li>Alleen echte huurpanden waarvan je eigenaar of gemachtigd beheerder bent.</li>
      <li>Geen koopwoningen, geen vakantieverhuur per nacht.</li>
      <li>Geen discriminerende eisen. Selecteer huurders van woonruimte op objectieve criteria.</li>
      <li>Is een woning bewoond, plaats dan alleen foto's van de buitenkant.</li>
      <li>Vraag nooit om betaling vooraf buiten een huurcontract om, en vraag geen kopieën van ID's via het platform.</li>
      <li>Houd de status van je panden actueel.</li>
      <li>We mogen panden weigeren of verwijderen die niet aan deze regels voldoen.</li>
      <li>${SITE_NAME} is geen partij bij de huurovereenkomst.</li>
    </ul>
  </div>`;
};

// ───────────────────────────────────────────── router
function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const parts = path.split('/').filter(Boolean);
  return { name: parts[0] || 'home', id: parts[1], params: new URLSearchParams(qs || '') };
}

async function render() {
  const { name, id, params } = parseHash();
  const view = views[name] || views.home;
  renderNav();
  try { await view(params, id); }
  catch (err) { console.error(err); app.innerHTML = `<div class="wrap page"><h1>Er ging iets mis</h1><p class="muted">${esc(err.message)}</p></div>`; }
  window.scrollTo(0, 0);
}

function renderNav() {
  const u = api.user();
  let links = '<a href="#/">Aanbod</a>';
  if (!u) {
    links += '<a href="#/hoe-werkt-het">Hoe werkt het</a><a href="#/aanbieden">Pand aanbieden</a><a href="#/inloggen" class="btn small">Inloggen</a><a href="#/registreren" class="btn small primary">Account maken</a>';
  } else {
    if (u.isVerhuurder) links += '<a href="#/mijn?tab=panden">Mijn panden</a>';
    links += '<a href="#/mijn?tab=shortlists">Mijn shortlists</a>';
    if (!u.isVerhuurder) links += '<a href="#/verhuurder">Verhuren?</a>';
    if (u.isAdmin) links += '<a href="#/admin">Beheer</a>';
    links += '<a href="#/mijn?tab=profiel">Profiel</a><button class="linkbtn" id="logout">Uitloggen</button>';
    if (u.isVerhuurder) links += '<a href="#/aanbieden" class="btn small primary">Pand aanbieden</a>';
  }
  $('#nav').innerHTML = links;
  $('#logout')?.addEventListener('click', async () => { await api.signOut(); go('#/'); render(); });
  $('#demo-banner').hidden = api.mode !== 'demo';
}

(async () => {
  api = await createBackend();
  api.onChange = () => { if (api.user() && location.hash.startsWith('#/inloggen')) afterLogin(); else render(); };
  $('#demo-reset')?.addEventListener('click', () => { if (confirm('Alle testaccounts en -panden in deze browser wissen?')) { api.reset(); render(); } });
  window.addEventListener('hashchange', render);
  render();
})();
