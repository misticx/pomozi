import { put, list, del } from '@vercel/blob';
import {
  CATEGORIES, MAX_PIN_FAILS, addMarker, checkPin, clean, hash, hashPin, isAdmin, isOwnBlobUrl,
  listAll, newId, newToken, readJson, safeEqual, send, validId,
} from './_lib.js';
import { notifyNewListing } from './_notify.js';

// oglasi/<id>.json          public listing data (nothing secret)
// tajne/<id>-<random>.json  owner secrets; the random suffix makes the URL unguessable
// pokusaji/<id>/...         one marker per wrong PIN attempt
// prijave/<id>/...          one marker per "report" click

async function loadAll() {
  const blobs = await listAll('oglasi/');
  const items = await Promise.all(blobs.map(async (b) => {
    try {
      const r = await fetch(b.url);
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  }));
  return items.filter(Boolean).sort((a, b) => b.createdAt - a.createdAt);
}

async function first(prefix) {
  const { blobs } = await list({ prefix, limit: 1 });
  return blobs[0] || null;
}

export async function deleteListing(id) {
  const [listing, extra] = await Promise.all([first(`oglasi/${id}.json`), Promise.all(
    ['tajne/', 'pokusaji/', 'prijave/'].map((p) => listAll(p === 'tajne/' ? `tajne/${id}-` : `${p}${id}/`)),
  )]);
  if (!listing) return false;
  const item = await (await fetch(listing.url)).json();
  const urls = [listing.url, ...extra.flat().map((b) => b.url), ...(item.images || []).filter(isOwnBlobUrl)];
  await del(urls);
  return true;
}

async function handleDelete(b, res) {
  const { id, token, pin, adminKey } = b;
  if (!validId(id)) return send(res, 400, { error: 'Neispravan oglas' });

  if (isAdmin(adminKey)) {
    return (await deleteListing(id)) ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Oglas ne postoji' });
  }

  const secretBlob = await first(`tajne/${id}-`);
  if (!secretBlob) return send(res, 404, { error: 'Oglas ne postoji' });
  const secret = await (await fetch(secretBlob.url)).json();

  if (token) {
    if (!safeEqual(hash(token), secret.tokenHash)) return send(res, 403, { error: 'Link za brisanje nije ispravan' });
  } else if (pin) {
    const fails = (await listAll(`pokusaji/${id}/`)).length;
    if (fails >= MAX_PIN_FAILS) {
      return send(res, 429, { error: 'Previše pogrešnih pokušaja. Brisanje šifrom je zaključano; koristite link za brisanje ili kontaktirajte administratora.' });
    }
    if (!secret.pinHash || !checkPin(pin, secret.pinSalt, secret.pinHash)) {
      await addMarker(`pokusaji/${id}/`);
      const left = MAX_PIN_FAILS - fails - 1;
      return send(res, 403, { error: `Pogrešna šifra. Preostalo pokušaja: ${left}.` });
    }
  } else {
    return send(res, 400, { error: 'Unesite šifru za brisanje' });
  }

  await deleteListing(id);
  return send(res, 200, { ok: true });
}

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      return send(res, 200, { items: await loadAll() }, { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=600' });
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
      const pin = typeof b.pin === 'string' ? b.pin : '';
      const images = (Array.isArray(b.images) ? b.images : []).filter(isOwnBlobUrl).slice(0, 5);

      if (!category) return send(res, 400, { error: 'Izaberite kategoriju' });
      if (title.length < 3) return send(res, 400, { error: 'Unesite naslov' });
      if (description.length < 5) return send(res, 400, { error: 'Unesite opis' });
      if (!phone && !email) return send(res, 400, { error: 'Ostavite telefon ili e-mail' });
      if (pin.length < 6 || pin.length > 100) return send(res, 400, { error: 'Šifra za brisanje mora imati bar 6 znakova' });

      const id = newId();
      const token = newToken();
      const item = { id, category, title, description, name, phone, email, place, address, images, createdAt: Date.now() };
      const { salt, hash: pinHash } = hashPin(pin);

      await put(`tajne/${id}.json`, JSON.stringify({ tokenHash: hash(token), pinSalt: salt, pinHash }), {
        access: 'public', addRandomSuffix: true, contentType: 'application/json',
      });
      await put(`oglasi/${id}.json`, JSON.stringify(item), {
        access: 'public', addRandomSuffix: false, contentType: 'application/json', cacheControlMaxAge: 60,
      });
      const mail = await notifyNewListing(item);
      return send(res, 201, { item, token, notified: mail.ok });
    }

    if (req.method === 'DELETE') return handleDelete(await readJson(req), res);

    return send(res, 405, { error: 'Metoda nije dozvoljena' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Greška na serveru' });
  }
}
