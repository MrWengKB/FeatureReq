# FeatureReq
Feature Request Form. (Not all wishes can be granted!)

One form for all my apps, instead of one Google Form per app.

- **Form:** https://mrwengkb.github.io/FeatureReq/
- **Admin:** https://mrwengkb.github.io/FeatureReq/admin.html

## How it works

| Piece | What it does |
| --- | --- |
| `index.html` | Visitor form: app dropdown, email, title, request details (Bold / Italic / Underline / Link editor with preview), Cancel / Clear / Submit. |
| `admin.html` | Password-protected. Tick which apps show on the form and set the address requests are emailed to. |
| `worker/worker.js` | Cloudflare Worker. Keeps the settings in KV and sends each request through Resend. The admin email is stored only here, never in the website. Has a honeypot and a 5-per-hour-per-IP limit. |
| `.github/workflows/scan-apps.yml` | Daily (and on demand) scan of all my public repos. Any repo whose files contain a link to `mrwengkb.github.io/FeatureReq` is added to `apps.json`. |

## Adding an app

Put a link to the form anywhere in the app's repo, e.g. in the README or the app's About page:

```
https://mrwengkb.github.io/FeatureReq/?app=HanziQuery
```

`?app=` preselects the app in the dropdown (case-insensitive repo name). After the next scan the app appears in the admin page with a **new** tag; tick it and Save.

## One-time setup

1. **GitHub Pages:** repo Settings → Pages → Source: *Deploy from a branch*, `main`, `/ (root)`.
2. **Resend** (free, 3,000 emails/month): sign up at https://resend.com and create an API key.
   Without your own domain Resend only delivers to the address you signed up with, so use that address as the admin email (or verify a domain in Resend and set `FROM_EMAIL`).
3. **Cloudflare Worker:**
   1. Workers & Pages → Create → *Hello World* → name it `featurereq` → Deploy.
   2. Edit code → paste all of `worker/worker.js` → Deploy.
   3. Settings → Bindings → Add → KV namespace: variable name `SETTINGS`, namespace `featurereq-settings`.
   4. Settings → Variables and Secrets → add **Secrets** `ADMIN_PASSWORD` (your choice) and `RESEND_API_KEY`.
   (Or run `npx wrangler deploy` in `worker/` and `npx wrangler secret put …`.)
4. Open the admin page, sign in, tick apps, enter the email, Save.

### Optional

- `GITHUB_TOKEN` secret on the Worker (fine-grained token, repo FeatureReq only, *Actions: Read and write*) makes the admin page's **Rescan repos** button work. Without it, use Actions → *Scan repos for apps* → Run workflow, or wait for the daily run.
- `ALLOWED_ORIGINS` variable if the site moves away from `https://mrwengkb.github.io`.
- If the Worker URL isn't `https://featurereq.wengkaibin.workers.dev`, change `js/config.js`.

## Local preview

```bash
python3 -m http.server 8000
```
