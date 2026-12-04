# Membership controls update

## Account deletion

Deleting the app account removes its credentials, sessions, registration and editable profile. If documents are retained, their archived ownership record remains searchable, but it no longer blocks a later sign-up. Successful institutional authentication can create a fresh app account on that record and re-resolve membership from Koha. Explicitly restricted active user records remain restricted. Existing documents follow the deletion options selected by staff.

## User-facing errors

The mobile app no longer mentions Django, server startup or port numbers. Connection failures ask the user to check connectivity; invalid/non-JSON server responses and HTTP 5xx show a temporary service-unavailability message.

## Configurable course mapping

Membership → Course mappings at `/admin/course-mappings/` supports adding, updating and removing courses against cached Koha category codes. Matching ignores case, spaces and punctuation. Initial defaults:

| Koha category | Courses |
| --- | --- |
| UG | DUAL, BTech |
| PG | MSr, MBA, MTech |
| PHD | PhD |

Pending requests are rechecked when mappings change and when displayed. Category assignment uses the trusted directory course/programme, not a user-selected category. Unknown courses and edited identity details require individual review.

## Dashboard authentication

Staff sign-in now uses institutional Kerberos through the existing backend bridge. Both valid credentials and an explicit `DashboardAccess` grant are required. Local-password sessions cannot access staff routes. Grants are checked on every staff request, including staff document retrieval, and sessions expire after 24 hours.

The exact directory response for `appadmin@iitd.ac.in` returned User ID `admin`; this verified identity has been granted dashboard access. Sign in with that email and its Kerberos password. No password is stored in the app or this document.

Operators may grant or revoke another exact Kerberos User ID with:

```
backend/.venv/bin/python backend/manage.py grant_dashboard_access USER_ID
backend/.venv/bin/python backend/manage.py grant_dashboard_access USER_ID --revoke
```

## Navigation and bulk approval

The sidebar groups Accounts & membership, Patron documents, Patron accounts and Course mappings under Membership.

The queue supports select-page and individual selection, a live selection count and confirmation. Up to 100 explicitly selected IDs may be submitted. The server rechecks current status, active app access, directory consistency, current course mapping and all three document records. Ineligible requests are skipped and reported. Valid requests each create one durable Koha job; repeat submissions do not duplicate jobs or bypass manual review. Select-page applies only to the visible page. Choose 20, 50 or 100 rows per page to review and batch-select larger groups.

## Validation

32 focused rollback-only backend tests pass. New coverage includes deleted-account re-registration, course mapping CRUD, bulk exclusions and idempotency, Kerberos authorization, rejection of local-password sessions and immediate grant revocation. External patron/document deletion remains mocked. TypeScript, mobile API lint, Django checks, migration consistency and admin JavaScript syntax pass. Actual administrator Kerberos password entry was not tested by the agent; the exact directory identity and authorization grant were verified without requesting the user's password.

The standalone Android preview build succeeded with embedded JavaScript. Updated artifact: `mobile/android/app/build/outputs/apk/preview/app-preview.apk`. Staff services were restarted and health checks pass. No real patron accounts were deleted or bulk-approved during testing.
