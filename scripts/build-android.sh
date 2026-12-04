#!/usr/bin/env bash
set -euo pipefail
cd /home/baadalvm/libraryApp/mobile/android
export ANDROID_HOME=/home/baadalvm/libraryApp/.android-sdk
export GRADLE_USER_HOME=/home/baadalvm/libraryApp/.gradle-cache
./gradlew :app:assembleDebug -PreactNativeArchitectures=arm64-v8a --console=plain --max-workers=2 \
  -Dhttps.proxyHost=proxy21.iitd.ac.in -Dhttps.proxyPort=3128 \
  -Dhttp.proxyHost=proxy21.iitd.ac.in -Dhttp.proxyPort=3128 \
  '-Dhttp.nonProxyHosts=localhost|127.*|10.*|repo.iitd.ac.in' \
  -Dorg.gradle.internal.http.connectionTimeout=15000 \
  -Dorg.gradle.internal.http.socketTimeout=15000 "$@"
