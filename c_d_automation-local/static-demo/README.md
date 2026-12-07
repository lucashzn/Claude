# Standalone demo HTML (for prospects)

`out/demo-comercial.html` is the real frontend of Guigo710/C_d_automation in one file (≈640 KB)
with a **simulated API inside the page**. It opens by double-click, with no server and no
internet, so it can be sent by e-mail or WhatsApp. All data is invented: organization
"Distribuidora Horizonte", four users, fictitious companies (CNPJs starting with 99, sites on
example.com).

What the prospect can do, by role (choose on the first screen):

- **Ana, coordinator**: see campaigns with KPIs; triage candidates by tier, with each candidate's
  score per dimension, the AI's justification, evidence and sources; approve, refuse, change a
  tier, export the approved list to Excel, send to operations (approach sheets are written in a
  few seconds); run prospecting on the Sorocaba campaign and watch companies arrive and get
  qualified live; create a campaign.
- **Bruno and Carla, sellers**: see released companies, take one (contacts appear only after
  that), and see "Meus clientes".
- **Diego, admin**: API keys and spending cap, and the audit log of everything done in the session.

Changes stay while the tab is open (sessionStorage); closing the tab resets the demo.

## Build and test

```bash
bash ../setup.sh                  # once: upstream clone + npm ci
node build.mjs                    # -> out/demo-comercial.html
node build.mjs "Nome do Cliente"  # same, with another organization name
node e2e.js                       # full walkthrough, offline, screenshots in out/screens/
```

How it works: `build.mjs` runs upstream's own Vite build (demo mode) into a temp folder outside
upstream, inlines the JS, CSS and Google Fonts (latin subset), and adds `mock-api.js` before the
app. The mock intercepts `fetch` to `http://localhost:8000` and answers with the same response
formats, permissions per role and scoring rules as the real API (weights 40/25/20/15, tier
cut-offs 80/60/40). Upstream files are not modified.

Last verified 2026-12-07: `e2e.js` 19/19 steps pass, 0 network requests, 0 console errors; the
exported spreadsheet opens in openpyxl.
