import { isAdmin, listAll, readJson, send } from './_lib.js';

// POST { key } -> report counts per listing, only for the admin.
export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Metoda nije dozvoljena' });
  try {
    const { key } = await readJson(req);
    if (!isAdmin(key)) {
      await new Promise((r) => setTimeout(r, 800));
      return send(res, 403, { error: 'Pogrešan admin ključ' });
    }
    const reports = {};
    for (const b of await listAll('prijave/')) {
      const id = b.pathname.split('/')[1];
      reports[id] = (reports[id] || 0) + 1;
    }
    return send(res, 200, { ok: true, reports }, { 'Cache-Control': 'no-store' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Greška na serveru' });
  }
}
