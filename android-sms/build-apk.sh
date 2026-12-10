#!/bin/bash
set -euo pipefail
root=$(cd "$(dirname "$0")" && pwd)
sdk=${ANDROID_HOME:-"$HOME/Library/Android/sdk"}
platform="$sdk/platforms/android-36/android.jar"
tools="$sdk/build-tools/36.0.0"
keystore=${APK_KEYSTORE:-"$HOME/.android/debug.keystore"}
output=${1:?Pass an absolute APK output path}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/classes" "$work/dex" "$(dirname "$output")"
javac --release 11 -classpath "$platform" -d "$work/classes" "$root"/app/src/main/java/com/kactstar/smsgateway/*.java
jar cf "$work/classes.jar" -C "$work/classes" .
"$tools/d8" --lib "$platform" --min-api 26 --output "$work/dex" "$work/classes.jar"
"$tools/aapt2" link -I "$platform" --manifest "$root/app/src/main/AndroidManifest.xml" -o "$work/unsigned.apk"
(cd "$work/dex" && zip -q "$work/unsigned.apk" classes.dex)
"$tools/zipalign" -f 4 "$work/unsigned.apk" "$work/aligned.apk"
"$tools/apksigner" sign --ks "$keystore" --ks-key-alias "${APK_KEY_ALIAS:-androiddebugkey}" --ks-pass "${APK_KEYSTORE_PASS_SPEC:-pass:android}" --out "$output" "$work/aligned.apk"
"$tools/apksigner" verify "$output"
