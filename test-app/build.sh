#!/usr/bin/env bash
# Zero-Gradle Android APK builder (inspired by simbasjungles/free-my-tv, MIT License).
# Uses only JDK 17+ and Android SDK build-tools 34 + platform android-34:
#   aapt2 -> javac -> d8 -> zipalign -> apksigner
set -euo pipefail
cd "$(dirname "$0")"

SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [ -z "$SDK" ]; then
  for d in "$HOME/Library/Android/sdk" "$HOME/Android/Sdk" /usr/local/lib/android/sdk \
           /opt/homebrew/share/android-commandlinetools /usr/lib/android-sdk; do
    if [ -d "$d/build-tools" ]; then SDK="$d"; break; fi
  done
fi
[ -n "$SDK" ] && [ -d "$SDK/build-tools" ] || { echo "Android SDK not found. Set ANDROID_HOME."; exit 1; }

BT="$SDK/build-tools/$(ls "$SDK/build-tools" | sort -V | tail -1)"
AJ="$(ls -d "$SDK"/platforms/android-34/android.jar 2>/dev/null || ls -d "$SDK"/platforms/android-*/android.jar | sort -V | tail -1)"
[ -f "$AJ" ] || { echo "Android platform android.jar not found in $SDK/platforms"; exit 1; }

JAVAC="${JAVA_HOME:+$JAVA_HOME/bin/}javac"
KEYTOOL="${JAVA_HOME:+$JAVA_HOME/bin/}keytool"

BUILD_DIR="build"
rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/res_compiled" "$BUILD_DIR/gen" "$BUILD_DIR/classes" "$BUILD_DIR/dex"

echo "Using build-tools: $BT"
echo "Using android.jar: $AJ"

# 1. Compile and link resources + AndroidManifest.xml
"$BT/aapt2" compile --dir res -o "$BUILD_DIR/res_compiled/res.zip"
"$BT/aapt2" link \
  -I "$AJ" \
  --manifest AndroidManifest.xml \
  --min-sdk-version 26 \
  --target-sdk-version 34 \
  --java "$BUILD_DIR/gen" \
  -o "$BUILD_DIR/unsigned.apk" \
  "$BUILD_DIR/res_compiled/res.zip"

# 2. Compile Java sources
find src "$BUILD_DIR/gen" -name "*.java" > "$BUILD_DIR/sources.list"
"$JAVAC" \
  --release 11 \
  -classpath "$AJ" \
  -d "$BUILD_DIR/classes" \
  @"$BUILD_DIR/sources.list"

# 3. Convert .class files to Dalvik bytecode (classes.dex)
CLASS_FILES=()
while IFS= read -r -d '' f; do CLASS_FILES+=("$f"); done < <(find "$BUILD_DIR/classes" -name "*.class" -print0)
"$BT/d8" --min-api 26 --lib "$AJ" --output "$BUILD_DIR/dex" "${CLASS_FILES[@]}"

# 4. Pack classes.dex into APK
(cd "$BUILD_DIR/dex" && zip -q -u ../unsigned.apk classes.dex)

# 5. Align APK
"$BT/zipalign" -f -p 4 "$BUILD_DIR/unsigned.apk" "$BUILD_DIR/aligned.apk"

# 6. Sign APK with a local ephemeral debug keystore (never committed to git)
KEYSTORE="$BUILD_DIR/debug.keystore"
if [ ! -f "$KEYSTORE" ]; then
  "$KEYTOOL" -genkeypair -v \
    -keystore "$KEYSTORE" \
    -storepass android -keypass android \
    -alias tvfreedom-debug \
    -keyalg RSA -keysize 2048 -validity 3650 \
    -dname "CN=TV Freedom Test,O=Local,C=US" >/dev/null 2>&1
fi

OUT_APK="TvFreedomTest.apk"
"$BT/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-pass pass:android \
  --ks-key-alias tvfreedom-debug \
  --key-pass pass:android \
  --out "$OUT_APK" \
  "$BUILD_DIR/aligned.apk"

"$BT/apksigner" verify "$OUT_APK"
ls -lh "$OUT_APK"
echo "Built $OUT_APK successfully!"
