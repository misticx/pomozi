import { put, list, del } from '@vercel/blob';
import {
  CATEGORIES, clean, hash, isOwnBlobUrl, newId, newToken, readJson, safeEqual, send,
} from './_lib.js';

const PREFIX = 'oglasi/';

async function loadAll() {
  const blobs = [];
  let cursor;
  do {
    const page = await list({ prefix: PREFIX, cursor, limit: 1000 });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  const items = await Promise.all(
    blobs.map(async (b) => {
      try {
        const r = await fetch(b.url, { cache: 'no-store' });
        return r.ok ? await r.json() : null;
      } catch {
        return null;
      }
    }),
  );
  return items.filter(Boolean);
}

function publicView(item) {
  const { tokenHash, ...rest } = item;
  return rest;
}

async function findBlob(id) {
  const { blobs } = await list({ prefix: `${PREFIX}${id}.json`, limit: 1 });
  return blobs[0] || null;
}

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const items = (await loadAll()).map(publicView).sort((a, b) => b.createdAt - a.createdAt);
      return send(res, 200, { items }, { 'Cache-Control': 'public, s-maxage=10, stale-while-revalidate=30' });
    }

    if (req.method === 'POST') {
      const b = await readJson(req);
      if (b.website) return send(res, 200, { ok: true }); // honeypot for bots

      const category = CATEGORIES.includes(b.category) ? b.category : null;
      const title = clean(b.title, 100);
      const description = clean(b.description, 2000);
      const name = clean(b.name, 80);
      const phone = clean(b.phone, 40);
      const email = clean(b.email, 120);
      const place = clean(b.place, 100);
      const address = clean(b.address, 200);
      const images = (Array.isArray(b.images) ? b.images : []).filter(isOwnBlobUrl).slice(0, 5);

      if (!category) return send(res, 400, { error: 'Izaberite kategoriju' });
      if (title.length < 3) return send(res, 400, { error: 'Unesite naslov' });
      if (description.length < 5) return send(res, 400, { error: 'Unesite opis' });
      if (!phone && !email) return send(res, 400, { error: 'Ostavite telefon ili e-mail' });

      const id = newId();
      const token = newToken();
      const item = {
        id, category, title, description, name, phone, email, place, address, images,
        createdAt: Date.now(),
        tokenHash: hash(token),
      };
      await put(`${PREFIX}${id}.json`, JSON.stringify(item), {
        access: 'public',
        contentType: 'application/json',
        addRandomSuffix: false,
        cacheControlMaxAge: 60,
      });
      return send(res, 201, { item: publicView(item), token });
    }

    if (req.method === 'DELETE') {
      const { id, token } = await readJson(req);
      if (!id || !token || !/^[a-z0-9]+$/.test(id)) return send(res, 400, { error: 'Nedostaju podaci' });
      const blob = await findBlob(id);
      if (!blob) return send(res, 404, { error: 'Oglas ne postoji' });
      const item = await (await fetch(blob.url, { cache: 'no-store' })).json();
      const admin = process.env.ADMIN_KEY;
      const allowed = safeEqual(hash(token), item.tokenHash) || (admin && safeEqual(token, admin));
      if (!allowed) return send(res, 403, { error: 'Nemate pravo da obrišete ovaj oglas' });
      await del([blob.url, ...(item.images || []).filter(isOwnBlobUrl)]);
      return send(res, 200, { ok: true });
    }

    return send(res, 405, { error: 'Metoda nije dozvoljena' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Greška na serveru' });
  }
}
