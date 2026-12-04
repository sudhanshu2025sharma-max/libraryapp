# Library Discovery implementation

**Current default (2026-11-25):** search now uses the locally indexed Koha catalogue with native book details and separate live copy checks. See [Koha catalogue search](Koha-catalogue-search.md). The Summon/browser notes below describe the retained optional adapters, not the active search path.

## Status and integration decision

The existing React Native app now has a native Library Discovery screen, reachable from the Home search field and Explore. Guests can enter through the existing welcome-screen guest action. Search, cards, pagination, refresh, and failure states are native; no discovery WebView, embedded HTML, or Summon search-page redirect is used. Resource links open only in the existing in-app `ResourceWebScreen`. New-arrival resource links use it too. Search, result cards, and copy metadata remain native. HTTP(S) navigation and new-window links stay inside the WebView; unsupported schemes are blocked without launching another app.

The default provider is now `summon_page`, following the user-supplied working Python prototype. Django launches an ephemeral Playwright/Chromium browser, opens the public `https://iitd.summon.serialssolutions.com/#!/search?...` URL, and captures that page’s matching JSON search response. It does not directly call the Summon Search API in this mode and needs no Summon API keys. The optional official API and direct-JSON adapters remain separately configurable. No credentials, replayed cookies, SAML state, or browser session material are embedded in the mobile app.

The older direct-JSON adapter (`summon_browser`) remains an optional alternative, distinct from the active page-capture adapter. A cookie-free GET from this VM to `https://iitd.summon.serialssolutions.com/api/search?q=PYTHON&pn=1&ho=t&include.ft.matches=f&l=en` returned HTTP 200 JSON on 2026-11-23. A second live check through the new adapter verified page two returns different records. Reachability from an institutional VM does **not** establish vendor support, licensing permission, or reachability outside this network. Do not enable this adapter without institutional/vendor approval. It does not replay `rack.session`, `summon-sid`, SAML credentials, or browser cookies. Redirects and authentication failures are rejected rather than worked around.

The browser response was inspected before implementation. Its top-level fields include `record_count`, `page_count`, `query`, and `documents`; pagination is under `query.page_number` and `query.page_size`. Documents include `id`, `full_title`, `authors[].fullname`, `publication_years`, `publisher`, `content_type`, `isbns`, `snippet`, `abstracts[].abstract`, `has_fulltext`, `in_holdings`, `library_notes`, and `link`. The adapter maps only supplied metadata and strips highlight/HTML markup. Missing values remain null/empty. The official adapter maps the documented `recordCount`, `pageCount`, and flat document arrays such as `Title`, `Author`, `ISBN`, `DOI`, and `PublicationTitle`.

`in_holdings` is labelled as collection membership with shelf availability **not confirmed**. No checkout/stock status is invented. The page adapter also captures ordinary JSON availability responses loaded by the public page. `/api/discovery/availability/?q=python&page=1` can refresh copy status from the configured Koha instance for the records in a saved search page. No direct Summon Availability API request is made by this refresh endpoint. Resource types retain the provider's own labels; a generic `Book` is not claimed to be a physical book merely because it is indexed.

## Backend and configuration

The dedicated `apps.discovery` Django app owns the provider adapter, normalization, limiter, persistence, and endpoint. It reuses the existing institutional token/session authentication. There are two new tables, for cached search pages and shared guest windows.

Install dependencies and apply the additive migration:

```bash
backend/.venv/bin/pip install -r backend/requirements.txt
backend/.venv/bin/python backend/manage.py migrate discovery
systemctl --user restart library-api.service
```

Keep real configuration in the root `.env`, using `.env.example` as the template. To use the optional official API transport instead of the prototype-style default, obtain the following from IIT Delhi/Ex Libris:

```dotenv
DISCOVERY_PROVIDER=summon_api
SUMMON_ACCESS_ID=YOUR_INSTITUTION_ACCESS_ID
SUMMON_SECRET_KEY=YOUR_SERVER_SIDE_SECRET
SUMMON_CLIENT_KEY=
```

`SUMMON_CLIENT_KEY` is optional unless required for an access ID serving multiple clients. Requests to `https://api.summon.serialssolutions.com/2.0.0/search` use the vendor's HMAC-SHA1 canonical request algorithm and `Authorization: Summon ...`; no secret crosses into React Native. HTTPS URLs are fixed administrator settings; clients cannot supply a provider URL. The adapter does not persist provider cookies, follows no redirects, uses 3-second connection/8-second read timeouts, and limits response size/time. Failures and timing are logged without search terms, cookies, authorization headers, or secret values.

The direct-JSON adapter, if separately required and approved, can be selected with:

```dotenv
DISCOVERY_PROVIDER=summon_browser
SUMMON_BROWSER_ENABLED=1
```

Restart the API after configuration changes. Browser and official API transports remain separate; no automatic fallback switches to the unsupported browser endpoint when official authentication fails.

Official references:

- [Search API and authentication requirement](https://developers.exlibrisgroup.com/summon/apis/searchapi/)
- [HMAC canonical request and signing](https://developers.exlibrisgroup.com/summon/apis/searchapi/authentication/)
- [Documents response fields](https://developers.exlibrisgroup.com/summon/apis/SearchAPI/Response/Documents/)
- [Display/search fields](https://developers.exlibrisgroup.com/summon/apis/searchapi/query/fields/)

## API contract

`GET /api/discovery/search/?q=python&page=1`

No login is required. Authenticated clients send the existing `Authorization: Token ...` header. Input accepts one `q` and one optional `page`; duplicates and unsupported parameters are rejected. Queries use Unicode NFKC normalization and collapsed whitespace, with 2–200 characters. Query case is preserved because changing the case of query operators can change provider semantics. Pages are integers 1–10,000, with ten resources per page. The normalized page count is capped at 10,000 to match the accessible API range, while `total` retains the full provider count.

Successful responses contain `query`, `page`, `total`, `results`, `pagination`, and `meta`. Each result contains the following only where supplied: `id`, `title`, `authors`, `year`, `publisher`, `resource_type`, `category`, `source_title`, `isbns`, `issns`, `doi`, `description`, `full_text`, `in_holdings`, `holdings_notes`, and `url`. Category is a display aid derived from the provider's resource type, not an availability claim. Only HTTP(S) resource URLs are allowed. Summon resolver `/link/` URLs open the resource inside WebView; Summon search-interface URLs are rejected.

`pagination` contains `current_page`, `total_pages`, `has_next`, and `has_previous`. `meta` contains `source`, `cached`, `stale`, `cached_at`, and `cache_expires_at` in ISO 8601. Client responses use `Cache-Control: no-store`; the shared backend owns freshness decisions.

- `400`: invalid parameters or provider query rejection; no stale fallback.
- `429`: guest limit, exact message below, plus `Retry-After` seconds.
- `503`: genuine upstream failure with no retained snapshot, unconfigured/denied provider access, a busy refresh, or unavailable shared state. An outage is never disguised as a successful empty list.
- A genuine zero-result provider response returns `200` with an empty list and is cacheable.

## Guest limiting and proxy trust

Guest requests are counted **before** cache/provider access, with at most 30 accepted requests in the preceding rolling 60 seconds per canonical IP, shared across guest sessions and workers. Responses beyond the limit return exactly:

> Too many requests. Please wait a moment or sign in for unlimited access.

Authenticated requests skip this guest-specific limiter. The existing authenticated 120/minute infrastructure protection remains separate; "unlimited" refers to exemption from the guest restriction, not absence of all abuse protection.

With `DISCOVERY_REDIS_URL` (or existing `REDIS_URL`) configured, a Lua script atomically expires old sorted-set entries, checks the window, records an accepted request, and sets expiry. Redis supplies the timestamp; each member has a UUID so simultaneous requests cannot overwrite one another. The Python Redis client is the only added dependency.

This VM currently has no Redis configured. The default fallback uses the existing PostgreSQL database, a short transaction and `SELECT ... FOR UPDATE` on an IP window containing at most 30 timestamps. The timestamp is read after acquiring the lock. A 40-request concurrent test against PostgreSQL verifies exactly 30 successes and ten 429s. This fallback adds database writes/locking and should be monitored under load; it is not a process-local counter. SQLite does not provide these row-lock semantics and is not a supported production concurrency backend.

A configured Redis outage returns 503 rather than switching to a fresh PostgreSQL counter, which could grant an extra 30 requests during the same window. For an operator-controlled transition to PostgreSQL, stop traffic/wait at least 60 seconds, clear the Redis URL setting, and restart the API. Redis resets/restarts can lose short-lived windows unless Redis persistence is configured.

Only `REMOTE_ADDR` is trusted by default. `DISCOVERY_TRUSTED_PROXIES` may list explicit proxy IPs/CIDRs. A valid `X-Forwarded-For` chain is walked from the trusted peer right-to-left until the first untrusted address. Untrusted peers' forwarded headers are ignored; malformed chains fall back to the peer. The reverse proxy must overwrite/sanitize incoming forwarded headers and the backend must not be directly exposed behind a trusted proxy address. Do not add all private networks or `0.0.0.0/0` merely to make development counters appear per-phone. With ADB forwarding, multiple devices may legitimately share the VM loopback source and guest allowance.

Only an HMAC of the IP is stored in rate-limit keys. On PostgreSQL/Redis state failure, guests receive a service error rather than bypassing enforcement.

## Six-hour cache and outage fallback

The durable PostgreSQL cache stores normalized **individual query pages**, not a copy of the entire catalogue. Keys include the normalized query, page, page size, language, holdings scope, schema version, and provider/tenant identity. Changing adapters or credentials cannot serve another tenant's cache. Requests never accept client-supplied cache records or arbitrary provider payloads.

Successful results are fresh for exactly 21,600 seconds. Repeated requests reuse fresh cache entries without contacting Summon. After expiry, a successful provider response replaces the snapshot and resets its six-hour freshness. A 45-second database lease collapses simultaneous misses/refreshes across workers, without holding a transaction open during network IO. Waiters wait briefly for fresh data and otherwise receive 503; they do not issue duplicate provider requests.

Expired snapshots are retained for outage fallback for up to 30 days from their successful fetch. Connection errors, timeouts, malformed outage responses, HTTP 429/5xx, or provider availability failures can use this snapshot with `cached=true`, `stale=true`, preserving the original expired timestamps. The native screen shows exactly:

> Showing cached catalogue results. Data may not be current.

Fresh cache hits use `cached=true`, `stale=false`; newly fetched results use both flags false. Authentication/configuration failures and invalid queries do not use expired data. No cached result, or a snapshot older than retention, produces a clear 503 error. Stale data is never extended or relabelled as fresh simply because it was read.

Run `backend/.venv/bin/python backend/manage.py prune_discovery` periodically through the operator's existing maintenance workflow. It deletes cache/lease rows unused for 30 days and guest windows unused for one day. No new scheduled automation is installed by this task.

## Native UI and request behavior

`DiscoveryScreen.tsx` uses the existing `ScreenHeader`, `AppText`, `AppButton`, `EmptyState`, `Icon`, theme, and navigation. Cards distinguish provider resource types and show only available metadata. Search is submit-only, so typing causes no provider traffic. Input has a search icon, native keyboard search action, clear control, and validation. Results have loading/error/empty states, page controls, and pull-to-refresh. There is no existing shared recent-search persistence pattern, so this feature does not add a separate history store.

`useDiscovery.ts` handles duplicate submissions, cancels superseded/unmounted requests with `AbortController`, ignores late responses, clears results when credentials change, and bounds mobile requests to 35 seconds. A 429 is shown with its exact server message and a sign-in action; no automatic retry occurs and pull-to-refresh is suppressed in that state. The shared `api.ts` now preserves HTTP status via `ApiError` and propagates cancellation, while retaining existing user-facing behavior elsewhere.

## Files

Created:

- `backend/apps/discovery/__init__.py`
- `backend/apps/discovery/models.py`
- `backend/apps/discovery/migrations/__init__.py`
- `backend/apps/discovery/migrations/0001_initial.py`
- `backend/apps/discovery/providers.py`
- `backend/apps/discovery/page_provider.py`
- `backend/apps/discovery/availability.py`
- `backend/apps/discovery/test_page_availability.py`
- `backend/apps/discovery/normalization.py`
- `backend/apps/discovery/limiting.py`
- `backend/apps/discovery/service.py`
- `backend/apps/discovery/views.py`
- `backend/apps/discovery/urls.py`
- `backend/apps/discovery/tests.py`
- `backend/apps/discovery/management/__init__.py`
- `backend/apps/discovery/management/commands/__init__.py`
- `backend/apps/discovery/management/commands/prune_discovery.py`
- `mobile/src/features/discovery/data.ts`
- `mobile/src/features/discovery/useDiscovery.ts`
- `mobile/src/features/discovery/DiscoveryScreen.tsx`
- `mobile/__tests__/Discovery.test.tsx`
- `scripts/install-discovery-browser.sh`
- `mdFiles/Task/Discovery-implementation-status.md`

Modified:

- `.env.example`
- `README.md`
- `backend/config/settings.py`
- `backend/config/urls.py`
- `backend/requirements.txt`
- `mobile/src/api.ts`
- `mobile/src/navigation/AppNavigator.tsx`
- `mobile/src/screens/HomeScreen.tsx`
- `mobile/src/screens/ExploreScreen.tsx`
- `mobile/src/screens/ResourceWebScreen.tsx`
- `mobile/src/screens/NewArrivalDetailScreen.tsx`
- `.gitignore`
- `mobile/__tests__/App.test.tsx` (native-module mocks and a guest-to-discovery navigation test)

## Validation

Discovery-specific tests cover guest/authenticated access (including institutional tokens), the rolling 30/31 boundary, shared IPs, spoofed forwarded headers, bounded proxy trust, normalized cache keys, six-hour refresh, retained stale fallback and retention limits, absent-cache outages, query/auth failures, zero results, independent pagination entries, provider changes, busy refresh leases, Redis atomic-script invocation/outage behavior, URL restrictions, official HMAC signing, and browser opt-in. PostgreSQL concurrency tests verify the guest cap and cache refresh deduplication. Mobile tests cover native submission/pagination, no search on typing/invalid input, stale banner, exact 429/sign-in behavior without retries, outage versus zero results, cancellation, late-response protection, and duplicate suppression.

Live tests verify only the cookie-free browser adapter's reachable schema and pagination. Official API authentication cannot be live-verified without institutional credentials. Redis invocation/error behavior is mocked; a live Redis deployment was not available here. This distinction matters when approving production deployment.

Validation results for the updated page-capture/copy-status feature: 71 backend discovery/catalogue/authentication tests passed against isolated PostgreSQL; nine native tests passed across both mobile suites. TypeScript and targeted ESLint passed. Browser capture is tested with mocked Playwright responses, including matching the requested origin/query/page and rejecting browser failures. Chromium could not be downloaded here: the campus proxy returned a login/non-ZIP response and direct CDN access timed out. Therefore live page extraction has **not** been verified in this environment.

## Prototype-style runtime setup and current blockers

The selected `.env` mode is `DISCOVERY_PROVIDER=summon_page`, with `SUMMON_PAGE_URL=https://iitd.summon.serialssolutions.com`. Install Chromium once on a working network:

```bash
bash scripts/install-discovery-browser.sh
systemctl --user restart library-api.service
```

The helper downloads only the project-local headless browser, then launches a local smoke check. It does not modify system packages or install system browser libraries; if Chromium reports missing OS libraries, those need to be provided by the VM operator. `SUMMON_PAGE_PROXY` optionally selects the browser’s approved HTTP(S)/SOCKS proxy. Authentication/permissions still apply to normal browser navigation; the adapter does not evade blocks or copy the prototype’s anti-detection flag. Python Playwright is installed; its Chromium executable is currently missing because of the network download failure.

The page adapter captures only the requested origin’s `/api/search` response whose query and page match the submitted search. Page HTML is never used as result data. Provider failure remains a 503 or the existing explicitly stale cache fallback, not invented records. The page’s own availability JSON, when supplied, is normalized from `availabilityItems` / `availabilities` into copy status, location and call number.

## Koha copy metadata

Copy availability is displayed prominently near the card title and remains separate from online full-text access. Each result may include `availability_id` and `availability` with status, label, source, checked timestamp, stale/cached flags, and public copy items. No patron data, borrower IDs, credentials, or raw checkout objects are returned. Due dates, when supplied by Koha, are projected without borrower details.

The native screen renders search results immediately, then makes one cancellable batch request to `/api/discovery/availability/?q=...&page=...`. The endpoint reads only the corresponding saved provider results and cannot be pointed at a caller-supplied Koha URL/record ID. Its guest allowance is a separate atomic 30/minute window, so checking one page does not consume another catalogue-search request. A copy-status outage preserves the native search cards.

Page-captured copy status is treated as current for at most 60 seconds. Older snapshots are visibly marked as last-reported data if they cannot be refreshed. Direct Koha lookups are cached for 60 seconds (unknown/error lookups for ten seconds), independently of the six-hour search cache. Only the configured `DISCOVERY_KOHA_SOURCE` prefix (default `QD-`) maps to local Koha bib IDs, and bibliographic ISBN/title must match before any copy data is accepted. Identical numeric IDs across unrelated catalogues cannot produce a false availability match. Missing checkout fields or `has_fulltext=true` never imply that a library copy is available.

The configured Koha server responded to authenticated read-only checks but returned empty biblio/item lists; the tested IITD biblio ID `294867` returned 404. Consequently the local Koha instance currently cannot confirm those IITD holdings. The UI explicitly says availability is unconfirmed unless actual page-supplied or matching Koha copy metadata exists. Loading the correct IITD Koha catalogue or configuring its actual item API is an outstanding data/integration prerequisite; this is not replaced with a guessed status.

References: [Playwright network response capture](https://playwright.dev/python/docs/network), [Koha item fields](https://raw.githubusercontent.com/Koha-Community/Koha/master/api/v1/swagger/definitions/item.yaml), [Summon availability response schema](https://developers.exlibrisgroup.com/summon/apis/availability/response/).
