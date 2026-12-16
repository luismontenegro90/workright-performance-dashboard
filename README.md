# Fragomen WorkRight · Performance V5 · local review

Astro 7 migration of GPT Sites revision d8185c8. The original four-report GitHub handoff is preserved at tag `backup/pre-astro-v4-20261215` (9b76b49). The separate GPT Sites API returned data anonymously on December 16. Obtain approval to restrict or retire it and retest. This branch does not publish to Webflow.

## Local verification

Use Node 24 (tested on 24.17.0) and npm. Run `npm ci` and `npm test`. Tests use synthetic Google responses. Provide GA4_READONLY_OAUTH and GSC_READONLY_OAUTH as private environment variables containing JSON with client_id, client_secret and refresh_token. Never include credentials in frontend code, logs or Git.

- `npm run dev` starts Astro development at /performance-preview.
- `npm run build:local` produces a standalone Node test server. Start it with `HOST=127.0.0.1 npm start` or run `npm run smoke` instead to start and stop it automatically on port 18774.
- For the real-data smoke test, install Chromium with `npx playwright install chromium` or set CHROMIUM_PATH. The test reads real reports and consumes Google quota. No forms are submitted.
- For a production-path rehearsal export WR_BASE=/performance before both build:local and smoke. Set WR_BASE=/performance-preview to switch back.

## Data contract

GET {mount}/api/period accepts tab (overview, traffic, content, leads or health), start, end, compareMode (previous, year, month, custom or off) and explicit compareStart and compareEnd when enabled. Use ISO dates and 1–366 completed Pacific days per interval. Traffic supports country, site and device. Returns current, comparison and compareMode. Check each interval's errors even on HTTP 200.

GA4 property 526321443 supplies all reports. Search Console uses finalized data for https://www.fragomenworkright.com/ in Overview, Traffic and Health. Only reviewed terms are returned. Search totals remain independent of GA4 segmentation. Get Started counts Marketo submission attempts. The December 10 and 14 commercial QA deductions require the documented minute, market and Tag Assistant referral. Other action totals may include QA. The reviewed November 17 – December 14 window identifies two such signups.

## Webflow Cloud handoff

Use the repository root and the Astro framework. Webflow supplies its adapter and mount path during the platform build. Leave WR_LOCAL and WR_BASE unset in Cloud. The plain astro build script expects the platform adapter. For local builds always use build:local. Set both OAuth secrets per environment, never with a PUBLIC_ prefix. Confirm runtime access and asset resolution on /performance-preview before promoting to /performance.

Complete aggregates are cached per process for ten minutes. Browser responses use private, no-store. Google calls share a 16-second request budget with at most five outstanding Google requests per incoming request. Validate shared cache and platform rate limiting before opening access. No login is included. Noindex is not access control. Review campaign/source labels, paths, small counts, queries and CSV output before any public preview. Transfer authorizations to a long-lived organizational account before personal access expires.

## Local QA · Dec 15, 2026

Both local mounts tested with live read-only Google APIs. The default Nov 17–Dec 14 period and Oct 20–Nov 16 comparison rendered 6 overview, 6 traffic, 8 content, 7 leads and 5 health cards. Checked 320, 390, 768, 1024, 1440 and 1920 px for horizontal page overflow. Verified map geometry, CSV download, a seven-day mobile filter with comparison off, and the noindex header. This is not Cloud validation or full metric reconciliation.

## Restricted V5 · WR-14
Supply WR_GATE_CONFIG as a private server secret per environment. Pipe a single password from a password manager into node scripts/create-gate.mjs and send its output directly to secret storage. Never commit or log either value. The secret contains a salted PBKDF2 verifier and a random HMAC key. Rotate the complete secret and restart all instances to revoke all sessions. The smoke test uses a separate generated configuration.

The shared password form issues a signed, mount-scoped HttpOnly cookie for 24 hours. HTTPS is required outside loopback. Sign-out clears the cookie and revokes the token on that process. Failed attempts are limited per address and process. Distributed throttling and immediate cross-instance revocation need an edge rule and shared state. Verify the Cloud runtime supports the configured PBKDF2 cost, client IP, same-origin POST, cookies, uncached HTML and API before release. Test both mounts and the separate GPT Sites copy. Public static files contain no reports.


## V5 release checks · 2026-12-16

Local build only. Keep authentication enabled for page and API routes. POST to {mount}/api/check-link requires an authenticated same-origin JSON request with a public tagged WorkRight URL. It uses HEAD with a bounded redirect chain. Verify the Cloud proxy forwards the expected request origin and length. QR generation runs locally.

The Content tab accepts date-matched aggregate CSV files in All traffic. Files are discarded on refresh. Use only normalized public paths without queries. Request type previews never change server attribution. Review and provider checks live in browser storage. Use roles and opaque issue IDs only. Do not enter customer information. Download the checklists before changing browsers.

Run the test suite and build locally. Check the five reports, gate, API and links at the real Cloud mount after authorization. Validate the approved replacement identity in a separate restricted preview before retiring an OAuth grant. Keep the signed-out response check and source coverage check separate.
