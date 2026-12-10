import { createBackend, CATEGORIES, HOUSING, STATUSES, REPORT_REASONS } from './data.js';
import { SITE_NAME, DEFAULT_CITY } from './config.js';

const app = document.getElementById('app');
let api;

// ───────────────────────────────────────────── helpers
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const euro = (n) => n == null || n === '' ? null : new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n);
const datum = (d) => d ? new Date(d).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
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

// Illustratie per categorie als er geen foto is
const ICONS = {
  woning: '<path d="M20 58 L60 24 L100 58 V96 H20 Z" /><rect x="50" y="70" width="20" height="26"/><rect x="30" y="64" width="14" height="12"/><rect x="76" y="64" width="14" height="12"/>',
  appartement: '<rect x="32" y="20" width="56" height="76"/><g>' + [0, 1, 2, 3].map((r) => [0, 1, 2].map((c) => `<rect x="${40 + c * 15}" y="${28 + r * 15}" width="9" height="9"/>`).join('')).join('') + '</g>',
  kamer: '<rect x="24" y="36" width="72" height="56"/><rect x="34" y="62" width="34" height="14" rx="3"/><rect x="74" y="48" width="12" height="18"/>',
  kantoor: '<rect x="22" y="30" width="76" height="66"/><g>' + [0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => `<rect x="${29 + c * 17}" y="${38 + r * 17}" width="12" height="10"/>`).join('')).join('') + '</g>',
  bedrijfsruimte: '<path d="M14 96 V52 L44 40 V52 L74 40 V52 L106 40 V96 Z"/><rect x="50" y="66" width="28" height="30"/>',
  winkel: '<rect x="22" y="44" width="76" height="52"/><path d="M18 44 L26 26 H94 L102 44 Z"/><rect x="30" y="56" width="34" height="26"/><rect x="72" y="56" width="18" height="40"/>',
  opslag: '<rect x="22" y="40" width="76" height="56"/><g>' + [0, 1, 2, 3, 4].map((r) => `<line x1="30" x2="90" y1="${52 + r * 8}" y2="${52 + r * 8}"/>`).join('') + '</g>',
  overig: '<rect x="30" y="30" width="60" height="60" rx="6"/><circle cx="60" cy="60" r="12"/>',
};
function placeholder(cat) {
  return `<svg class="ph ph-${cat}" viewBox="0 0 120 120" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round">${ICONS[cat] || ICONS.overig}</g></svg>`;
}
function cover(p) {
  return p.photos?.length ? `<img src="${esc(p.photos[0])}" alt="" loading="lazy">` : placeholder(p.category);
}
function location_(p) {
  return [p.show_address !== false ? p.street : '', p.city].filter(Boolean).join(', ');
}

function card(p) {
  const facts = [
    CATEGORIES[p.category],
    p.surface_m2 && `${p.surface_m2} m²`,
    p.rooms && `${p.rooms} ${p.rooms === 1 ? 'kamer' : 'kamers'}`,
  ].filter(Boolean);
  const n = p.interest_count || 0;
  return `<a class="card" href="#/pand/${p.id}">
    <div class="card-img">${cover(p)}${statusBadge(p)}</div>
    <div class="card-body">
      <h3>${esc(p.title)}</h3>
      <div class="card-loc">${esc(location_(p))}</div>
      <div class="card-price">${euro(p.rent_price) ? `${euro(p.rent_price)} <small>per maand</small>` : '<small>Prijs op aanvraag</small>'}</div>
      <div class="card-facts">${facts.map((f) => `<span>${esc(f)}</span>`).join('')}</div>
      <div class="card-sl">${n ? `${n} ${n === 1 ? 'persoon' : 'mensen'} op de shortlist` : 'Nog niemand op de shortlist'}</div>
    </div>
  </a>`;
}

function icon(name) {
  const paths = {
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    home: '<path d="M3 10.5 12 3l9 7.5V21H3z"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>',
  };
  return `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
}

function needLogin(next) {
  if (api.user()) return false;
  sessionStorage.setItem('hih-next', next || location.hash);
  go('#/inloggen');
  return true;
}

// ───────────────────────────────────────────── views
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
  const catOptions = Object.entries(CATEGORIES)
    .filter(([k]) => !f.group || (f.group === 'wonen') === HOUSING.includes(k));
  app.innerHTML = `
  <section class="hero">
    <div class="wrap hero-inner">
      <h1>Huurpanden in Hengelo en omgeving</h1>
      <p class="lead">Ook panden die nu verhuurd zijn. Zet je op de shortlist en hoor het als eerste wanneer het vrijkomt.</p>
      <form class="search" id="search">
        <nav class="seg">${Object.entries(GROUPS).map(([k, v]) => `<a href="${link({ group: k, category: '' })}" class="${(f.group || '') === k ? 'on' : ''}">${v}</a>`).join('')}</nav>
        <div class="search-row">
          <input type="search" name="q" placeholder="Plaats, straat of trefwoord" value="${esc(f.q || '')}" aria-label="Zoeken">
          <button class="btn primary">Zoeken</button>
        </div>
      </form>
      <div class="stats"><span><b>${all.length}</b> panden</span><span><b>${totalInterest}</b> mensen op een shortlist</span></div>
    </div>
  </section>
  <section class="wrap">
    <div class="how">
      <div><span>1</span><section><h3>Panden blijven staan</h3><p>Ook als ze verhuurd zijn. Je ziet wat er in de buurt te huur is én wat er bezet is.</p></section></div>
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
  $('#results').innerHTML = list.length
    ? list.map(card).join('')
    : `<div class="empty">Geen panden gevonden. <a href="#/">Wis de filters</a></div>`;
};

views.pand = async (params, id) => {
  const p = await api.getProperty(id);
  if (!p) { app.innerHTML = `<div class="wrap page"><h1>Pand niet gevonden</h1><p><a href="#/">Terug naar het aanbod</a></p></div>`; return; }
  const u = api.user();
  const mine = u && u.id === p.owner_id;
  const myInt = !mine && u ? await api.myInterestFor(p.id) : null;
  const housing = HOUSING.includes(p.category);
  const facts = [
    ['Categorie', CATEGORIES[p.category]],
    ['Oppervlakte', p.surface_m2 && `${p.surface_m2} m²`],
    ['Kamers', p.rooms],
    ['Huurprijs', euro(p.rent_price) ? `${euro(p.rent_price)} per maand${p.price_note ? ` (${p.price_note})` : ''}` : (p.price_note || 'Op aanvraag')],
    ['Beschikbaar vanaf', p.status !== 'verhuurd' && p.available_from ? datum(p.available_from) : null],
  ].filter(([, v]) => v);

  let side;
  if (mine) {
    side = `<div class="panel">
      <h3>Jouw pand</h3>
      <p><strong>${p.interest_count}</strong> ${p.interest_count === 1 ? 'persoon staat' : 'mensen staan'} op de shortlist.</p>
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
      <h3>${p.status === 'verhuurd' ? 'Op de shortlist' : 'Interesse tonen'}</h3>
      <p class="muted">${intro}</p>
      <p class="count-big"><b>${p.interest_count}</b> ${p.interest_count === 1 ? 'persoon staat' : 'mensen staan'} al op de shortlist</p>
      ${u ? `<form id="interest" class="stack">
          <label>Naam<input name="name" required minlength="2" value="${esc(u.name || '')}"></label>
          <label>E-mail<input name="email" type="email" required value="${esc(u.email)}"></label>
          <label>Telefoon <span class="muted">(optioneel)</span><input name="phone" value="${esc(u.phone || '')}"></label>
          <label>Korte toelichting <span class="muted">(optioneel)</span>
            <textarea name="message" rows="3" maxlength="1000" placeholder="Bijv. wat je zoekt en per wanneer"></textarea></label>
          <p class="fine">Alleen de verhuurder van dit pand ziet je gegevens. Je aanmelding is 6 maanden geldig en kun je altijd intrekken.</p>
          <button class="btn primary block">${p.status === 'verhuurd' ? 'Zet mij op de shortlist' : 'Ik heb interesse'}</button>
        </form>`
        : `<a class="btn primary block" href="#/inloggen" id="loginToJoin">Inloggen om je aan te melden</a>`}
    </div>`;
  }

  app.innerHTML = `<div class="wrap page detail">
    <a href="#/" class="back">← Terug naar het aanbod</a>
    <div class="detail-grid">
      <div>
        <div class="gallery">${p.photos?.length ? p.photos.map((s) => `<img src="${esc(s)}" alt="">`).join('') : `<div class="ph-wrap">${placeholder(p.category)}</div>`}</div>
        <div class="title-row">${statusBadge(p)} ${moderationBadge(p)}</div>
        <h1>${esc(p.title)}</h1>
        <p class="loc">${esc(location_(p))}</p>
        <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        <h2>Omschrijving</h2>
        <p class="pre">${esc(p.description)}</p>
        ${housing && p.selection_criteria ? `<h2>Selectiecriteria</h2><p class="pre">${esc(p.selection_criteria)}</p>
          <p class="fine">Verhuurders van woonruimte selecteren op objectieve, niet-discriminerende criteria (Wet goed verhuurderschap).</p>` : ''}
        ${!mine ? `<button class="linkbtn" id="report">${icon('flag')} Dit pand melden</button>` : ''}
      </div>
      <aside>${side}</aside>
    </div>
  </div>`;

  $('#loginToJoin')?.addEventListener('click', () => sessionStorage.setItem('hih-next', `#/pand/${p.id}`));
  $('#interest')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api.addInterest(p.id, Object.fromEntries(new FormData(e.target)));
      toast('Je staat op de shortlist.');
      render();
    } catch (err) { toast(err.message, 'err'); }
  });
  $('#withdraw')?.addEventListener('click', async () => {
    if (!confirm('Weet je zeker dat je je afmeldt voor dit pand?')) return;
    await api.removeInterest(myInt.id); toast('Afgemeld.'); render();
  });
  $('#report')?.addEventListener('click', () => {
    if (needLogin(`#/pand/${p.id}`)) return;
    reportDialog(p);
  });
};

function reportDialog(p) {
  const d = document.createElement('dialog');
  d.innerHTML = `<form method="dialog" class="stack">
    <h3>Pand melden</h3>
    <label>Reden<select name="reason">${Object.entries(REPORT_REASONS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
    <label>Toelichting<textarea name="details" rows="3" maxlength="1000"></textarea></label>
    <div class="row"><button value="cancel" class="btn">Annuleren</button><button value="ok" class="btn primary">Versturen</button></div>
  </form>`;
  document.body.appendChild(d);
  d.showModal();
  d.addEventListener('close', async () => {
    if (d.returnValue === 'ok') {
      const fd = new FormData($('form', d));
      try { await api.report(p.id, fd.get('reason'), fd.get('details')); toast('Bedankt, we kijken ernaar.'); }
      catch (err) { toast(err.message, 'err'); }
    }
    d.remove();
  });
}

views.inloggen = async () => {
  if (api.user()) { go('#/mijn'); return; }
  app.innerHTML = `<div class="wrap page narrow">
    <h1>Inloggen of account maken</h1>
    <p class="muted">Vul je e-mailadres in. ${api.mode === 'live' ? 'Je ontvangt een inloglink; geen wachtwoord nodig.' : 'In de demomodus ben je direct ingelogd.'}
    Met één account kun je panden aanbieden én je op shortlists zetten.</p>
    <form id="login" class="stack">
      <label>E-mailadres<input type="email" name="email" required autocomplete="email"></label>
      <label class="check"><input type="checkbox" required> Ik ga akkoord met de <a href="#/voorwaarden" target="_blank">voorwaarden</a> en <a href="#/privacy" target="_blank">privacyverklaring</a>.</label>
      <button class="btn primary">${api.mode === 'live' ? 'Stuur inloglink' : 'Inloggen (demo)'}</button>
    </form>
    <div id="sent"></div>
  </div>`;
  $('#login').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await api.signIn(new FormData(e.target).get('email'));
      if (r.sent) {
        $('#sent').innerHTML = `<div class="panel ok"><p>Check je mail voor de inloglink.</p></div>`;
      } else {
        const next = sessionStorage.getItem('hih-next') || '#/mijn';
        sessionStorage.removeItem('hih-next');
        go(next); renderNav();
      }
    } catch (err) { toast(err.message, 'err'); }
  });
};

views.mijn = async (params) => {
  if (needLogin('#/mijn')) return;
  const u = api.user();
  const tab = params.get('tab') || 'panden';
  app.innerHTML = `<div class="wrap page">
    <div class="dash-head">
      <div><h1>Mijn account</h1><p class="muted">${esc(u.email)}</p></div>
      <a class="btn primary" href="#/aanbieden">+ Pand aanbieden</a>
    </div>
    <nav class="tabs">
      <a href="#/mijn?tab=panden" class="${tab === 'panden' ? 'on' : ''}">Mijn panden</a>
      <a href="#/mijn?tab=interesses" class="${tab === 'interesses' ? 'on' : ''}">Mijn shortlists</a>
      <a href="#/mijn?tab=profiel" class="${tab === 'profiel' ? 'on' : ''}">Profiel</a>
    </nav>
    <div id="tab"><div class="muted">Laden…</div></div>
  </div>`;
  const el = $('#tab');

  if (tab === 'panden') {
    const list = await api.myProperties();
    el.innerHTML = list.length ? `<div class="rows">${list.map((p) => `
      <div class="rowcard">
        <div class="thumb">${cover(p)}</div>
        <div class="grow">
          <div class="title-row">${statusBadge(p)} ${moderationBadge(p)}</div>
          <a href="#/pand/${p.id}" class="h">${esc(p.title)}</a>
          ${p.moderation === 'rejected' && p.moderation_note ? `<div class="fine err">Reden: ${esc(p.moderation_note)}</div>` : ''}
          <div class="muted">${icon('users')} ${p.interest_count} op de shortlist</div>
        </div>
        <div class="actions">
          <select data-status="${p.id}" aria-label="Status">
            ${Object.entries(STATUSES).map(([k, v]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
          <a class="btn small" href="#/shortlist/${p.id}">Shortlist</a>
          <a class="btn small ghost" href="#/bewerk/${p.id}">Bewerken</a>
        </div>
      </div>`).join('')}</div>`
      : `<div class="empty">Je hebt nog geen panden. <a href="#/aanbieden">Bied je eerste pand aan</a>, ook als het nu verhuurd is.</div>`;
    el.querySelectorAll('[data-status]').forEach((s) => s.addEventListener('change', async () => {
      const id = s.dataset.status;
      let from = null;
      if (s.value === 'binnenkort' || s.value === 'beschikbaar') {
        from = prompt('Beschikbaar vanaf (JJJJ-MM-DD)?', new Date().toISOString().slice(0, 10));
        if (from === null) { render(); return; }
      }
      await api.setStatus(id, s.value, from || null);
      toast(s.value === 'binnenkort' ? 'Status bijgewerkt. Tijd om je shortlist te benaderen!' : 'Status bijgewerkt.');
      if (s.value === 'binnenkort') go(`#/shortlist/${id}`); else render();
    }));
  }

  if (tab === 'interesses') {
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
          <button class="btn small ghost" data-del="${i.id}">Afmelden</button>
        </div>
      </div>`).join('')}</div>`
      : `<div class="empty">Je staat nog op geen enkele shortlist. <a href="#/">Bekijk het aanbod</a>.</div>`;
    el.querySelectorAll('[data-renew]').forEach((b) => b.addEventListener('click', async () => { await api.renewInterest(b.dataset.renew); toast('Verlengd met 6 maanden.'); render(); }));
    el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => { if (confirm('Afmelden?')) { await api.removeInterest(b.dataset.del); render(); } }));
  }

  if (tab === 'profiel') {
    el.innerHTML = `<form id="profile" class="stack narrow">
      <label>Naam<input name="name" value="${esc(u.name)}"></label>
      <label>Telefoon<input name="phone" value="${esc(u.phone)}"></label>
      <button class="btn primary">Opslaan</button>
      <p class="fine">Account verwijderen? Mail ons via het contactadres in de privacyverklaring.</p>
    </form>`;
    $('#profile').addEventListener('submit', async (e) => {
      e.preventDefault();
      await api.updateProfile(Object.fromEntries(new FormData(e.target)));
      toast('Opgeslagen.');
    });
  }
};

views.aanbieden = async (params, id) => {
  if (needLogin(location.hash)) return;
  const p = id ? await api.getProperty(id) : { category: 'woning', status: 'verhuurd', city: DEFAULT_CITY, show_address: true, photos: [] };
  if (id && (!p || p.owner_id !== api.user().id)) { app.innerHTML = `<div class="wrap page"><h1>Geen toegang</h1></div>`; return; }
  let photos = [...(p.photos || [])];
  app.innerHTML = `<div class="wrap page narrow">
    <h1>${id ? 'Pand bewerken' : 'Pand aanbieden'}</h1>
    ${id ? '' : `<p class="muted">Ook als je pand nu verhuurd is: zet het erop. Geïnteresseerden melden zich alvast aan, zodat je bij opzegging direct een shortlist hebt.</p>`}
    <form id="prop" class="stack">
      <label>Titel<input name="title" required minlength="5" maxlength="120" value="${esc(p.title)}" placeholder="Bijv. Kantoorruimte 65 m² met eigen opgang"></label>
      <div class="two">
        <label>Categorie<select name="category">${Object.entries(CATEGORIES).map(([k, v]) => `<option value="${k}" ${p.category === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label>Status<select name="status">${Object.entries(STATUSES).map(([k, v]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      </div>
      <label id="fromWrap">Beschikbaar vanaf<input type="date" name="available_from" value="${esc(p.available_from || '')}"></label>
      <div class="two">
        <label>Plaats<input name="city" required value="${esc(p.city)}"></label>
        <label>Postcode <span class="muted">(optioneel)</span><input name="postcode" value="${esc(p.postcode)}" maxlength="7"></label>
      </div>
      <label>Straat of wijk<input name="street" value="${esc(p.street)}" placeholder="Bijv. Centrum, of straatnaam"></label>
      <label class="check"><input type="checkbox" name="show_address" ${p.show_address !== false ? 'checked' : ''}> Straat/wijk tonen op de site</label>
      <div class="three">
        <label>Huur per maand (€)<input type="number" name="rent_price" min="0" step="1" value="${esc(p.rent_price ?? '')}"></label>
        <label>Oppervlakte (m²)<input type="number" name="surface_m2" min="1" value="${esc(p.surface_m2 ?? '')}"></label>
        <label>Kamers<input type="number" name="rooms" min="0" value="${esc(p.rooms ?? '')}"></label>
      </div>
      <label>Toelichting prijs <span class="muted">(optioneel)</span><input name="price_note" value="${esc(p.price_note)}" placeholder="Bijv. excl. btw, incl. servicekosten, prijs op aanvraag"></label>
      <label>Omschrijving<textarea name="description" required rows="6" maxlength="5000">${esc(p.description)}</textarea></label>
      <label id="critWrap">Selectiecriteria <span class="muted">(verplicht bij woonruimte)</span>
        <textarea name="selection_criteria" rows="3" maxlength="2000" placeholder="Bijv. bruto inkomen minimaal 3× de kale huur; bij gelijke geschiktheid volgorde van aanmelding">${esc(p.selection_criteria)}</textarea>
        <span class="fine">Wet goed verhuurderschap: gebruik objectieve, niet-discriminerende criteria en maak ze openbaar.</span></label>
      <div class="notice" id="occupiedNote">
        <strong>Bewoonde woning:</strong> plaats alleen foto's van de buitenkant, uit respect voor de privacy van de huidige huurder.
        <label class="check" style="margin-top:8px"><input type="checkbox" name="exterior_only" id="exteriorOnly" ${p.exterior_only ? 'checked' : ''}> Ik plaats alleen buitenfoto's van deze woning</label>
      </div>
      <div>
        <div class="lbl">Foto's</div>
        <div class="photos" id="photos"></div>
        <input type="file" id="files" accept="image/jpeg,image/png,image/webp" multiple>
        <span class="fine">Max. 10 foto's. Ze worden automatisch verkleind.</span>
      </div>
      <p class="fine">${id ? 'Wijzig je tekst of foto\'s, dan wordt het pand opnieuw gecontroleerd. De status wijzigen gaat direct.' : 'Nieuwe panden worden eerst gecontroleerd voordat ze zichtbaar zijn. Meestal binnen een dag.'}</p>
      <div class="row">
        ${id ? '<button type="button" class="btn danger" id="del">Verwijderen</button>' : ''}
        <button class="btn primary">${id ? 'Opslaan' : 'Ter controle aanbieden'}</button>
      </div>
    </form>
  </div>`;
  const form = $('#prop');
  const sync = () => {
    $('#critWrap').style.display = HOUSING.includes(form.category.value) ? '' : 'none';
    form.selection_criteria.required = HOUSING.includes(form.category.value);
    $('#fromWrap').style.display = form.status.value === 'verhuurd' ? 'none' : '';
    const occupied = HOUSING.includes(form.category.value) && form.status.value !== 'beschikbaar';
    $('#occupiedNote').style.display = occupied ? '' : 'none';
  };
  form.category.addEventListener('change', sync); form.status.addEventListener('change', sync); sync();
  let newFiles = [];
  const drawPhotos = () => {
    $('#photos').innerHTML = photos.map((s, i) => `<div class="ph-item"><img src="${esc(s)}"><button type="button" data-rm="${i}">×</button></div>`).join('')
      + newFiles.map((f) => `<div class="ph-item new"><img src="${URL.createObjectURL(f)}"></div>`).join('');
    $('#photos').querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { photos.splice(+b.dataset.rm, 1); drawPhotos(); }));
  };
  drawPhotos();
  $('#files').addEventListener('change', (e) => {
    newFiles = [...newFiles, ...e.target.files].slice(0, Math.max(0, 10 - photos.length));
    e.target.value = ''; drawPhotos();
  });
  $('#del')?.addEventListener('click', async () => {
    if (!confirm('Pand en shortlist definitief verwijderen?')) return;
    await api.deleteProperty(id); toast('Verwijderd.'); go('#/mijn');
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(form));
    if ($('#occupiedNote').style.display !== 'none' && (photos.length + newFiles.length) > 0 && !fd.exterior_only) {
      toast('Bevestig dat je bij een bewoonde woning alleen buitenfoto\'s plaatst.', 'err'); $('#exteriorOnly').focus(); return;
    }
    const num = (v) => (v === '' || v == null ? null : Number(v));
    const row = {
      ...(id ? { id } : {}),
      title: fd.title.trim(), category: fd.category, status: fd.status,
      available_from: fd.status === 'verhuurd' ? null : (fd.available_from || null),
      city: fd.city.trim(), postcode: fd.postcode.trim() || null, street: fd.street.trim() || null,
      show_address: !!fd.show_address, rent_price: num(fd.rent_price), surface_m2: num(fd.surface_m2), rooms: num(fd.rooms),
      price_note: fd.price_note.trim() || null, description: fd.description.trim(),
      selection_criteria: HOUSING.includes(fd.category) ? fd.selection_criteria.trim() : null,
      exterior_only: !!fd.exterior_only,
      photos,
    };
    const btn = form.querySelector('button.primary'); btn.disabled = true; btn.textContent = 'Bezig…';
    try {
      const saved = await api.saveProperty(row, newFiles);
      toast(saved.moderation === 'pending' ? 'Opgeslagen. Je pand wordt gecontroleerd.' : 'Opgeslagen.');
      go('#/mijn');
    } catch (err) { toast(err.message, 'err'); btn.disabled = false; btn.textContent = 'Opnieuw proberen'; }
  });
};
views.bewerk = (params, id) => views.aanbieden(params, id);

views.shortlist = async (params, id) => {
  if (needLogin(location.hash)) return;
  const p = await api.getProperty(id);
  if (!p || p.owner_id !== api.user().id) { app.innerHTML = `<div class="wrap page"><h1>Geen toegang</h1></div>`; return; }
  const list = await api.shortlist(id);
  const t = new Date().toISOString();
  const active = list.filter((i) => i.expires_at > t);
  const bcc = active.map((i) => i.contact_email).join(',');
  const subject = encodeURIComponent(`${p.title} komt beschikbaar`);
  const body = encodeURIComponent(`Beste geïnteresseerde,\n\nJe staat via ${SITE_NAME} op de shortlist voor "${p.title}". `
    + `${p.available_from ? `Het pand is beschikbaar vanaf ${datum(p.available_from)}. ` : ''}`
    + `Heb je nog steeds interesse? Laat het me weten door op deze mail te reageren.\n\nMet vriendelijke groet,\n`);
  app.innerHTML = `<div class="wrap page">
    <a href="#/mijn" class="back">← Mijn panden</a>
    <div class="dash-head">
      <div><h1>Shortlist</h1><p class="muted">${esc(p.title)} · ${statusBadge(p)}</p></div>
      ${active.length ? `<a class="btn primary" href="mailto:?bcc=${encodeURIComponent(bcc)}&subject=${subject}&body=${body}">${icon('bell')} Mail de hele shortlist (${active.length})</a>` : ''}
    </div>
    ${p.status === 'verhuurd' ? `<div class="panel note">Wordt de huur opgezegd? Zet de status op <em>Binnenkort beschikbaar</em> en mail daarna de shortlist.</div>` : ''}
    ${list.length ? `<table class="table">
      <thead><tr><th>#</th><th>Naam</th><th>Contact</th><th>Toelichting</th><th>Aangemeld</th></tr></thead>
      <tbody>${list.map((i, n) => `<tr class="${i.expires_at < t ? 'expired' : ''}">
        <td>${n + 1}</td><td>${esc(i.contact_name)}${i.expires_at < t ? ' <span class="badge mod-rejected">verlopen</span>' : ''}</td>
        <td><a href="mailto:${esc(i.contact_email)}">${esc(i.contact_email)}</a>${i.contact_phone ? `<br>${esc(i.contact_phone)}` : ''}</td>
        <td class="pre">${esc(i.message || '')}</td><td>${datum(i.created_at)}</td></tr>`).join('')}</tbody>
    </table>
    <p class="fine">Volgorde = volgorde van aanmelding. Bij woonruimte: kies op basis van je gepubliceerde selectiecriteria en laat afgewezen kandidaten weten waarom.</p>`
    : `<div class="empty">Nog niemand op de shortlist. Deel de link naar je pand om geïnteresseerden te verzamelen.</div>`}
  </div>`;
};

views.admin = async () => {
  if (needLogin('#/admin')) return;
  if (!api.user().isAdmin) { app.innerHTML = `<div class="wrap page"><h1>Geen toegang</h1></div>`; return; }
  const [queue, reports] = await Promise.all([api.moderationQueue(), api.reports()]);
  app.innerHTML = `<div class="wrap page">
    <h1>Moderatie</h1>
    <h2>Ter controle (${queue.length})</h2>
    ${queue.length ? `<div class="rows">${queue.map((p) => `
      <div class="rowcard">
        <div class="thumb">${cover(p)}</div>
        <div class="grow"><a class="h" href="#/pand/${p.id}">${esc(p.title)}</a>
          <div class="muted">${esc(CATEGORIES[p.category])}, ${esc(p.city)}, ${esc(STATUSES[p.status])}</div>
          ${HOUSING.includes(p.category) && p.status !== 'beschikbaar' ? '<div class="fine err">Bewoonde woning: controleer dat er alleen buitenfoto\'s op staan.</div>' : ''}
          <details><summary>Omschrijving</summary><p class="pre">${esc(p.description)}</p>
          ${p.selection_criteria ? `<p class="pre"><strong>Selectiecriteria:</strong> ${esc(p.selection_criteria)}</p>` : ''}</details></div>
        <div class="actions">
          <button class="btn small primary" data-ok="${p.id}">Goedkeuren</button>
          <button class="btn small ghost danger" data-no="${p.id}">Afwijzen</button>
        </div>
      </div>`).join('')}</div>` : '<div class="empty">Niets te controleren.</div>'}
    <h2>Meldingen (${reports.length})</h2>
    ${reports.length ? `<div class="rows">${reports.map((r) => `
      <div class="rowcard"><div class="grow">
        <strong>${esc(REPORT_REASONS[r.reason])}</strong> · <a href="#/pand/${r.property_id}">${esc(r.property?.title || 'pand')}</a>
        <div class="muted">${datum(r.created_at)}</div><p class="pre">${esc(r.details || '')}</p></div>
        <div class="actions"><button class="btn small" data-handled="${r.id}">Afgehandeld</button></div>
      </div>`).join('')}</div>` : '<div class="empty">Geen open meldingen.</div>'}
  </div>`;
  app.querySelectorAll('[data-ok]').forEach((b) => b.addEventListener('click', async () => { await api.moderate(b.dataset.ok, 'approved'); toast('Goedgekeurd.'); render(); }));
  app.querySelectorAll('[data-no]').forEach((b) => b.addEventListener('click', async () => {
    const note = prompt('Reden van afwijzing (de verhuurder ziet dit):'); if (note === null) return;
    await api.moderate(b.dataset.no, 'rejected', note); toast('Afgewezen.'); render();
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
    <h2>Voor verhuurders</h2>
    <ul><li>Kortere leegstand: je hebt al geïnteresseerden vóór het pand leeg is.</li>
    <li>Minder werk: geen nieuwe advertentie- en bezichtigingsronde vanaf nul.</li>
    <li>Inzicht: je ziet hoeveel vraag er naar je pand is.</li>
    <li>Gratis. Komen er ooit betaalde onderdelen, dan kondigen we dat ruim van tevoren aan.</li></ul>
    <h2>Voor huurders</h2>
    <ul><li>Altijd gratis.</li><li>Alleen de verhuurder van het pand ziet je gegevens.</li><li>Afmelden kan altijd.</li></ul>
    <h2>Waarom?</h2>
    <p>Elke week dat een woning of bedrijfsruimte leeg staat, is verlies voor de eigenaar én een gemiste plek voor iemand die zoekt.
    We beginnen in Hengelo (Gld) en de dorpen eromheen, en breiden uit in de Achterhoek als het werkt.</p>
    <p><a class="btn primary" href="#/aanbieden">Pand aanbieden</a></p>
  </div>`;
};

views.privacy = async () => {
  app.innerHTML = `<div class="wrap page prose">
    <h1>Privacyverklaring</h1>
    <p class="fine">Concept, nog juridisch te controleren.</p>
    <h2>Welke gegevens</h2>
    <ul><li>Account: e-mailadres, en optioneel naam en telefoonnummer.</li>
    <li>Shortlist-aanmelding: naam, e-mail, optioneel telefoon en toelichting. Alleen zichtbaar voor de verhuurder van dat pand.</li>
    <li>Panden: de gegevens die de verhuurder invult.</li></ul>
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
      <li>Geen discriminerende eisen. Bij woonruimte publiceer je objectieve selectiecriteria.</li>
      <li>Vraag nooit om betaling vooraf buiten een huurcontract om, en vraag geen kopieën van ID's via het platform.</li>
      <li>Is een woning bewoond, plaats dan alleen foto's van de buitenkant.</li>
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
  $('#nav').innerHTML = `
    <a href="#/">Aanbod</a>
    <a href="#/hoe-werkt-het">Hoe werkt het</a>
    ${u?.isAdmin ? '<a href="#/admin">Moderatie</a>' : ''}
    ${u ? `<a href="#/mijn">Mijn account</a><button class="linkbtn" id="logout">Uitloggen</button>`
        : `<a href="#/inloggen" class="btn small primary">Inloggen</a>`}`;
  $('#logout')?.addEventListener('click', async () => { await api.signOut(); go('#/'); render(); });
  $('#demo-banner').hidden = api.mode !== 'demo';
}

(async () => {
  api = await createBackend();
  api.onChange = () => render();
  $('#demo-reset')?.addEventListener('click', () => { if (confirm('Demogegevens terugzetten?')) { api.reset(); render(); } });
  window.addEventListener('hashchange', render);
  render();
})();
