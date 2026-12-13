import { list } from '@vercel/blob';
import { addMarker, readJson, send, validId } from './_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Metoda nije dozvoljena' });
  try {
    const { id } = await readJson(req);
    if (!validId(id)) return send(res, 400, { error: 'Neispravan oglas' });
    const { blobs } = await list({ prefix: `oglasi/${id}.json`, limit: 1 });
    if (!blobs.length) return send(res, 404, { error: 'Oglas ne postoji' });
    await addMarker(`prijave/${id}/`);
    return send(res, 200, { ok: true });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Greška na serveru' });
  }
}
