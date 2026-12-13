import { put } from '@vercel/blob';
import { newId, readJson, send } from './_lib.js';

const MAX_BYTES = 2 * 1024 * 1024; // images are resized in the browser first

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Metoda nije dozvoljena' });
  try {
    const { data } = await readJson(req);
    const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(data || '');
    if (!m) return send(res, 400, { error: 'Neispravna slika' });
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > MAX_BYTES) return send(res, 413, { error: 'Slika je prevelika' });
    const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
    const blob = await put(`slike/${newId()}.${ext}`, buf, {
      access: 'public',
      contentType: `image/${m[1]}`,
      addRandomSuffix: true,
    });
    return send(res, 200, { url: blob.url });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Otpremanje nije uspelo' });
  }
}
