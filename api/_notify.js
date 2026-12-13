// Sends the admin a record of every new listing via Resend (https://resend.com).
// Needs RESEND_API_KEY and NOTIFY_EMAIL; without them it does nothing.
// On Resend's free plan without a verified domain, mail can only go to the
// address the Resend account was registered with, from onboarding@resend.dev.

const SITE = 'https://pomozi-drugima.vercel.app';
const LABELS = {
  hrana: 'Hrana', garderoba: 'Garderoba', smestaj: 'Smeštaj', prevoz: 'Prevoz',
  higijena: 'Higijena', lekovi: 'Lekovi', alat: 'Alat i rad', ostalo: 'Ostalo',
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function notifyNewListing(item) {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.NOTIFY_EMAIL;
  if (!key || !to) return { ok: false, error: 'not configured' };

  const when = new Date(item.createdAt).toLocaleString('sr-RS', { timeZone: 'Europe/Belgrade' });
  const where = [item.address, item.place].filter(Boolean).join(', ');
  const rows = [
    ['Kategorija', LABELS[item.category] || item.category],
    ['Naslov', item.title],
    ['Opis', item.description],
    ['Ime', item.name],
    ['Telefon', item.phone],
    ['E-mail', item.email],
    ['Mesto', item.place],
    ['Adresa', item.address],
    ['Vreme', when],
    ['ID', item.id],
  ].filter(([, v]) => v);

  const html = `<div style="font-family:system-ui,sans-serif;max-width:640px">
    <h2 style="margin:0 0 12px">Nova objava: ${esc(item.title)}</h2>
    <table style="border-collapse:collapse;width:100%">${rows.map(([k, v]) => `
      <tr><td style="padding:6px 10px;border:1px solid #ddd;background:#f6f6f2;font-weight:600;vertical-align:top;white-space:nowrap">${esc(k)}</td>
      <td style="padding:6px 10px;border:1px solid #ddd;white-space:pre-wrap">${esc(v)}</td></tr>`).join('')}
    </table>
    ${where ? `<p><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}">Adresa na Google mapama</a></p>` : ''}
    ${item.images?.length ? `<p><strong>Slike (${item.images.length}):</strong></p>
      <p>${item.images.map((u) => `<a href="${esc(u)}"><img src="${esc(u)}" width="140" style="margin:0 6px 6px 0;border-radius:6px"></a>`).join('')}</p>` : ''}
    <p><a href="${SITE}/?oglas=${encodeURIComponent(item.id)}">Otvori objavu na sajtu</a> · <a href="${SITE}/admin">Admin stranica</a></p>
  </div>`;
  const text = rows.map(([k, v]) => `${k}: ${v}`).join('\n')
    + (item.images?.length ? `\n\nSlike:\n${item.images.join('\n')}` : '')
    + `\n\n${SITE}/?oglas=${item.id}`;

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.NOTIFY_FROM || 'Pomozi drugima <onboarding@resend.dev>',
        to: [to],
        subject: `Nova objava [${LABELS[item.category] || item.category}]: ${item.title}`,
        html,
        text,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (r.ok) return { ok: true };
    const error = `${r.status} ${await r.text()}`;
    console.error('Resend', error);
    return { ok: false, error };
  } catch (e) {
    // A failed notification must never block the listing itself.
    console.error('Resend', e);
    return { ok: false, error: String(e) };
  }
}
