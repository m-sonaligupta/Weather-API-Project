# WeatherIQ v0.2 — keyless weather lab

Non-commercial educational prototype. Local mode is the default; Render hosting uses a separate cloud configuration. Node.js 22+; zero external npm runtime dependencies.

## Windows setup

Extract the ZIP, open PowerShell in the project folder, run `npm test` and `npm start`, then open http://127.0.0.1:3000. Mock mode is default and makes no provider calls. Search Mumbai, Delhi, Bengaluru or Pune in mock mode.

## Enable real weather

Copy `.env.example` to `.env`, set `WEATHER_MODE=live` and restart. No weather API key is needed. Search a city and choose the correct region/country from results. Live mode uses Open-Meteo geocoding and five-day forecasts, including daily high/low and maximum hourly precipitation probability (not the probability of any rain over the whole day). Current conditions are modelled, not necessarily station observations. Live requests disclose searched city/coordinates and network IP to the provider; no device geolocation is requested.

Free hosted API: non-commercial only; limits 600/minute, 5,000/hour, 10,000/day, 300,000/month; no uptime guarantee. Data CC BY 4.0, attribution included in UI. See https://open-meteo.com/en/terms and https://open-meteo.com/en/docs/geocoding-api. Location data from GeoNames via Open-Meteo. Data reformatted for display. Do not deploy commercially without reviewing terms.

## Local AI and n8n

AI disabled by default. Load a model in LM Studio at 127.0.0.1:1234; set `AI_ENABLED=true` and `LOCAL_AI_MODEL` in `.env` to opt in. Model outputs are explicitly unverified. Inactive n8n workflow prepares a review-only briefing; verify Mumbai location ID from search results, keep local, and test before activation. No notifications are sent. Docker networking requires separate review.

## Security and testing

`npm test` runs mocked provider and HTTP integration tests. Optional `tests/browser_check.py` requires Playwright and Chromium; adjust executable path for Windows. See docs for results and limitations. Live DNS/network and browser rendering remain unverified. The original OpenWeather credential in GitHub is unchanged and still needs revocation. The hosted demo keeps AI and n8n disabled.

## Render demo deployment

Use only the reviewed branch, Free plan, Node runtime, `npm ci && npm test` build, `npm start` start, `WEATHER_MODE=live`, and `AI_ENABLED=false`. Render sets `RENDER`, `RENDER_EXTERNAL_HOSTNAME` and `PORT`. The server binds to all interfaces only on Render, allows exactly the configured HTTPS host, rejects foreign origins, and disables local AI. `/healthz` is an inexpensive status endpoint. The public demo allows at most five upstream calls per minute and 1,000 per running process per day, with caching; process restarts reset counters, so this is not a persistent quota guarantee. Free hosting may sleep and API service is best-effort. Original credential revocation, comprehensive scans and live verification remain release gates; this is a demo, not a production-certified service.

## Live provider diagnostics and recovery

The provider uses documented ISO 8601 dates, also tolerates numeric timestamps, and renders valid nullable fields as unavailable. Upstream HTTP status, fixed operation, duration, error category and fixed schema field names are recorded in structured server logs; no city query, raw response, credentials, prompts, or raw exception details are logged. A single Mumbai smoke probe on each Render startup exercises the same provider, cache and budget as the UI. Its `weather_live_probe` entry reports actual success or failure, separately from deployment/build status. Upstream rate limits are surfaced as a retryable 503, timeouts as 504. The UI offers manual retry and disables the assistant while weather is unavailable. No mock fallback is silently presented as live. `tests/browser_recovery.py` uses synthetic API fixtures in Chromium; this is not a live-site test. Free hosting still has process-local quotas; public AI and n8n remain off.

## Open-Meteo cooldown and optional backup

HTTP 429 pauses that operation for at least 15 minutes or the provider's longer Retry-After period. Requests during cooldown do not contact that operation. `OPEN_METEO_FORECAST_PAUSED_UNTIL` can carry a known recent incident across deployments. A separate MET Norway Locationforecast adapter is available but disabled by default (`MET_NO_ENABLED=false`). Do not enable until the project owner personally reads and accepts https://api.met.no/doc/TermsOfService and the Locationforecast FAQ. The optional provider identifies WeatherIQ by its public GitHub URL, truncates coordinates to four decimal places, caches for at least three hours and honours Expires and If-Modified-Since. Cache and cooldown are process-local and reset at restart. MET Norway data is CC BY 4.0 and the source and approximate sampled daily temperature ranges are labelled; rain probability is unavailable when not provided. Open-Meteo remains primary, and city search still uses Open-Meteo. No alternative provider is contacted until explicitly enabled.
