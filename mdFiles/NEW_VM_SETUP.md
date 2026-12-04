# Initialize the library app on the new VM

This guide is for the dedicated Ubuntu Linux VM at `10.17.9.161`. It assumes the transferred project is at `~/libraryApp`; change the first `cd` command if you placed it elsewhere. Run these commands as your normal VM user, using `sudo` only for Ubuntu packages. The app continues to use SQLite in `backend/db.sqlite3`. No PostgreSQL database, Redis, or MinIO is needed for this prototype.

The mobile project is pinned to React Native **0.81.5**. Its Android build requests **API 36**, **Build Tools 36.0.0**, **NDK 27.1.12297006**, and **JDK 17** in `mobile/android/build.gradle`. React Native 0.81 requires Node **20.19.4 or newer**; this guide installs Node **22** locally in the project. Sources: [React Native 0.81 environment setup](https://reactnative.dev/docs/0.81/set-up-your-environment), [Android command-line tools](https://developer.android.com/studio), [Android SDK manager](https://developer.android.com/tools/sdkmanager).

## 1. Check the copied project and install Ubuntu prerequisites

```bash
cd ~/libraryApp
export PROJECT_ROOT="$(pwd)"
cat /etc/os-release
uname -m
ls mobile/package-lock.json backend/requirements.txt backend/manage.py
sudo apt update
sudo apt install -y git curl unzip zip ca-certificates build-essential python3 python3-venv python3-dev sqlite3 openjdk-17-jdk
java -version
javac -version
python3 --version
```

The Android commands below assume an x86-64 Linux VM. For ARM Linux, obtain the matching Android tools and adjust the SDK setup.

## 2. Install Node inside the project

The project uses its own nvm directory, so it does not depend on the old VM's Node installation or an Ubuntu `nodejs` package. The [nvm project](https://github.com/nvm-sh/nvm) publishes the pinned `v0.40.3` tag used here.

```bash
cd ~/libraryApp
export PROJECT_ROOT="$(pwd)"
export NVM_DIR="$PROJECT_ROOT/.nvm"
git clone --depth 1 --branch v0.40.3 https://github.com/nvm-sh/nvm.git "$NVM_DIR"
. "$NVM_DIR/nvm.sh"
nvm install 22
nvm alias default 22
node --version
npm --version
```

If `.nvm` already exists from an earlier setup, skip the `git clone` line and source `.nvm/nvm.sh`.

## 3. Install the Android SDK inside the project

The pinned command-line tools archive and checksum below are from the [Android download page](https://developer.android.com/studio). They avoid installing Android Studio on a headless VM. If you prefer Android Studio, install the same SDK components through its SDK Manager.

```bash
cd ~/libraryApp
export PROJECT_ROOT="$(pwd)"
export ANDROID_HOME="$PROJECT_ROOT/.android-sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export GRADLE_USER_HOME="$PROJECT_ROOT/.gradle-cache"
export JAVA_HOME="$(dirname "$(dirname "$(readlink -f "$(command -v javac)")")")"
mkdir -p "$PROJECT_ROOT/.setup/android" "$ANDROID_HOME/cmdline-tools"
curl -fL 'https://dl.google.com/android/repository/commandlinetools-linux-15859902_latest.zip' -o "$PROJECT_ROOT/.setup/commandlinetools-linux-15859902_latest.zip"
echo '4e4c464f145a7512b57d088ac6c278c03c9eea610886b35a5e0804e74eedf583  .setup/commandlinetools-linux-15859902_latest.zip' | sha256sum -c -
unzip -q "$PROJECT_ROOT/.setup/commandlinetools-linux-15859902_latest.zip" -d "$PROJECT_ROOT/.setup/android"
mv "$PROJECT_ROOT/.setup/android/cmdline-tools" "$ANDROID_HOME/cmdline-tools/latest"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"
sdkmanager --sdk_root="$ANDROID_HOME" 'platform-tools' 'platforms;android-36' 'build-tools;36.0.0' 'ndk;27.1.12297006' 'cmake;3.22.1'
sdkmanager --sdk_root="$ANDROID_HOME" --licenses
adb version
```

The download and `mv` lines are one-time steps. If `"$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"` already exists, skip those lines and run only `sdkmanager` for missing packages.

## 4. Recreate the mobile and backend dependencies

`node_modules` and `.venv` copied from the old VM can contain paths or native binaries for that machine. These commands replace them using the lockfile and backend requirements. The `rm -rf` line removes only generated Android build output that can contain old VM paths; it does not touch source files or SQLite. npm and Gradle caches stay under this project; Python packages stay in `backend/.venv`.

```bash
cd ~/libraryApp
export PROJECT_ROOT="$(pwd)"
export NVM_DIR="$PROJECT_ROOT/.nvm"
. "$NVM_DIR/nvm.sh"
nvm use 22
cd mobile
npm ci --cache "$PROJECT_ROOT/.npm-cache" --no-audit --no-fund
cd "$PROJECT_ROOT"
rm -rf mobile/android/.gradle mobile/android/build mobile/android/app/build
python3 -m venv --clear backend/.venv
backend/.venv/bin/python -m pip install --upgrade pip
backend/.venv/bin/python -m pip install -r backend/requirements.txt
```

Keep the transferred root `.env` if it contains your Koha URL and credentials. If it is absent, copy `.env.example` to `.env`, add the values, and keep it private:

```bash
cd ~/libraryApp
test -f .env || cp .env.example .env
chmod 600 .env
```

## 5. Check or initialize SQLite

If `backend/db.sqlite3` was transferred, keep it. The copy should already contain the 351 new arrivals and 167,538 e-books. Run migrations and check its integrity:

```bash
cd ~/libraryApp
backend/.venv/bin/python backend/manage.py check
backend/.venv/bin/python backend/manage.py migrate
sqlite3 backend/db.sqlite3 'PRAGMA integrity_check;'
sqlite3 backend/db.sqlite3 'PRAGMA journal_mode=WAL;'
backend/.venv/bin/python backend/manage.py shell -c "from library_api.models import NewArrival,Ebook; print('new arrivals:',NewArrival.objects.count(),'e-books:',Ebook.objects.count())"
```

If the SQLite file is missing or either table is empty, and `website_database.sql` was transferred, import only the required tables. The e-book importer streams its 99 MB COPY block in batches; it does not load the full 2.1 GB dump into memory:

```bash
cd ~/libraryApp
backend/.venv/bin/python backend/manage.py import_new_arrivals
backend/.venv/bin/python backend/manage.py import_ebooks
```

Run the import commands only when needed or when replacing the catalog with a newer dump. They replace their local SQLite tables.

## 6. Load the environment in each new terminal

Use this block in every terminal that runs Metro, Gradle, or ADB. It keeps Android and Node paths tied to the transferred project location.

```bash
cd ~/libraryApp
export PROJECT_ROOT="$(pwd)"
export NVM_DIR="$PROJECT_ROOT/.nvm"
. "$NVM_DIR/nvm.sh"
nvm use 22
export JAVA_HOME="$(dirname "$(dirname "$(readlink -f "$(command -v javac)")")")"
export ANDROID_HOME="$PROJECT_ROOT/.android-sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export GRADLE_USER_HOME="$PROJECT_ROOT/.gradle-cache"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"
```

## 7. Start the app

**Terminal 1: Django with two project-local workers**

```bash
cd ~/libraryApp
backend/.venv/bin/gunicorn --chdir backend --bind 127.0.0.1:8787 --workers 2 --threads 4 --worker-class gthread config.wsgi:application
```

Gunicorn distributes requests between these workers without installing or changing a system-level reverse proxy. The SQLite database uses WAL mode for concurrent reads. For backend code changes during development, stop Gunicorn with **Ctrl+C** and restart it. You can use `backend/.venv/bin/python backend/manage.py runserver 127.0.0.1:8787` instead when you want Django's automatic code reload.

**Terminal 2: Metro** (load the environment block from step 6 first):

```bash
cd ~/libraryApp/mobile
npm start
```

**Terminal 3: Android device** (load the environment block from step 6 first):

```bash
adb devices -l
adb reverse tcp:8081 tcp:8081
adb reverse tcp:8787 tcp:8787
cd ~/libraryApp/mobile
npm run android -- --no-packager
```

For wireless debugging, pair the phone with `adb pair PHONE_IP:PAIRING_PORT`, then use the *different* IP and port shown on the phone's main Wireless debugging screen with `adb connect PHONE_IP:DEBUGGING_PORT`. `adb devices -l` must show `device`. Repeat both `adb reverse` commands after reconnecting. The new VM IP `10.17.9.161` is the VM address for SSH; the debug app currently uses `127.0.0.1` on the phone through ADB port reversal. `http://localhost:8081` is Metro, not a web version of the app.

The project now includes `react-native-webview`, a native module. **Rebuild and reinstall the Android APK** with `npm run android`; a Metro reload of the old APK will not add WebView.

If no phone is connected, verify the native build and install it later:

```bash
cd ~/libraryApp/mobile/android
./gradlew :app:assembleDebug
# APK: ~/libraryApp/mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

## 8. Smoke checks

```bash
curl --noproxy '*' http://127.0.0.1:8787/api/health/
curl --noproxy '*' http://127.0.0.1:8787/api/ebooks/overview/
cd ~/libraryApp
backend/.venv/bin/python backend/manage.py test library_api
cd mobile
./node_modules/.bin/tsc --noEmit
npm test -- --watch=false --runInBand
```

The e-book list is paginated, and covers are fetched only for books shown in the app. Some ISBNs will not have an external cover, so those books use the designed text cover. Institutional provider pages may request a library sign-in inside the app's WebView.
