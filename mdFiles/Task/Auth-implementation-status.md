Latest membership controls, Kerberos administrator login and configurable mappings: [Membership controls update](Membership-controls-update.md).

Latest UI, profile and account removal changes: [UI implementation](UI-profile-and-account-controls.md).

# Authentication, media and membership implementation

## Custom staff dashboard

URL: `http://10.17.9.161:8787/admin/`.

The dashboard uses custom login, templates, CSS and JavaScript. Django's default admin routes and app are removed. Dashboard login uses Kerberos with explicit dashboard authorization. The authorized administrator email is `appadmin@iitd.ac.in`; legacy local credentials in `.env` no longer authenticate dashboard sessions.

UI structure:

- `backend/templates/admin/base.html`: expandable sidebar and shared page layout.
- `backend/templates/admin/shared/`: shared CSS, JS and SVG icon partials.
- `backend/templates/admin/accounts_membership/`: application review and document-search HTML, CSS and JS.
- `backend/apps/administration/`: staff authentication, membership review, document search/download and routing.

Accounts & membership supports pending/correction/rejected/sync filters, entry-number search, directory comparison, category assignment, approval, correction/rejection comments, explicit Koha-cache refresh and pagination. Patron documents searches the verified entry number and shows photo, signature and generated application PDF together, including uploads made before registration submission. One ZIP download includes all available documents. Missing files are clearly marked. Only staff can search other patrons or download bundles. Staff pages and file responses prevent caching; no raw HTML templates can be fetched through the asset route.

## MinIO and disk layout

The existing `minio.service` installed by the user owns storage. The app does not install or start another MinIO server. Its S3 client connects to the configured local endpoint without routing requests through the outbound proxy.

Created private buckets:

| Bucket | Object key |
| --- | --- |
| `patron-photos` | `<VERIFIED_ENTRY_NUMBER>/photo.jpg` |
| `patron-signatures` | `<VERIFIED_ENTRY_NUMBER>/signature.jpg` |
| `patron-membership-forms` | `<VERIFIED_ENTRY_NUMBER>/membership_form.pdf` |

S3 bucket names use hyphens because underscores are not allowed. Ownership, bucket/key and metadata live in PostgreSQL's `media_store_patronfile` table, enabling grouped searches across all three buckets.

MinIO stores objects under `/data/library-media/minio` on `/dev/vdb1`. App temporary uploads and service logs use `/data/library-app/tmp` and `/data/library-app/logs`, owned by the app user. App services check that `/data` is mounted and writable before starting. The app never falls back to system-disk media storage.

The MinIO root/application connection values remain in `.env` with mode 0600. Run `backend/.venv/bin/python backend/manage.py initialize_media` to idempotently initialize buckets in another environment.

## Mobile and membership

Sign-in stays in the app. Kerberos credentials are forwarded through the backend's institutional OAuth bridge and are never persisted. Both User ID and institutional email were verified against the replica, including incorrect-password rejection. Exact identity checks reject the replica's unrelated-user fallback responses.

Registration has directory, personal details and documents steps. Required additional fields are mobile number, date of birth, gender, hostel address, permanent address and personal email. JPEG/PNG photo and signature uploads are checked and re-encoded, removing metadata. Submission produces a PDF with submitted details and both images. This is an application form, not a membership activation receipt.

LDAP-resolved profile data, Koha patron ID, validity date, card/category/library details and lookup timestamp are stored in PostgreSQL. Existing cached identities validate local membership dates without querying Koha at every login. Staff can explicitly refresh membership data. Koha patron categories are also cached locally for approval selectors.

Approval creates a durable, sequential Koha job. The worker checks for an existing card number before creating a patron and stores confirmed membership data. Failures retry after 30, 120 and 600 seconds before dead-letter status. Actual creation of a new patron was not exercised against live Koha to avoid inserting test patrons; creation/linking logic is covered through isolated tests. No test applications were approved against live Koha.

## Running services

User-level systemd services are installed and enabled; lingering is enabled for reboot/session persistence:

- `library-api.service`: Gunicorn API/custom dashboard on port 8787.
- `library-membership-worker.service`: sequential Koha approval worker.
- `library-identity-replica.service`: existing local test identity provider on port 9999.

Sources: `.setup/systemd/user/`. Reinstall using `scripts/install-user-library-services.sh`. Inspect with `systemctl --user status library-api library-membership-worker library-identity-replica`. The separate system `minio.service` remains under the user's server configuration.

## Verification

Twenty-one focused backend tests pass using rollback-only Django TestCase transactions; the configured DB role cannot create a test database. Tests cover authentication/session behavior, registration checks, cache/linking behavior, custom staff access, entry search, ZIP contents, asset allowlisting, image validation, ownership isolation and PDF creation.

A real MinIO integration test uploaded synthetic photo/signature files, submitted a registration, retrieved the generated PDF, found all three files via entry-number search and downloaded the ZIP. Anonymous S3 access was denied. All test objects were deleted and database records rolled back.

Live custom login and staff pages/assets returned successful HTTP responses. Live native sign-in retrieved directory data and logged out successfully. Django checks, migration consistency, TypeScript, JavaScript syntax and mobile lint pass. No device-level visual validation has been performed.

Offline debug and standalone preview Android builds now succeed using cached dependencies. The preview APK embeds JavaScript and icons for internal review without Metro. No Android device is connected, so visual/device validation remains pending.

## Broader original-plan features

Native passkeys/biometrics/PIN, secure persistent sessions, Redis, offline LDAP fallback, email/push notifications, Excel mapping imports, timed escalation/auto-approval, and activated membership receipts are not implemented in this increment. These are separate from the completed MinIO integration, custom dashboard and grouped document search.
