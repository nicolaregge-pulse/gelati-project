/* Cloudflare Worker: inoltra le richieste dell'app a Claude senza esporre la chiave API.
   Variabili da impostare nel Worker: ANTHROPIC_API_KEY (secret), ALLOWED_ORIGIN (es. https://utente.github.io). */
export default {
  async fetch(req, env) {
    const cors = { 'access-control-allow-origin': env.ALLOWED_ORIGIN || '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST') return new Response('Metodo non consentito', { status: 405, headers: cors });
    const { prompt, images = [], tier } = await req.json();
    const content = [
      ...images.slice(0, 5).map(d => { const [h, data] = d.split(','); return { type: 'image', source: { type: 'base64', media_type: h.slice(5, h.indexOf(';')), data } }; }),
      { type: 'text', text: prompt },
    ];
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: tier === 'complex' ? 'claude-opus-5-5' : 'claude-sonnet-5-5', max_tokens: 4000, messages: [{ role: 'user', content }] }),
    });
    if (!r.ok) return new Response(await r.text(), { status: r.status, headers: cors });
    const out = await r.json();
    const text = (out.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
    return new Response(JSON.stringify({ text }), { headers: { ...cors, 'content-type': 'application/json' } });
  },
};
