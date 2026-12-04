# Controlled academic interests and onboarding

Implemented with OpenAlex only. PressReader and FAST are not integrated.

## Stored data

`accounts.AcademicTerm` holds OpenAlex fields as subjects (`fields/17`), subfields as familiar research areas (`subfields/1702`), and detailed topics (`T...`). Both areas and detailed topics can be saved as canonical research interests. Each topic stores its description, keyword labels, parent subject, source hierarchy, source URL, and vocabulary checksum. User selections reference these canonical records through `Personalization.interests`; keywords are shared vocabulary data rather than duplicated in each user profile.

The bundled official snapshot contains 26 fields, 252 subfields, and 4,516 topics. The full detailed vocabulary is kept behind the picker; it is never rendered as a default topic list. It is pinned to the commit recorded in `backend/apps/accounts/data/openalex-source.txt`. Its keyword format is the snapshot's string list, not an assumed synonym field. Keywords help find topics; they are not automatically asserted to be exact synonyms. No user data is sent to OpenAlex.

## Import

```bash
backend/.venv/bin/python backend/manage.py migrate
backend/.venv/bin/python backend/manage.py import_academic_vocabulary
```

The default imports the bundled official snapshot without network requests. Repeating it updates canonical records without duplicating selections. All input is validated before an atomic write. Partial imports do not deactivate omitted terms or delete user selections.

To explicitly refresh from the API, configure `OPENALEX_API_KEY` in the command environment if required and run `import_academic_vocabulary --api`. `--file /path/to/topics.json` accepts a JSON list of OpenAlex Topic objects. API keyword objects and snapshot keyword strings are supported. Review a new snapshot before using it; upstream labels and hierarchy can change. The API shared-IP allowance was exhausted during implementation, so initial population used the official snapshot.

## User flow

After sign-in, membership setup takes precedence where required. The interest flow has three steps: subjects, optional research interests, and review/privacy. Subjects start with eight choices and an explicit browse-all control. Research starts with eight concise subfield-based areas, balanced across selected subjects; users can filter by subject or search for a specific topic. No topic pagination or infinite-scroll control is exposed. Primary actions and the selected count stay in a fixed footer. Selected items live in a separate removable list; review shows choices with edit links. The introductory header collapses while typing to leave room for search results and the keyboard.

Department mappings only reorder subject suggestions. Search ranks exact titles, title prefixes/token matches, exact keywords, and keyword token matches in that order. Matching requires words or word prefixes of at least three characters; short queries cannot match incidental substrings. Standard abbreviations such as NLP, AI, ML, HCI, IoT, and CFD are expanded. Results are capped at eight with a refinement prompt when more matches exist. Each result supplies a categorical match explanation and the matching term; no fabricated confidence percentages are displayed. Raw keyword lists are not shown on cards. Source labels are retained, with concise presentation labels for selected broad subjects and research areas. Detailed-topic descriptions are available through About.

Users may select up to five subjects and fifteen research interests, or skip. Removing a subject removes its associated interests. Limits, active status, canonical IDs, and parent relationships are validated server-side. Existing detailed-topic selections remain valid. Legacy free-text profile interests remain historical data and cannot be edited through `/auth/me/`.

History and SDI preferences default off. They remain separate from usage-statistics consent. Resource mapping, coverage counts, the For You feed, grouped in-app alerts, and explicit feedback are now implemented; see [SDI implementation and operations](SDI-implementation-status.md). No borrowing history is ingested by this worker.

## API

All endpoints require an institutional session and operate on its identity:

- `GET /api/auth/interests/vocabulary/?kind=subject|topic&q=...&subject=fields/17&offset=0`: bounded ranked search, repeated subject filters, department suggestions. Subjects return at most 26 choices, default research results return at most eight areas, and search returns at most eight matches plus `refine_search`. No research pagination is exposed.
- `GET /api/auth/interests/`: current canonical selections and preferences.
- `PUT /api/auth/interests/`: replace selections atomically with `subject_ids`, `topic_ids`, `alerts_enabled`, `history_enabled`, and `onboarding_status` (`completed` or `skipped`). Skip requires empty selections and both controls off.
- `POST /api/auth/interests/suggest/`: `{ "label": "Requested topic" }`; stored separately for staff review, never enters live selections.
- `GET /api/auth/me/` and authentication responses include `user.personalization` with selected terms and keyword labels.

Staff review is available at `/admin/topic-requests/` with the existing staff authorization and CSRF protection. Marking a request reviewed does not create a new canonical term. App account removal deletes preferences, selected-interest relations, and topic requests while retaining any document archive identity.

## Validation

Tests cover canonical persistence across sessions, keyword search, department suggestions, parent and limit validation, invalid update rollback, skip/default consent, inactive topics, session isolation, guest rejection, suggestion separation, repeatable imports, staff review, and account removal. Mobile tests cover onboarding selection/save, skip, and failed save recovery.

Validation on 2026-11-30: 40 account/staff backend tests and 14 mobile tests passed, including the new profiling coverage. TypeScript, targeted ESLint, Django system checks, and migration consistency checks passed. The configured application database was migrated and populated with 26 subjects and 4,516 topics, all with keyword data. Tests ran in a separate temporary PostgreSQL server, which was stopped afterward. The managed API was restarted and unauthenticated vocabulary access correctly returned HTTP 403.

The offline Android debug build also passed (`scripts/build-android.sh --offline`). APK: `mobile/android/app/build/outputs/apk/debug/app-debug.apk`.

UX revision: 45 backend tests and 16 mobile tests passed, including exact-match ranking, short-query noise rejection, bounded area suggestions, explicit subject expansion, and exclusion of raw keyword lists.

The redesigned Android debug build passed. The connected preview used an outdated development-server address; it was changed to localhost through the existing ADB tunnel and restarted. The phone locked before visual review could be completed. A fresh sign-in is needed after the development preview restart; saved backend selections are preserved.
