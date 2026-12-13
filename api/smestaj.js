// Lista ljudi koji nude smeštaj, iz javne Google tabele.
// CDN kešira odgovor 2 sata, pa se tabela ponovo čita najviše na svaka 2 sata.
import { send } from './_lib.js';

const SHEET_ID = '1jDZWaUyChbsXOmAeiTbeKUS4T_uGAUcW5LkTj34JwlI';
const CSV_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv`;

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

// "12/13/2026 21:28:56" ili "12/13/2026" (mesec/dan/godina) -> ISO
function parseDate(s) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(s || '');
  if (!m) return null;
  const [, mo, d, y, h = '12', mi = '0', se = '0'] = m;
  // Vreme u tabeli je beogradsko (CET, UTC+1)
  return new Date(Date.UTC(+y, +mo - 1, +d, +h - 1, +mi, +se)).toISOString();
}

const t = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 300);

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    const r = await fetch(CSV_URL, { signal: ctrl.signal, redirect: 'follow' });
    clearTimeout(timer);
    if (!r.ok) throw new Error('Google ' + r.status);
    const rows = parseCsv(await r.text());
    const header = rows.shift() || [];
    const items = rows
      .filter((r) => t(r[1]) || t(r[3]))
      .map((r) => {
        const status = t(r[6]).toLowerCase();
        return {
          time: parseDate(t(r[0])),
          dateOnly: !/\d:\d/.test(r[0] || ''),
          name: t(r[1]),
          address: t(r[2]),
          phone: t(r[3]),
          persons: t(r[4]),
          duration: t(r[5]),
          full: status.startsWith('da'),
          city: t(r[7]),
        };
      });
    if (req.query?.summary || /[?&]summary=/.test(req.url || '')) {
      const free = items.filter((i) => !i.full);
      const beds = free.reduce((n, i) => n + Math.min(50, Math.max(0, ...(i.persons.match(/\d+/g) || ['0']).map(Number))), 0);
      res.setHeader('Cache-Control', 'public, s-maxage=7200, stale-while-revalidate=86400');
      return send(res, 200, { total: items.length, free: free.length, beds });
    }
    res.setHeader('Cache-Control', 'public, s-maxage=7200, stale-while-revalidate=86400');
    return send(res, 200, { updated: new Date().toISOString(), columns: header.length, items });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return send(res, 502, { error: 'Tabela trenutno nije dostupna.' });
  }
}
