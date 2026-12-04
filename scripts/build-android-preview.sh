#!/usr/bin/env bash
set -euo pipefail
cd /home/baadalvm/libraryApp/mobile/android
export ANDROID_HOME=/home/baadalvm/libraryApp/.android-sdk
export GRADLE_USER_HOME=/home/baadalvm/libraryApp/.gradle-cache
# Internal, test-key signed review APK with embedded JS. Source lint/type checks run separately.
./gradlew :app:assemblePreview -PreactNativeArchitectures=arm64-v8a --offline --console=plain --max-workers=2 \
  -x :app:lintVitalPreview -x :app:lintVitalReportPreview -x :app:lintVitalAnalyzePreview
