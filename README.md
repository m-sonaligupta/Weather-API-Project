# WeatherIQ v0.3 — isolated review candidate

Not deployed or committed. Zero external runtime npm packages. Node.js 22+.

## Start and test

Open PowerShell in this folder, run `npm ci --ignore-scripts --offline`, `npm test`, then `npm start`. Open http://127.0.0.1:3000. Default mock mode uses synthetic data, not real forecasts. Mock city support: Mumbai, Delhi, Bengaluru and Pune. No credentials needed.

To opt into actual non-commercial weather retrieval, copy `.env.example` to `.env`, set `WEATHER_MODE=live`, and restart. Open-Meteo geocoding and forecasts require no API key under eligible free non-commercial terms. MET Norway backup defaults to disabled in local config; the project owner previously confirmed acceptance of its terms. Enabling it sends location coordinates to that service. See https://open-meteo.com/en/terms and https://api.met.no/doc/TermsOfService. Both providers receive network IP; geocoding receives the search query. Device geolocation is not collected. Attribution is shown in the interface.

## Changes from v0.2

- Explicit common city aliases; no arbitrary fuzzy matching. Limited Mumbai/Bengaluru reference catalog is used only during geocoding service failure, not to replace genuine no-result responses. Other locations rely on validated geocoding and cached results. Validate catalog coordinates/IDs against a live service before release.
- Primary provider HTTP 429 cooldown and independent MET Norway fallback for eligible 502/503/504 errors; fallback disabled unless opted in. Missing fields labelled unavailable. Same-location stale forecast limited to three hours, explicitly labelled. Provider cache expires and conditional requests are respected; process restart resets cache and counters. MET forecast daily ranges are approximate sampled values.
- Rule-based weather/help assistant works without selected city for troubleshooting; question-specific wind/rain/humidity/temperature/forecast guidance. No persistent conversation history. Optional LM Studio local model (127.0.0.1:1234) is off by default and forced off in cloud. Local model has not been executed in this review. No paid model API.
- Cloud visitor isolation uses signed anonymous session cookie (HttpOnly, SameSite=Strict, Secure); a fairness aid, not authentication or hard per-IP abuse prevention. Global application cap 60/minute; per-session maximum 20/minute and five assistant calls/minute; global assistant cap 20/minute; provider cap five calls/minute and 1,000/day per running process. No reliance on unverified forwarded IP headers. Cookie deletion/rotation does not bypass the global cap. Shared cap can still affect legitimate users. No persistent quota or cache storage; evaluate production needs separately.
- `/healthz` is server liveness; `/readyz` indicates last forecast retrieval state and timestamp, not a guarantee of all-city availability. Safe fixed-route request and provider diagnostic logs exclude query strings, coordinates, prompts, IPs and cookies. Existing exact-host, origin, SSRF and safe static-file rules retained.
- Inactive n8n template reports actual provider and suppresses stale, invalid, mock or unrecognised source data. Code-node logic tested in isolation; n8n runtime not executed.

## Reproduce review

`npm test` (73 tests); `node tests/performance-v03.mjs` (30 local fixture requests); `python tests/browser-v03.py` and `python tests/browser_recovery.py` (Playwright/Chromium required, `CHROMIUM_PATH` supported in v0.3 test). Browser policy blocked native local navigation in review environment; DOM test used a local HTTP bridge to actual Node endpoints with simulated upstream responses. Older `browser_check.py` needs direct local browser navigation. Test harness `fixture-server.mjs` is not production code. No live-provider or public browser acceptance claimed.

## Release and rollback

Current public deployment is v0.2 commit `e58da7e7d8b3638881d4d07060220f5a4315f8bf`, Render deploy `dep-dc8gt7ei0phs73clen90`, free instance, auto-deploy disabled. Master `8ee946ef565f8fa1e7220836fd267a2460a121a9`. Preserve the exact source archive before any approved future release. In Render, use the Deploys page and select the previous successful deployment for rollback if needed; config changes may require separate restoration. Do not roll back to master. Actual cloud rollback not performed. Live multi-city acceptance, native browser network/CSP acceptance, real local model, full penetration testing, and original exposed key revocation remain pending. Original key is not included; removal from history/revocation requires separate user action/approval.
