# Run the library app on this VM

For first-time setup on the dedicated VM, use [NEW_VM_SETUP.md](NEW_VM_SETUP.md). Load its step 6 environment block in each terminal before running mobile commands. Run the commands below from `~/libraryApp` unless noted otherwise. This project uses SQLite in `backend/db.sqlite3`; these commands do not create PostgreSQL users or databases and do not start MinIO or Redis.

## 1. Start the Django API (terminal 1)

```bash
cd ~/libraryApp && backend/.venv/bin/python backend/manage.py migrate
cd ~/libraryApp/backend && .venv/bin/gunicorn -b 127.0.0.1:8787 -w 2 --threads 4 -k gthread config.wsgi:application
```

If this copied VM does not yet have Gunicorn, start the development server with `cd ~/libraryApp/backend && .venv/bin/python manage.py runserver 127.0.0.1:8787`. To enable the two-worker command, install Gunicorn only in the virtual environment: `cd ~/libraryApp && backend/.venv/bin/python -m pip install 'gunicorn>=23,<24'`. Stop one server before starting the other on port 8787.

### Run Gunicorn in the background

Use this if you want to close the terminal and manage the API with a PID file. Stop any foreground server on port 8787 with Ctrl+C first. Run each line separately:

```bash
cd ~/libraryApp/backend
mkdir -p run logs
.venv/bin/gunicorn -D -p run/gunicorn.pid --access-logfile logs/access.log --error-logfile logs/error.log --capture-output -b 127.0.0.1:8787 -w 2 --threads 4 -k gthread config.wsgi:application
```

From `~/libraryApp/backend`, manage only this project's Gunicorn master:

```bash
kill -0 "$(cat run/gunicorn.pid)" && echo "Gunicorn is running"
kill -HUP "$(cat run/gunicorn.pid)"     # Reload code and configuration gracefully
kill -TERM "$(cat run/gunicorn.pid)"    # Stop gracefully
tail -n 100 -f logs/error.log           # Server errors and startup messages
tail -n 100 -f logs/access.log          # HTTP requests
```

For a full restart, run the stop command, wait until the process exits, then run the start command again. The PID file is removed on a clean shutdown. Never use `pkill gunicorn` on a VM that hosts another app.

Check it from another terminal:

```bash
curl --noproxy '*' http://127.0.0.1:8787/api/health/
```

The API reads `KOHA_BASE_URL`, `koha_client_id`, and `koha_client_secret` from the root `.env`. The Koha connection can be checked with `curl --noproxy '*' http://127.0.0.1:8787/api/koha/libraries/`. At the time this guide was written, the VM's campus proxy returned an HTML error page for the demo Koha OAuth endpoint, and a direct connection timed out. A configured URL alone therefore does not yet mean Koha is reachable.

For a fresh setup, import arrivals once after migrations:

```bash
backend/.venv/bin/python backend/manage.py import_new_arrivals
```

`import_new_arrivals` reads only the `core_new_arrival` COPY block from `website_database.sql` and replaces that table in the project's SQLite database. It does not import the rest of the 2.1 GB dump. Run it again only when the dump changes. Check the results with `curl --noproxy '*' 'http://127.0.0.1:8787/api/new-arrivals/?page=1'`; details are at `/api/new-arrivals/ID/`. The API uses Django's local memory cache, and the app keeps a five-minute in-memory cache. The cover URL base is `WEBSITE_MEDIA_BASE_URL` in `.env`.

For a fresh database, also run `backend/.venv/bin/python backend/manage.py import_ebooks` once. It streams only `resources_ebook` into SQLite. Check the collection with `curl --noproxy '*' http://127.0.0.1:8787/api/ebooks/overview/`.

Book covers are served through `/api/new-arrivals/ID/cover/` so the phone uses the same `adb reverse tcp:8787 tcp:8787` connection as the API. Django caches each fetched image in local memory for 24 hours; no image storage service is required.

## 2. Start Metro (terminal 2)

```bash
cd ~/libraryApp/mobile
npm start
```

If this project's Metro is already running on port 8081, keep that terminal open and skip this step. `http://localhost:8081` is the Metro development server, **not a browser version of the app**. The screens appear inside the installed Android app. `mobile/App.tsx` mounts the navigator, screens are in `mobile/src/screens`, reusable UI is in `mobile/src/components`, and colors, fonts, and spacing are in `mobile/src/theme/index.ts`.

## 3. Attach an Android phone to this VM

For an already paired phone, run this helper from the project directory:

```bash
./scripts/connect-phone.sh
```

On the first run, enter the phone's IP address and current debugging port. The helper saves the IP in `.setup/phone-ip`. On later runs, press Enter to reuse that IP, then enter the new port. Choose `n` if the IP has changed. After connecting, it automatically forwards Metro (`8081`) and the Library API (`8787`) to the selected phone. Pair a new phone using the instructions below before running the helper.

### Wireless, Android 11 or newer

The phone and VM must be able to reach each other over the same network or VPN. On the phone, enable **Developer options → Wireless debugging → Pair device with pairing code**. The pairing screen shows an IP address, a *pairing port*, and a code. Run on the VM:

```bash
adb pair PHONE_IP:PAIRING_PORT
# Enter the pairing code when prompted.
```

Then read the phone's **Wireless debugging** main screen for its *debugging IP address and port* (this port is usually different from the pairing port):

```bash
adb connect PHONE_IP:DEBUGGING_PORT
adb devices -l
```

The device must show `device`, not `offline` or `unauthorized`. If the network blocks the connection, use USB passthrough to this VM or an Android emulator instead. Pairing a phone with your local laptop does not attach it to this remote VM.

If pairing succeeds but `adb connect` says **Connection refused**, return to the phone's main **Wireless debugging** screen and read its current **IP address & Port**. The pairing port closes after pairing, and the debugging port can change when Wireless debugging restarts. Retry `adb connect PHONE_IP:CURRENT_DEBUGGING_PORT`. You can remove a stale entry with `adb disconnect PHONE_IP:OLD_PORT`. `adb mdns services` may be empty on networks that block device discovery; manual connection still works if the current debugging port is reachable.

### USB, if the phone is physically connected to the VM

Enable **Developer options → USB debugging**, connect the cable, approve the prompt on the phone, then run:

```bash
adb devices -l
```

## 4. Forward the development ports and install the app (terminal 3)

```bash
cd ~/libraryApp/mobile
adb reverse tcp:8081 tcp:8081 && adb reverse tcp:8787 tcp:8787
ANDROID_HOME="$HOME/libraryApp/.android-sdk" \
ANDROID_SDK_ROOT="$HOME/libraryApp/.android-sdk" \
GRADLE_USER_HOME="$HOME/libraryApp/.gradle-cache" \
npm run android -- --no-packager
```

The two `adb reverse` commands let the phone reach Metro and the Django API while Django stays bound to the VM's loopback interface. Run them again after reconnecting the phone. The Android app's API address is `http://127.0.0.1:8787/api` for this reason.

Gradle dependencies and build files stay in this project's `.gradle-cache` and `mobile/android/build` directories. After installing a native dependency such as `react-native-webview`, run the Android install command again; Metro reload alone cannot update the installed APK.

## Useful checks

```bash
adb devices -l
adb reverse --list
cd ~/libraryApp/mobile && ./node_modules/.bin/tsc --noEmit
cd ~/libraryApp/mobile && npm test -- --watch=false --runInBand
cd ~/libraryApp && backend/.venv/bin/python backend/manage.py test library_api
```

Stop Django or Metro with **Ctrl+C** in their respective terminals. Gunicorn is installed in `backend/.venv`; no system-level service is required for this prototype.


# To unloack Codex Chat:
~/bin/fix-codex-lock.sh


# To connect to phone

./scripts/connect-phone.sh