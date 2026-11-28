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
| `apps-script/Code.gs` | Google Apps Script web app. Keeps the settings in Script Properties and emails each request from your Google account (reply goes straight to the requester). The admin email is stored only here, never in the website. Honeypot plus 5 requests per sender and 40 in total per hour. |
| `.github/workflows/scan-apps.yml` | Daily (and on demand) scan of all my public repos. Any repo whose files contain a link to `mrwengkb.github.io/FeatureReq` is added to `apps.json`. |

## Adding an app

Put a link to the form anywhere in the app's repo, e.g. in the README or the app's About page:

```
https://mrwengkb.github.io/FeatureReq/?app=HanziQuery
```

`?app=` preselects the app in the dropdown (case-insensitive repo name). After the next scan the app appears in the admin page with a **new** tag; tick it and Save.

## One-time setup

1. **GitHub Pages:** repo Settings → Pages → Source: *Deploy from a branch*, `main`, `/ (root)`.
2. **Apps Script backend:**
   1. https://script.google.com → New project → paste all of `apps-script/Code.gs` → Save.
   2. Project Settings (gear) → Script Properties → add `ADMIN_PASSWORD` (your choice).
   3. Deploy → New deployment → *Web app*. Execute as: **Me**. Who has access: **Anyone**. Authorize.
   4. Put the Web app URL (`…/exec`) in `js/config.js` → `API_URL`.
3. Open the admin page, sign in, tick apps, check the email (defaults to your Google account), Save.

Gmail accounts can send about 100 emails a day from Apps Script, plenty for feature requests.

### Optional

- `GITHUB_TOKEN` script property (fine-grained token, repo FeatureReq only, *Actions: Read and write*) makes the admin page's **Rescan repos** button work. Without it, use Actions → *Scan repos for apps* → Run workflow, or wait for the daily run.
- After editing `Code.gs`: Deploy → Manage deployments → Edit → Version: *New version*, so the URL stays the same.

## Local preview

```bash
python3 -m http.server 8000
```
