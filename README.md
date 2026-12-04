# Library app prototype

For VM startup and Android device pairing, see [RUN_COMMANDS.md](RUN_COMMANDS.md).

A React Native CLI mobile prototype and Django REST API. All project data and dependencies live under this folder. The backend uses PostgreSQL configured in the root `.env`. Authentication implementation and integration status are documented in [Auth implementation status](mdFiles/Task/Auth-implementation-status.md).

Native Library Discovery is accessible from Home search and Explore for guests and signed-in readers. It searches a saved PostgreSQL index of the configured Koha catalogue and includes native book details. Only copy availability is checked against Koha during normal app use. See [Koha catalogue search, import commands, and validation](mdFiles/Task/Koha-catalogue-search.md). Summon integration is retained for later and is not required for the active search.

## Run the API

```bash
cd /home/baadalvm/libraryApp
backend/.venv/bin/python backend/manage.py migrate
backend/.venv/bin/python backend/manage.py runserver 0.0.0.0:8787
```

The API provides institutional browser OAuth sign-in, registration review, local membership validation, and a Koha proxy. Secrets remain on the backend. Koha provisioning is pending integration.

On a fresh setup, run `backend/.venv/bin/python backend/manage.py import_new_arrivals` once after migrating the database.

## Run the Android app

```bash
cd /home/baadalvm/libraryApp/mobile
npm start
# In another terminal, with an Android emulator or device connected:
npm run android
```

The Android app reaches the local API through `adb reverse tcp:8787 tcp:8787`; see the run guide above. The app uses HTTP only for local prototype development.

The welcome screen offers sign in, create account, and guest access. The home screen links to the new arrivals list and book details, as well as Explore, Activity, and Profile. The importer reads only `core_new_arrival` from `website_database.sql` into the project's PostgreSQL database. The list and detail endpoints are `/api/new-arrivals/` and `/api/new-arrivals/<id>/`; responses use local Django memory caching, while the phone caches fetched pages and details for five minutes. Shared UI components are in `mobile/src/components`, screens are in `mobile/src/screens`, and colors, spacing, and fonts are set in `mobile/src/theme/index.ts`. Book covers use `WEBSITE_MEDIA_BASE_URL` from `.env` through the local `/api/new-arrivals/<id>/cover/` endpoint, which caches image bytes for 24 hours and shows a designed fallback if an image is unavailable. Koha locations load when the server URL and credentials work. Native Library Discovery uses configurable Summon providers; see its integration status for access requirements.

## Local setup from scratch

```bash
python3 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt
cd mobile && npm install
```

`mobile/assets/library-campus.png` is an original generated illustration inspired by an Indian campus library; it is not a photograph of IIT Delhi or a specific library.

## Custom staff dashboard and media

Open `http://10.17.9.161:8787/admin/`. Staff credentials are stored in `.env`. The sidebar provides membership approval and grouped patron document search. Search one entry number to retrieve photo, signature and application PDF together. Media is stored privately in MinIO on `/data`. See [implementation and service status](mdFiles/Task/Auth-implementation-status.md).

The app services are supervised with `systemctl --user`; source units are in `.setup/systemd/user/`. To recreate them, run `scripts/install-user-library-services.sh`. Android builds use `scripts/build-android.sh` and require working IITD outbound proxy authentication.

## Academic interests

OpenAlex subjects, research topics, and keywords are stored locally for controlled interest onboarding and Profile settings. See [User profiling implementation](mdFiles/Task/User-profiling.md) for imports, APIs, privacy preferences, and current scope.

The personalized For You feed, resource mappings, SDI inbox, and feedback are documented in [SDI implementation and operations](mdFiles/Task/SDI-implementation-status.md).
