/**
 * Relais serveur : inscription aux infolettres MC Équipe -> DreamCRM (GoHighLevel).
 * Le jeton (GHL_PIT) reste dans l'environnement du serveur, jamais dans le navigateur.
 *
 * - upsert du contact (pas de doublon)
 * - un tag par publication choisie
 * - consentement enregistré avec sa date (note + champ personnalisé si configuré)
 * - aucun courriel automatique n'est déclenché par ce relais
 */
const GHL_BASE = 'https://services.leadconnectorhq.com';
const GHL_VERSION = '2021-07-28';
const LOCATION_ID = process.env.GHL_LOCATION_ID || 'Y8Re2KAEZ8qraFHn5Ll1';

const CONSENT_VERSION = '2026-12-v1';
const CONSENT_TEXT =
  'Je consens à recevoir par courriel, de la part de MC Équipe (Mathieu Michaud, courtier immobilier, ' +
  'eXp Agence immobilière, 1111, boul. Dr-Frederik-Philips, bureau 601, Saint-Laurent (Québec) H4M 2X6), ' +
  'la ou les publications mensuelles choisies ci-dessus : l\u2019infolettre du marché immobilier ou le guide ' +
  'd\u2019actualité financière et hypothécaire. Je peux me désabonner en tout temps, avec le lien au bas de ' +
  'chaque envoi ou en écrivant à info@mcequipe.com.';

const TAG_MARCHE = process.env.TAG_INFOLETTRE_MARCHE || 'infolettre-marche';
const TAG_GUIDE = process.env.TAG_INFOLETTRE_GUIDE || 'guide-financier-hypothecaire';
const TAG_SOURCE = 'inscription-site-infolettres';
const TAG_TEST = 'test-infolettre';
const TAG_CHECK_DND = 'infolettre-verifier-dnd';
const CF_CONSENT_ID = process.env.GHL_CF_INFOLETTRE_CONSENT || 'i5iS6wGp3HWp3mms7wEb';

const PUBLICATIONS = {
  marche: { tags: [TAG_MARCHE], label: 'infolettre du marché immobilier' },
  guide: { tags: [TAG_GUIDE], label: 'guide d\u2019actualité financière et hypothécaire' },
  both: { tags: [TAG_MARCHE, TAG_GUIDE], label: 'infolettre du marché immobilier et guide d\u2019actualité financière et hypothécaire' }
};

const ALLOWED_ORIGINS = [
  'https://mcequipe.ca',
  'https://www.mcequipe.ca',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  ...(process.env.INFOLETTRE_EXTRA_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean)
];

const MAX_BODY = 4096;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 8;
const hits = new Map();

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

function send(res, status, body, origin) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(origin) });
  res.end(JSON.stringify(body));
}

function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > RATE_MAX;
}

async function readJson(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return req.body ? JSON.parse(req.body) : {};
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error('too_large');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

async function ghl(path, options = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const response = await fetch(`${GHL_BASE}${path}`, {
      ...options,
      signal: ctl.signal,
      headers: {
        Authorization: `Bearer ${process.env.GHL_PIT}`,
        Version: GHL_VERSION,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });
    const text = await response.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    if (!response.ok) {
      const error = new Error(`ghl_${response.status}`);
      error.status = response.status;
      throw error;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function isDnd(contact) {
  if (!contact) return false;
  if (contact.dnd === true) return true;
  const s = contact.dndSettings || {};
  return Object.values(s).some((v) => v && v.status === 'active');
}

function cleanName(raw) {
  return String(raw || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
}

function torontoStamp(date) {
  return new Intl.DateTimeFormat('fr-CA', {
    timeZone: 'America/Toronto', dateStyle: 'long', timeStyle: 'short'
  }).format(date);
}

module.exports = async function handler(req, res) {
  const origin = req.headers.origin || '';

  if (req.method === 'OPTIONS') { res.writeHead(204, cors(origin)); res.end(); return; }
  if (req.method !== 'POST') { send(res, 405, { ok: false, error: 'method_not_allowed' }, origin); return; }
  if (origin && !ALLOWED_ORIGINS.includes(origin)) { send(res, 403, { ok: false, error: 'origin' }, origin); return; }
  if (!String(req.headers['content-type'] || '').includes('application/json')) {
    send(res, 415, { ok: false, error: 'content_type' }, origin); return;
  }

  // Derriere nginx : X-Real-IP (fixe par nginx). X-Forwarded-For est ignore car le client peut le forger.
  const ip = String(req.headers['x-real-ip'] || req.socket?.remoteAddress || '').trim();
  if (rateLimited(ip)) { send(res, 429, { ok: false, error: 'rate_limited' }, origin); return; }

  let p;
  try { p = await readJson(req); } catch (e) {
    send(res, e.message === 'too_large' ? 413 : 400, { ok: false, error: 'bad_body' }, origin); return;
  }
  if (!p || typeof p !== 'object') { send(res, 400, { ok: false, error: 'bad_body' }, origin); return; }

  // Champ piège : on répond 200 sans rien transmettre.
  if (p.company_website) { send(res, 200, { ok: true }, origin); return; }

  const firstName = cleanName(p.firstName);
  const email = String(p.email || '').trim().toLowerCase().slice(0, 120);
  const pub = PUBLICATIONS[p.choice];

  if (!firstName) { send(res, 400, { ok: false, error: 'first_name' }, origin); return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { send(res, 400, { ok: false, error: 'email' }, origin); return; }
  if (!pub) { send(res, 400, { ok: false, error: 'choice' }, origin); return; }
  if (p.consent !== true) { send(res, 400, { ok: false, error: 'consent' }, origin); return; }
  if (p.consentVersion !== CONSENT_VERSION) { send(res, 400, { ok: false, error: 'consent_version' }, origin); return; }

  if (!process.env.GHL_PIT) { res.setHeader('Retry-After', '300'); send(res, 503, { ok: false, error: 'not_configured' }, origin); return; }

  const now = new Date();
  const pagePath = String(p.pagePath || '/').replace(/[^\w\-./]/g, '').slice(0, 80);
  const isTest = /\.invalid$/.test(email);
  const tags = [...pub.tags, TAG_SOURCE, ...(isTest ? [TAG_TEST] : [])];

  try {
    const up = await ghl('/contacts/upsert', {
      method: 'POST',
      body: JSON.stringify({
        locationId: LOCATION_ID,
        firstName,
        email,
        source: 'Site mcequipe.ca : infolettres',
        country: 'CA'
      })
    });
    const contact = up.contact || up;
    const contactId = contact.id;
    if (!contactId) { send(res, 502, { ok: false, error: 'no_contact' }, origin); return; }

    const full = (await ghl(`/contacts/${contactId}`)).contact || {};
    const dnd = isDnd(full);
    if (dnd) tags.push(TAG_CHECK_DND);

    await ghl(`/contacts/${contactId}/tags`, { method: 'POST', body: JSON.stringify({ tags }) });

    const note =
      `Consentement LCAP infolettres (version ${CONSENT_VERSION})\n` +
      `Date : ${now.toISOString()} (${torontoStamp(now)}, heure de l'Est)\n` +
      `Publication choisie : ${pub.label}\n` +
      `Page : ${pagePath}\n` +
      (dnd ? 'ATTENTION : ce contact est en DND (ne pas contacter). Aucun changement fait au DND. À vérifier avant tout envoi.\n' : '') +
      `Texte accepté : ${CONSENT_TEXT}`;
    await ghl(`/contacts/${contactId}/notes`, { method: 'POST', body: JSON.stringify({ body: note }) });

    if (CF_CONSENT_ID) {
      await ghl(`/contacts/${contactId}`, {
        method: 'PUT',
        body: JSON.stringify({ customFields: [{ id: CF_CONSENT_ID, field_value: `${now.toISOString()} | ${CONSENT_VERSION} | ${pub.label}` }] })
      });
    }

    send(res, 200, { ok: true, ...(isTest ? { contactId, tags, dnd } : {}) }, origin);
  } catch (e) {
    const status = e.name === 'AbortError' ? 504 : 502;
    send(res, status, { ok: false, error: 'crm_unavailable' }, origin);
  }
};

module.exports.CONSENT_TEXT = CONSENT_TEXT;
module.exports.CONSENT_VERSION = CONSENT_VERSION;
