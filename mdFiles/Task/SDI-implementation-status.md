# SDI personalization: implementation and operations

Implemented on 2026-12-01 with OpenAlex and existing local library sources. FAST and PressReader are excluded.

## 1. Picker UX and accessibility

The device review covered the subjects and research steps. The redundant Review choices link was removed. Navigation, filter, selection, edit, and detail controls now have larger touch targets. Research remains optional, with eight research-area suggestions and eight ranked search results. Selection counts and the primary action remain visible. The header collapses for keyboard search. Hardware Back closes sheets or returns to the preceding step. Coverage captions describe indexed resources rather than copy availability.

A missing development Babel refresh transform caused hook-count errors during live edits. The development-only react-refresh/babel plugin is now configured, Metro was restarted with its cache cleared, and the actual Metro transform was verified to emit refresh signatures. Test and production transforms do not enable this plugin. A fresh signed-in device pass is needed after the development restart; existing database selections were preserved.

## 2. Labels, aliases, and library curation

AcademicTerm retains its canonical OpenAlex ID and source label. Separate display_name, aliases, and summary fields support readable presentation and locally reviewed terminology. Staff can edit these at /admin/interest-labels/. Imports preserve staff overrides. Six common detailed topics have concise presentation defaults; the existing short subject/area labels remain available.

Source keywords remain searchable without being displayed as long lists. Staff aliases also participate in mapping. Missing-topic requests remain a separate staff review queue.

## 3. Document profiles and coverage

The SDI Resource projection covers the current Koha index, local e-books, and curated website new arrivals. It stores public title, author, subjects, description, access link, source identity, and a deduplication key. The first projection processed 356,173 records. ResourceTopic stores canonical term links, mapping method, evidence, rule weight, alert eligibility, and pre-ranking timestamp.

Mapping uses exact subject terms, word-bounded title/subject phrases, staff aliases, and conservative unique keyword phrases. Single-word terms and short acronyms do not scan arbitrary prose. Abstract-only and unreviewed keyword evidence can support discovery but cannot trigger alerts. Topic matches roll up to their research area and subject. Unknown records remain unmapped rather than receiving speculative semantic classifications. No embedding classifier or DDC/LCC crosswalk is claimed.

AcademicTerm.resource_count counts distinct mapped works from active projected records. Coverage has a timestamp and remains unknown before processing. Source suppression is checked against the actual source tables before serving feed/detail/inbox results, even between worker cycles.

Mapping quality must be assessed separately from coverage: rule weights are not calibrated probabilities. Export a deterministic 100-record sample for librarian review:

```bash
backend/.venv/bin/python backend/manage.py audit_sdi_mapping --output mdFiles/Task/SDI-mapping-audit.csv
```

The sample includes mapped/unmapped Koha books, e-books, and curated arrivals, with evidence and an intentionally blank review-verdict column. It is not a claim of 100% semantic accuracy.

## 4. For You recommendations

Home displays a short For You section and links to the full feed and alert inbox. Users can open the existing native book, e-book, and arrival detail screens. Search and general discovery remain accessible.

The feed reads small pre-ranked candidate sets per followed term, then merges and deduplicates them. It prioritizes explicit research interests, uses modest feedback adjustments, and balances subjects. Sparse narrow interests can receive clearly labeled More in [subject] fallback. No-interest cold starts are labeled as collection exploration. No borrowing history is fetched or inferred by this worker. The history toggle remains a separate opt-in preference, not a prerequisite for explicit-interest or explicit-feedback recommendations.

The optimized populated-database smoke check returned 12 recommendations in approximately 0.36 seconds for a synthetic profile, compared with about 4.76 seconds before the candidate-query optimization. This is a single local request measurement, not a load-test result.

## 5. Genuine arrivals and in-app alerts

States are pending, available, and retired. The first local baseline for each source is silent. Later first availability can create one Arrival per logical work. Repeated imports, metadata edits, additional copies, reappearances of processed records, and ISBN-10/ISBN-13 variants do not create a new event for the same known work.

New Koha bibliographies remain pending until fresh, non-truncated copy data explicitly indicates a usable copy (available/on loan/in-library use). Missing, stale, or unknown copy evidence does not establish availability. The initial Koha baseline is conservatively suppressed because historical acquisition/copy-transition timestamps are unavailable. E-books require a usable access URL; curated new arrivals require a non-future arrival date.

Only strong explicit matches can notify already opted-in users. When a subject has narrower selected interests, broader-subject fallback cannot trigger that interest's alert. Abstract/weak-keyword matches do not notify. AlertDelivery enforces per-user/event uniqueness; hourly notification groups prevent bulk imports from filling the inbox with separate messages. Read/unread state is per user. Hidden/not-relevant works and inactive source records are excluded from the visible inbox and unread counts. Newly enabling alerts does not replay historical arrivals.

The in-app inbox persists across sign-ins. Phone push notifications are not included. Notification timeliness depends on the source importer and the matching worker; instant is a processing preference rather than a promise to detect upstream changes before they enter the local catalogue.

## 6. Feedback and quality monitoring

Save/Unsave, More like this, Not relevant, Hide, and Reset feedback are stored per authenticated user. Hide and Not relevant remove a work across duplicate copies; Undo restores it. Save state and feedback remain consistent across duplicate representations. Saved resources support paging. Feedback never edits the user's selected subjects or interests.

Staff can monitor aggregate mapping coverage and feedback counts at /admin/sdi-quality/. These are explicit action counts, not click-through or recommendation-success metrics. App account removal deletes feedback, alert delivery records, notifications, interests, and topic requests while retaining the existing document archive identity where required.

## Running the worker

```bash
backend/.venv/bin/python backend/manage.py migrate
backend/.venv/bin/python backend/manage.py run_sdi
backend/.venv/bin/python backend/manage.py run_sdi --watch --interval 120
```

The managed library-sdi-worker.service is enabled with a 120-second pause between cycles. A PostgreSQL advisory lock prevents overlapping cycles. Existing source-import commands still govern when upstream catalogue changes enter local tables. The SDI worker itself does not perform a fresh full Koha catalogue import every two minutes. It does check copy readiness for a bounded number of newly observed Koha records, with retry backoff.

Service source: .setup/systemd/user/library-sdi-worker.service. The standard service installer includes this worker. Logs are available through journalctl --user -u library-sdi-worker.service. No user feed request invokes the upstream metadata importer or document classifier.

## API

All endpoints require an institutional session:

- GET /api/sdi/feed/?view=recommended|saved&offset=0
- GET /api/sdi/resources/{resource_id}/
- PUT /api/sdi/resources/{resource_id}/feedback/ with saved and/or preference
- GET /api/sdi/notifications/
- GET /api/sdi/notifications/{id}/?offset=0
- PATCH /api/sdi/notifications/{id}/ marks a group read

Notification IDs, saved lists, and feedback are scoped to the authenticated identity. No arbitrary patron ID is accepted.

## Verification

Final checks: 140 backend tests across SDI, accounts, staff administration, and discovery passed; all 20 mobile tests passed. TypeScript, targeted ESLint, Django system checks, migration consistency, and the offline Android debug build passed. The API and SDI worker are active. The initial collection baseline produced zero arrival events and zero notifications. The isolated PostgreSQL test server was stopped afterward.

Tests include exact mapping evidence, abstract-only alert exclusion, baseline and metadata-edit suppression, copy readiness and stale-data rejection, ISBN-10/13 deduplication, grouped private notifications, opt-in timing, narrow-topic fallback restrictions, source suppression before worker refresh, feedback undo, duplicate-work save consistency, saved paging, and staff-only quality monitoring. The audit CSV contains 100 stratified rows for semantic review.

APK: mobile/android/app/build/outputs/apk/debug/app-debug.apk. A final clean device pass remains pending while the connected phone is locked; the subjects and research screens were inspected earlier in this task, and the issues observed there were corrected.

## For You visual and explanation update

The 2026-12-02 cover-led redesign and the exact mapping/ranking rules are documented in [For You design and recommendation reasoning](For-you-design-and-recommendations.md). The full shelf and a real Why this explanation were inspected on the connected phone.
