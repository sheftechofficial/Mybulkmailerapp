const { transport, xOf, gate } = require('./_u');
const crypto = require('crypto');
const U = () => process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const T = () => process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const rd = async c => (await fetch(U() + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + T() }, body: JSON.stringify(c) })).json();
module.exports = async (req, res) => {
  if (req.method === 'GET') {
    const q = req.query || {};
    if (!/^[a-f0-9]{16}$/.test(q.x || '') || !/^[a-f0-9]{12}$/.test(q.id || '') || !U()) return res.status(404).end();
    try {
      const j = await rd([['GET', q.x + ':img:' + q.id]]); let d = j[0] && j[0].result, png = false;
      if (!d) return res.status(404).end();
      if (d[0] === 'p') { png = true; d = d.slice(1); } else if (d[0] === 'j') d = d.slice(1);
      res.setHeader('Content-Type', png ? 'image/png' : 'image/jpeg'); res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.end(Buffer.from(d, 'base64'));
    } catch (e) { return res.status(500).end(); }
  }
  if (req.method !== 'POST') return res.status(405).end();
  const a = gate(req, res); if (!a) return;
  if (!U()) return res.status(500).json({ error: 'Database not connected yet. In Vercel, connect Upstash Redis (prefix KV) and redeploy.' });
  try { await transport(a).verify(); } catch (e) { return res.status(401).json({ error: 'Login failed. Sign in again.' }); }
  const x = xOf(a.user), { data, del, mime } = req.body || {};
  try {
    if (del) {
      if (!/^[a-f0-9]{12}$/.test(del)) return res.status(400).json({ error: 'Bad id' });
      await rd([['DEL', x + ':img:' + del], ['SREM', x + ':imgs', del]]); return res.json({ ok: true });
    }
    if (typeof data !== 'string' || data.length < 100 || data.length > 700000 || !/^[A-Za-z0-9+/=]+$/.test(data)) return res.status(400).json({ error: 'The image is invalid or too large' });
    const n = await rd([['SCARD', x + ':imgs']]);
    if ((n[0] && n[0].result) >= 60) return res.status(400).json({ error: 'You have reached 60 uploaded images. Delete some first.' });
    const id = crypto.randomBytes(6).toString('hex');
    const j = await rd([['SET', x + ':img:' + id, (mime === 'image/png' ? 'p' : 'j') + data], ['SADD', x + ':imgs', id]]);
    if (!j[0] || j[0].error) throw new Error('save');
    res.json({ id });
  } catch (e) { res.status(500).json({ error: 'Could not save the image' }); }
};
