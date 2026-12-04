# Fragomen WorkRight Performance Dashboard

Four reports cover Website Traffic, Search Queries, Visits by Market and Form Submissions. This repository contains the full dashboard source, the server-side Google reporting adapter and the reviewed list of search terms.

## Build and verify

Use Node.js 22.9 or later. The build and tests use Node built-ins and require no package installation or Google credentials.

    npm test

This builds the dashboard into `dist/server/index.js` and verifies hourly Search Console reporting and form-submission behavior with fixtures.

## Local preview

Run `npm start` after building. Open <http://127.0.0.1:8767/?view=1&tab=dashboard>. Live reports require read-only Google credentials. Copy `.env.example` to `.env` locally and configure each value as a single-line JSON object containing `client_id`, `client_secret` and `refresh_token`.

| Setting | Purpose |
| --- | --- |
| GA4_READONLY_OAUTH | Google Analytics Data API access to property 526321443 |
| GSC_READONLY_OAUTH | Search Console access to https://www.fragomenworkright.com/ |
| GSC_APPROVED_QUERIES | JSON array of reviewed terms. The preview loads it from config/search-console-reviewed-queries.json. |

## Hub integration handoff

The generated module exports a Fetch-style worker. Its GET routes are `/`, `/api/hero`, `/api/breakdown` and `/api/performance`. Jake owns the Vercel adapter and Hub integration. Route those requests through Hub session and analytics permission checks, pass the settings server-side, and update the connected-origin checks in `worker/dashboard.html` for the chosen Hub origin. The local preview binds to loopback.

Search Console identifies the last finalized data date. Commercial form attempts remain pending where measurement has not been verified.
