# UI, profile and account controls

Mobile screens now use a cobalt/white palette with a coral accent, native system typography and a bundled vector-source icon set. Welcome, sign-in, Home and Profile were restructured around consistent spacing and a clear primary action. Returning members land on Home. Profile supports refresh, personal/contact details, display name, bio, interests, consent and photo changes. Verified institutional identifiers and membership validity cannot be changed through the profile endpoint. Profile values are stored separately from submitted membership forms.

The Accounts & membership queue shows 20 compact rows per page with a separate Review page. A 100-application test confirms five pages and 20 review links per page. Entry-number search and status filters remain available.

Patron accounts has a dedicated Removal options page. Staff must type the verified entry number and choose app deletion, Koha deletion and document deletion independently. App deletion removes the login account, revokes sessions, cancels queued approvals and retains an archived identity for any retained documents. An archived identity cannot log in or silently recreate its app account. The page explains this retention behavior. Staff accounts cannot be removed through this flow.

Koha deletion verifies the card number and runs before app deletion. A Koha failure preserves the app account and media. File deletions use the recorded bucket and object keys. Each completed external step is written to an audit record, and recent actions are shown on the confirmation page for partial-failure recovery. No real accounts were deleted during development; external deletes are tested with mocks.

Validation: 27 focused backend tests passed, covering profiles, membership, media, custom admin, deletion/retention and a 100-application queue. TypeScript, changed-screen ESLint and the Android JavaScript bundle passed. The offline Android debug build succeeded. Debug APKs use Metro for JS updates. A standalone preview build succeeded with embedded JS/assets and the existing test signing key; it is for internal review, not app-store distribution. No Android device is connected, so on-device appearance and interaction remain unverified.

Icon sources live in `mobile/assets/icons/*.svg`, with bundled high-resolution PNG outputs for React Native. `scripts/render-mobile-icons.py` renders these assets using system librsvg/cairo. No additional native icon package is required.

Build the standalone package using `scripts/build-android-preview.sh`. It uses cached dependencies and omits unavailable Android release-lint artifacts for this internal review variant. TypeScript, ESLint and bundle checks run independently. The normal debug build remains available for Metro development.

Standalone artifact: `mobile/android/app/build/outputs/apk/preview/app-preview.apk` (arm64). Build succeeded and the embedded `assets/index.android.bundle` was verified. Use `adb install -r` to update the test app; keep `adb reverse tcp:8787 tcp:8787` for the local API. Android release-lint downloads are excluded only for this internal preview build.
