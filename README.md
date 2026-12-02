# WeatherIQ v0.2 — keyless weather lab

Local-only, non-commercial educational prototype. No GitHub changes. Node.js 22+; zero external npm runtime dependencies.

## Windows setup

Extract the ZIP, open PowerShell in the project folder, run `npm test` and `npm start`, then open http://127.0.0.1:3000. Mock mode is default and makes no provider calls. Search Mumbai, Delhi, Bengaluru or Pune in mock mode.

## Enable real weather

Copy `.env.example` to `.env`, set `WEATHER_MODE=live` and restart. No weather API key is needed. Search a city and choose the correct region/country from results. Live mode uses Open-Meteo geocoding and five-day forecasts, including daily high/low and maximum hourly precipitation probability (not the probability of any rain over the whole day). Current conditions are modelled, not necessarily station observations. Live requests disclose searched city/coordinates and network IP to the provider; no device geolocation is requested.

Free hosted API: non-commercial only; limits 600/minute, 5,000/hour, 10,000/day, 300,000/month; no uptime guarantee. Data CC BY 4.0, attribution included in UI. See https://open-meteo.com/en/terms and https://open-meteo.com/en/docs/geocoding-api. Location data from GeoNames via Open-Meteo. Data reformatted for display. Do not deploy commercially without reviewing terms.

## Local AI and n8n

AI disabled by default. Load a model in LM Studio at 127.0.0.1:1234; set `AI_ENABLED=true` and `LOCAL_AI_MODEL` in `.env` to opt in. Model outputs are explicitly unverified. Inactive n8n workflow prepares a review-only briefing; verify Mumbai location ID from search results, keep local, and test before activation. No notifications are sent. Docker networking requires separate review.

## Security and testing

`npm test` runs mocked provider and HTTP integration tests. Optional `tests/browser_check.py` requires Playwright and Chromium; adjust executable path for Windows. See docs for results and limitations. Live DNS/network and browser rendering remain unverified. The original OpenWeather credential in GitHub is unchanged and still needs revocation. Do not publish this local server without separate review.
