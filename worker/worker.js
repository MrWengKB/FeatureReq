// FeatureReq Cloudflare Worker
//
// Stores the admin settings (which apps are shown, where requests go) in KV and
// emails each submitted request through Resend. The destination address never
// reaches the website.
//
// Bindings (Worker → Settings → Bindings / Variables and Secrets):
//   SETTINGS         KV namespace binding (featurereq-settings)
//   ADMIN_PASSWORD   secret: password for admin.html
//   RESEND_API_KEY   secret: API key from https://resend.com
// Optional:
//   FROM_EMAIL       variable, default "Feature Requests <onboarding@resend.dev>"
//   TO_EMAIL         variable/secret, fallback address until one is saved in admin
//   ALLOWED_ORIGINS  variable, comma-separated, default https://mrwengkb.github.io
//   GITHUB_TOKEN     secret: fine-grained token with Actions read/write on FeatureReq,
//                    enables the "Rescan repos" button
//   GITHUB_REPO      variable, default MrWengKB/FeatureReq
//   APPS_URL         variable, default https://mrwengkb.github.io/FeatureReq/apps.json

const DEFAULT_ORIGINS = 'https://mrwengkb.github.io';
const DEFAULT_REPO = 'MrWengKB/FeatureReq';
const DEFAULT_APPS_URL = 'https://mrwengkb.github.io/FeatureReq/apps.json';
const RATE_LIMIT = 5; // submissions per IP per hour
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

function origins(env) {
  return (env.ALLOWED_ORIGINS || DEFAULT_ORIGINS).split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
}

function cors(request, env) {
  const origin = request.headers.get('Origin') || '';
  const list = origins(env);
  return {
    'Access-Control-Allow-Origin': list.includes(origin) ? origin : list[0],
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function getSettings(env) {
  const raw = await env.SETTINGS.get('settings');
  const s = raw ? JSON.parse(raw) : {};
  return { enabled: s.enabled || [], known: s.known || null, email: s.email || env.TO_EMAIL || '' };
}

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Same subset as js/markdown.js: **bold**, *italic*, ++underline++, [text](url).
export function renderMarkdown(src) {
  let html = escapeHtml(src.replace(/\r\n?/g, '\n'));
  html = html.replace(/\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g, '<a href="$2">$1</a>');
  html = html.replace(/\*\*([^\n]+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\+\+([^\n]+?)\+\+/g, '<u>$1</u>');
  html = html.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
  return html.split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
}

async function appInfo(env, id) {
  try {
    const res = await fetch(env.APPS_URL || DEFAULT_APPS_URL, { cf: { cacheTtl: 300 } });
    const data = await res.json();
    return (data.apps || []).find((a) => a.id === id) || null;
  } catch {
    return null;
  }
}

async function handleSubmit(request, env, h) {
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400, h); }

  // Honeypot filled in: pretend it worked.
  if (body.website) return json({ ok: true }, 200, h);

  const app = String(body.app || '').trim();
  const email = String(body.email || '').trim();
  const title = String(body.title || '').trim().replace(/[\r\n]+/g, ' ');
  const details = String(body.details || '').trim();

  if (!app || !title || !details) return json({ error: 'Please fill in every field.' }, 400, h);
  if (!EMAIL_RE.test(email) || email.length > 200) return json({ error: 'Please enter a valid email.' }, 400, h);
  if (title.length > 150 || details.length > 10000) return json({ error: 'That request is too long.' }, 400, h);

  const settings = await getSettings(env);
  if (!settings.enabled.includes(app)) return json({ error: 'That app is not taking requests.' }, 400, h);
  if (!settings.email) return json({ error: 'The form is not set up yet.' }, 503, h);
  if (!env.RESEND_API_KEY) return json({ error: 'Email sending is not set up yet.' }, 503, h);

  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const rlKey = `rl:${ip}`;
  const count = Number((await env.SETTINGS.get(rlKey)) || 0);
  if (count >= RATE_LIMIT) return json({ error: 'Too many requests. Please try again in an hour.' }, 429, h);
  await env.SETTINGS.put(rlKey, String(count + 1), { expirationTtl: 3600 });

  const info = await appInfo(env, app);
  const appName = info?.name || app;
  const appLine = info?.repo
    ? `<a href="${escapeHtml(info.repo)}">${escapeHtml(appName)}</a>`
    : escapeHtml(appName);

  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#1f2333">
<p style="margin:0 0 4px;color:#6b7080">New feature request for</p>
<h2 style="margin:0 0 16px">${appLine}</h2>
<p style="margin:0"><b>Title:</b> ${escapeHtml(title)}</p>
<p style="margin:0 0 16px"><b>From:</b> <a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></p>
<div style="border-left:3px solid #4f46e5;padding:4px 14px;background:#f5f6fb">${renderMarkdown(details)}</div>
<p style="margin-top:20px;color:#6b7080;font-size:13px">Reply to this email to answer the requester.</p>
</div>`;
  const text = `New feature request for ${appName}\n\nTitle: ${title}\nFrom: ${email}\n\n${details}\n`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.FROM_EMAIL || 'Feature Requests <onboarding@resend.dev>',
      to: [settings.email],
      reply_to: email,
      subject: `[${appName}] ${title}`.slice(0, 200),
      html,
      text,
    }),
  });
  if (!res.ok) {
    console.log('Resend error', res.status, await res.text());
    return json({ error: 'The email could not be sent. Please try again later.' }, 502, h);
  }
  return json({ ok: true }, 200, h);
}

async function handleAdmin(request, env, h, path) {
  const auth = request.headers.get('Authorization') || '';
  const given = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!env.ADMIN_PASSWORD) return json({ error: 'ADMIN_PASSWORD is not set on the Worker.' }, 503, h);
  if (!safeEqual(given, env.ADMIN_PASSWORD)) return json({ error: 'Wrong password.' }, 401, h);

  if (path === '/admin/settings' && request.method === 'GET') {
    return json(await getSettings(env), 200, h);
  }
  if (path === '/admin/settings' && request.method === 'PUT') {
    let body;
    try { body = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400, h); }
    const email = String(body.email || '').trim();
    if (!EMAIL_RE.test(email)) return json({ error: 'Please enter a valid email.' }, 400, h);
    const clean = (arr) => (Array.isArray(arr) ? arr.map(String).filter((s) => /^[\w.-]{1,100}$/.test(s)).slice(0, 500) : []);
    const settings = { enabled: clean(body.enabled), known: clean(body.known), email };
    await env.SETTINGS.put('settings', JSON.stringify(settings));
    return json(settings, 200, h);
  }
  if (path === '/admin/rescan' && request.method === 'POST') {
    if (!env.GITHUB_TOKEN) return json({ error: 'Add a GITHUB_TOKEN secret to the Worker to enable this. The scan also runs daily.' }, 503, h);
    const repo = env.GITHUB_REPO || DEFAULT_REPO;
    const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/scan-apps.yml/dispatches`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'featurereq-worker',
      },
      body: JSON.stringify({ ref: 'main' }),
    });
    if (!res.ok) return json({ error: `GitHub answered ${res.status}.` }, 502, h);
    return json({ ok: true }, 200, h);
  }
  return json({ error: 'Not found.' }, 404, h);
}

export default {
  async fetch(request, env) {
    const h = cors(request, env);
    try {
      if (request.method === 'OPTIONS') return new Response(null, { headers: h });
      const path = new URL(request.url).pathname.replace(/\/+$/, '') || '/';

      if (path === '/apps' && request.method === 'GET') {
        const { enabled } = await getSettings(env);
        return json({ enabled }, 200, h);
      }

      const origin = request.headers.get('Origin') || '';
      if (!origins(env).includes(origin)) return json({ error: 'Not allowed from this site.' }, 403, h);

      if (path === '/submit' && request.method === 'POST') return await handleSubmit(request, env, h);
      if (path.startsWith('/admin/')) return await handleAdmin(request, env, h, path);
      return json({ error: 'Not found.' }, 404, h);
    } catch (e) {
      return json({ error: `Worker error: ${e?.message || e}` }, 500, h);
    }
  },
};
