# Koha catalogue search and native book details

## Active behavior

Discovery now uses `DISCOVERY_PROVIDER=koha`. The active search path has no Summon, Playwright, or Chromium dependency. The existing Summon adapters remain available for a later integration.

The configured Koha connection was tested with real authenticated, read-only requests on 2026-11-25. Bibliographic records, item records, embedded item status, and library names were returned successfully. The item API reported 286,255 copies. This is a copy count, not a count of distinct books.

Bibliographic metadata is imported once into the application's PostgreSQL database. Search and native book-detail requests read that saved index, including when Koha is unreachable. New keyword searches do not trigger new upstream metadata searches. Copy status is fetched separately from Koha's `/api/v1/biblios/{id}/items` endpoint and shared across app sessions using a short database-backed cache.

The initial import encountered a real Koha JSON serialization failure for bibliographic record `141453`. Its supported MARC XML representation remained readable. The importer now falls back to Koha's MARC XML representation for an affected page, verifies the `999$c` bibliographic ID, preserves MARC21 `942$n` OPAC suppression, and imports public bibliographic fields. The previously blocked title, *Kinetics of chemical reactions*, was successfully indexed through this path. No record is fabricated or silently substituted.

The initial import completed successfully: **188,284 records processed and 188,260 visible/searchable records saved**, through the final Koha bibliographic ID `250022`. Suppressed or untitled records account for the difference. The catalogue state is `ready`, rather than a partial import.

## Persistent index

`KohaBook` stores the source identity, Koha bibliographic ID, title, author, publisher, selected public metadata, searchable text/vector, import generation, visibility, and indexing time. A uniqueness constraint prevents duplicate books when the catalogue is refreshed. Source identity is derived from the configured Koha endpoint and client ID; another instance cannot accidentally reuse this catalogue.

A PostgreSQL GIN index on `search_vector` supports submitted keyword/prefix queries over title, author, publisher, ISBN, notes/abstract, and any supplied subjects. ISBNs are also indexed without separators. Pagination uses a deterministic title/Koha-ID ordering. Suppressed, untitled, and retired records are excluded from public results and detail endpoints. Book metadata is retained independently of query results, so different queries reuse the same indexed books.

The search response still follows the existing discovery contract, with `meta.source=koha`, `meta.indexed=true`, and an `index_complete` flag. A partially completed first import is explicitly indicated in the UI while more books are added. Missing/uninitialized catalogue state produces an unavailable response; a successfully imported empty catalogue or an unmatched query is a genuine successful empty result. Failed refreshes retain existing searchable books and mark the metadata as potentially stale.

No six-hour metadata expiry causes automatic Koha searches in this mode. Stored bibliography remains available until an explicit catalogue refresh changes it. Summon cache behavior is separate and inactive in Koha mode.

## Catalogue import and later updates

```bash
backend/.venv/bin/python backend/manage.py sync_koha_catalogue
```

The command uses bounded cursor pagination over bibliographic IDs, validates that IDs advance, upserts each committed page, and updates its full-text vectors. It keeps a durable checkpoint and source-level lease. Interrupted/failed imports resume from the last committed cursor by default; duplicate concurrent imports are rejected.

After a complete successful scan, previously saved books absent from the new generation are retired locally. A failed or unexpectedly empty refresh does not hide the existing catalogue. Importing new metadata does not erase saved copy-status snapshots. Only read operations are sent to Koha; nothing is created, edited, or deleted in the upstream library system.

Run the command again when the upstream catalogue metadata needs updating. To intentionally discard an interrupted scan's checkpoint and begin a new scan:

```bash
backend/.venv/bin/python backend/manage.py sync_koha_catalogue --restart
```

`--batch-size` accepts 1–1000 (default 1000). No recurring automation was installed. Catalogue metadata refresh is an operator action, separate from ordinary app searches and availability checks.

## API endpoints

- `GET /api/discovery/search/?q=python&page=1`: local indexed search, ten books per page. Existing validation, guest access, atomic 30/minute guest search allowance, secure proxy handling, and authenticated protections remain in place.
- `GET /api/discovery/books/{koha_biblio_id}/`: native detail metadata from PostgreSQL only. Returns the public book summary plus edition, publication place/year, pagination/size, series/volume, identifiers, subjects/language/description when supplied, and indexing/provenance timestamps. Hidden, retired, unknown, and different-source books return 404.
- `GET /api/discovery/availability/?q=python&page=1`: batch copy checks for the current locally indexed results. It does not refetch book metadata or perform an upstream catalogue search.
- `GET /api/discovery/books/{koha_biblio_id}/availability/`: copy check for one saved, visible Koha book. Callers cannot supply an arbitrary upstream URL or access records from a different configured source.

The existing separate atomic guest allowance for availability is shared by the page and individual-book availability endpoints. It does not consume a second search allowance for each result page. A 429 is not silently retried by the app.

## Copy availability

The importer supplies authoritative Koha IDs from the same source as the live item API. Subsequent copy checks therefore fetch **only items**, without another bibliographic metadata lookup.

Copy snapshots and their expiry/refresh leases are stored on the indexed book row, shared across Gunicorn workers and app sessions. Successful checks are reused for 60 seconds. Duplicate concurrent checks use a short lease rather than hitting Koha repeatedly. Failed checks use a ten-second shared backoff, preserving the original successful observation when one exists. Historical observations are visibly marked as last-reported/stale and are not displayed as freshly confirmed availability. A failure without history is unknown, not a claim that no copies are available.

Koha's actual `_status` array and explicit circulation/restriction fields determine availability. Withdrawn, lost, damaged, on-loan, restricted, not-for-loan, in-transit, held/recalled/bundled statuses are distinguished conservatively. Full-text access or absence of a checkout property never implies shelf availability.

The public projection contains status, location/library name, shelf/call number, accession barcode, and due date when supplied. Raw checkout objects, patron identifiers, private notes, authentication headers, and tokens are never returned to the mobile app. Paged item responses are combined within a bounded time/count budget; incomplete checks are labelled and cannot claim all copies are unavailable.

A real item check against indexed book `1` returned one withdrawn copy, its library/call number, and accession barcode. This confirmed that circulation status is sourced from Koha rather than inferred from saved bibliographic metadata.

## Native screens

`DiscoveryScreen` keeps the current application navigation and guest flow. Koha result cards have a **View book details** action and a tappable title. `KohaBookDetailScreen` renders the saved metadata natively, fetches availability independently, and provides **Refresh availability**. Refreshing copy status does not reload book metadata. A copy-status error leaves book details readable, and returning to search preserves the query, page, and loaded results.

`CopyAvailabilityPanel` provides consistent, timestamped copy status on cards and the detail screen. Large copy lists are expanded progressively. Any supplied external resource URL opens only in the existing in-app `ResourceWebScreen`; the title action opens native book details.

## Files

Created:

- `backend/apps/discovery/koha_client.py`
- `backend/apps/discovery/koha_index.py`
- `backend/apps/discovery/koha_marc.py`
- `backend/apps/discovery/koha_availability.py`
- `backend/apps/discovery/management/commands/sync_koha_catalogue.py`
- `backend/apps/discovery/migrations/0002_kohacataloguestate_kohabook.py`
- `backend/apps/discovery/test_koha_index.py`
- `mobile/src/features/discovery/CopyAvailabilityPanel.tsx`
- `mobile/src/features/discovery/KohaBookDetailScreen.tsx`
- `mdFiles/Task/Koha-catalogue-search.md`

Updated:

- `.env` (local provider selection; credentials preserved)
- `.env.example`
- `README.md`
- `backend/config/settings.py`
- `backend/apps/discovery/models.py`
- `backend/apps/discovery/views.py`
- `backend/apps/discovery/urls.py`
- `mobile/src/features/discovery/data.ts`
- `mobile/src/features/discovery/DiscoveryScreen.tsx`
- `mobile/__tests__/Discovery.test.tsx`
- `mobile/__tests__/App.test.tsx` (updated Guest Mode label and controlled animation timers)
- `mdFiles/Task/Discovery-implementation-status.md` (points to this current Koha implementation)

## Validation

PostgreSQL tests cover indexed title/prefix/author/publisher/ISBN search, pagination, repeated database-only searches/details with upstream calls forbidden, suppression/source boundaries, empty/uninitialized catalogues, upserts, metadata refresh without erasing copy history, failed/resumed imports, deletion reconciliation only after a complete scan, import leases, malformed pagination, MARC fallback/suppression, item-only requests, shared copy caching, expiry/outage fallback, paged copies, exclusion of borrower data, and concurrent copy-refresh deduplication.

Native tests cover opening detailed book metadata, refreshing only availability, returning to the existing search, and preserving readable metadata during a copy-status outage, in addition to the previous native search, cancellation, pagination, 429, WebView-link and guest navigation checks. The existing navigation smoke test now matches the current **Guest Mode** button and controls welcome-screen animation timers.

Live checks confirm authenticated Koha catalogue access, real indexed searches, real copy status, and HTTP detail/search responses. PostgreSQL `EXPLAIN` confirmed `discovery_koha_search_gin` is used. The feature is JavaScript-only on the mobile side, so an existing compatible development APK can load it from Metro without a new native dependency.

Final live checks returned HTTP 200 for `python` (68 matches, complete local index), page two (ten results), book detail, single-book availability, and all ten batch copy checks for page one. The first selected record (`229110`, *Advanced deep learning for engineers and scientists*) returned one available Koha copy. A second status request reused the saved snapshot with the same checked timestamp and `cached=true`. Tests also prohibit upstream metadata calls during repeat search/detail reads. The backend API was restarted with Koha mode active and remained healthy.

Final validation: **91 backend tests and 11 mobile tests passed**. TypeScript, targeted ESLint (zero warnings), Django system checks, and migration consistency checks passed. The isolated PostgreSQL test server was stopped after validation; the application database and healthy managed API remain running.

### Search relevance and minimal results (25 November 2026)

Search cards show only a cover, title, author, and availability. The entire card
opens the native book detail screen. Copy locations, call numbers, identifiers,
publication information, and resource links remain in details. URLs open in the
in-app WebView. ISBN covers reuse the existing fixed-host, cached Open Library
proxy; missing or failed images use a book icon rather than a fabricated cover.

Ranking now uses weighted PostgreSQL full-text vectors: title/subtitle (A),
author/subject/ISBN (B), publisher/series (C), and abstract/notes (D). Title equality,
contiguous title phrases, and all-token title matches take priority. Within each
tier, `ts_rank_cd` scores weighted matches with proximity and length normalization;
ties use title and Koha ID for repeatable pagination. All tokens must match.
Exact bibliographic matches exclude abstract-only incidental hits. When no core
match exists, broader metadata is searched. Final-token completion is a fallback
only when exact search has no matches (minimum three characters). This is lexical
retrieval, not semantic similarity or a claimed universal precision score.

The approach follows [PostgreSQL weighted text search and cover-density ranking](https://www.postgresql.org/docs/current/textsearch-controls.html)
and the field-priority principle described in [Elastic's combined-fields documentation](https://www.elastic.co/docs/reference/query-languages/query-dsl/combined-fields-query).
It uses PostgreSQL's cover-density implementation, not Elasticsearch BM25F.

Migration 0003 rebuilds all stored vectors from existing database metadata without
calling Koha. Future imports maintain the same vectors. Search and availability
use the same ranking function. Live API verification for `python`: 51 matches
(previously 68), led by *Introduction to python programming*, *Python machine
learning*, *Python for probability, statistics, and machine learning*, and *Deep
learning with Python*. This is a real query check, not a general relevance benchmark.
Regression tests cover incidental abstract hits, prefix noise, title phrase
ordering, all-token matching, deterministic pagination, cover record isolation,
minimal card content, detail navigation, and resource links in WebView.

Validation: 97 backend tests passed across discovery, library API, accounts, and
media storage; all 11 mobile tests passed. TypeScript, targeted mobile ESLint,
and migration consistency checks passed. API service active with zero restarts
reported after deployment. Live ISBN cover check returned 404 (placeholder path).
Physical-device visual verification was not performed in this session.

### Amazon ISBN cover fix

Discovery covers now use the same Amazon ISBN image endpoint as Koha's OPAC,
confirmed in the [Koha OPAC template](https://github.com/Koha-Community/Koha/blob/main/koha-tmpl/opac-tmpl/bootstrap/en/modules/opac-detail.tt).
978 ISBN-13s are converted to ISBN-10 with the correct check digit; 979 ISBNs
remain ISBN-13. Try up to three catalogue ISBNs, with Open Library as fallback.
The proxy validates actual image data and rejects tiny blank placeholders.
Images are cached in `backend/.catalogue_cover_cache` across workers/restarts
for seven days; temporary failures use a short backoff. Requests are bounded by
a 12-second lookup budget. Cover URLs are versioned to refresh previous failures.
The card contains the entire image and resets failed-image state when its URL changes.

Live verification: Koha book 141162, ISBN 9780815394372, returned HTTP 200 with
a 4,309-byte Amazon image; visually confirmed the cover title matches
*Introduction to Python Programming*. Discovery tests: 77 passed. Mobile tests:
11 passed, with TypeScript and targeted ESLint passing. Phone verification remains
outstanding. No Koha system preferences or catalogue records were changed.
