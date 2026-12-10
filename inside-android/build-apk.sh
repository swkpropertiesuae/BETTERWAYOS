#!/usr/bin/env bash
set -euo pipefail

# Reproducible pure-SDK build script for Betterway Inside Android APK
# Uses official Android SDK build-tools (aapt2, d8, zipalign, apksigner) + javac — zero external Maven downloads.

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="$ROOT_DIR/app"
SRC_DIR="$APP_DIR/src/main/java"
RES_DIR="$APP_DIR/src/main/res"
MANIFEST="$APP_DIR/src/main/AndroidManifest.xml"
OUT_DIR="${OUT_DIR:-$ROOT_DIR/build/outputs/apk/release}"
WORK_DIR="$ROOT_DIR/build/intermediates"
VERSION_NAME="${INSIDE_APP_VERSION:-1.0.0}"

ANDROID_SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/opt/android-sdk}}"
if [ ! -d "$ANDROID_SDK" ]; then
  echo "ERROR: Android SDK not found at $ANDROID_SDK" >&2
  exit 1
fi

# Pick newest installed platform >= 34 (prefer 35)
PLATFORM_JAR=""
for api in 35 36 34; do
  if [ -f "$ANDROID_SDK/platforms/android-${api}/android.jar" ]; then
    PLATFORM_JAR="$ANDROID_SDK/platforms/android-${api}/android.jar"
    break
  fi
done
if [ -z "$PLATFORM_JAR" ]; then
  echo "ERROR: No Android SDK platform (34/35/36) found under $ANDROID_SDK/platforms" >&2
  exit 1
fi

# Pick newest installed build-tools >= 34 (prefer 35.0.0)
BUILD_TOOLS=""
for bt in 35.0.0 34.0.0 35.0.1 36.0.0; do
  if [ -d "$ANDROID_SDK/build-tools/${bt}" ]; then
    BUILD_TOOLS="$ANDROID_SDK/build-tools/${bt}"
    break
  fi
done
if [ -z "$BUILD_TOOLS" ]; then
  BUILD_TOOLS="$(ls -d "$ANDROID_SDK"/build-tools/* 2>/dev/null | sort -V | tail -n 1 || true)"
fi
if [ -z "$BUILD_TOOLS" ] || [ ! -x "$BUILD_TOOLS/aapt2" ]; then
  echo "ERROR: Android SDK build-tools not found under $ANDROID_SDK/build-tools" >&2
  exit 1
fi

echo "==> Building Betterway Inside APK v${VERSION_NAME}"
echo "    SDK Platform : $PLATFORM_JAR"
echo "    Build Tools  : $BUILD_TOOLS"

rm -rf "$WORK_DIR" "$OUT_DIR"
mkdir -p "$WORK_DIR/res_flat" "$WORK_DIR/gen" "$WORK_DIR/classes" "$WORK_DIR/dex" "$OUT_DIR"

# 1. Compile all Android resources with aapt2
"$BUILD_TOOLS/aapt2" compile --dir "$RES_DIR" -o "$WORK_DIR/res_flat/resources.zip"

# 2. Link resources + manifest into base APK & generate R.java
"$BUILD_TOOLS/aapt2" link \
  -o "$WORK_DIR/unaligned.apk" \
  -I "$PLATFORM_JAR" \
  --manifest "$MANIFEST" \
  --java "$WORK_DIR/gen" \
  --min-sdk-version 26 \
  --target-sdk-version 35 \
  --version-code "${INSIDE_BUILD_NUMBER:-1}" \
  --version-name "$VERSION_NAME" \
  "$WORK_DIR/res_flat/resources.zip"

# 3. Compile Java sources (R.java + MainActivity.java) targeting Java 11 bytecode
find "$WORK_DIR/gen" "$SRC_DIR" -name '*.java' > "$WORK_DIR/sources.txt"
javac --release 11 \
  -classpath "$PLATFORM_JAR" \
  -d "$WORK_DIR/classes" \
  @"$WORK_DIR/sources.txt"

# 4. Convert .class files to Dalvik/ART classes.dex using d8
mapfile -t CLASS_FILES < <(find "$WORK_DIR/classes" -name '*.class')
"$BUILD_TOOLS/d8" \
  --release \
  --min-api 26 \
  --lib "$PLATFORM_JAR" \
  --output "$WORK_DIR/dex" \
  "${CLASS_FILES[@]}"

# 5. Package classes.dex into unaligned APK
(
  cd "$WORK_DIR/dex"
  zip -q -u "$WORK_DIR/unaligned.apk" classes.dex
)

# 6. Zipalign on 4-byte boundaries (required by Android 11+ / API 30+)
"$BUILD_TOOLS/zipalign" -f -p 4 "$WORK_DIR/unaligned.apk" "$WORK_DIR/aligned.apk"

# 7. Sign with official release keystore if provided, otherwise generate local preview keystore
KS_PATH="${ANDROID_KEYSTORE_PATH:-}"
KS_PASS="${ANDROID_KEYSTORE_PASSWORD:-}"
KEY_ALIAS="${ANDROID_KEY_ALIAS:-}"
KEY_PASS="${ANDROID_KEY_PASSWORD:-$KS_PASS}"

if [ -z "$KS_PATH" ] && [ -n "${ANDROID_KEYSTORE_BASE64:-}" ]; then
  KS_PATH="$WORK_DIR/release.jks"
  echo "$ANDROID_KEYSTORE_BASE64" | base64 --decode > "$KS_PATH"
fi

if [ -n "$KS_PATH" ] && [ -f "$KS_PATH" ]; then
  if [ -z "$KS_PASS" ]; then
    echo "ERROR: ANDROID_KEYSTORE_PASSWORD must be provided with release keystore." >&2
    exit 1
  fi
else
  if [ "${CI:-}" = "true" ] || [ "${BW_REQUIRE_RELEASE_SIGNING:-}" = "true" ] || [ "${ALLOW_EPHEMERAL_PREVIEW_KEYSTORE:-}" != "true" ]; then
    if [ "${CI:-}" = "true" ] || [ "${BW_REQUIRE_RELEASE_SIGNING:-}" = "true" ]; then
      echo "ERROR: Release keystore (ANDROID_KEYSTORE_PATH or ANDROID_KEYSTORE_BASE64) is required in CI/release mode." >&2
      exit 1
    fi
  fi
  echo "    Note: Local dev preview build — generating ephemeral signing key (never use for production release)."
  KS_PATH="$WORK_DIR/preview-inside.jks"
  KS_PASS="betterway-inside-preview-2026"
  KEY_ALIAS="betterway_inside"
  KEY_PASS="$KS_PASS"
  keytool -genkeypair -v \
    -keystore "$KS_PATH" \
    -storepass "$KS_PASS" \
    -keypass "$KEY_PASS" \
    -alias "$KEY_ALIAS" \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -dname "CN=Betterway Inside, OU=Betterway Mortgages LLC, O=Betterway Mortgages LLC, L=Dubai, C=AE" >/dev/null 2>&1
fi

FINAL_APK="$OUT_DIR/Betterway-Inside-Android-v${VERSION_NAME}.apk"
SIGN_ARGS=(
  sign
  --ks "$KS_PATH"
  --ks-pass "pass:${KS_PASS}"
  --key-pass "pass:${KEY_PASS}"
  --v1-signing-enabled true
  --v2-signing-enabled true
  --v3-signing-enabled true
  --out "$FINAL_APK"
)
if [ -n "$KEY_ALIAS" ]; then
  SIGN_ARGS+=(--ks-key-alias "$KEY_ALIAS")
fi
SIGN_ARGS+=("$WORK_DIR/aligned.apk")

"$BUILD_TOOLS/apksigner" "${SIGN_ARGS[@]}"

# 8. Verify APK signature & manifest metadata
"$BUILD_TOOLS/apksigner" verify --verbose "$FINAL_APK"
ls -lh "$FINAL_APK"
echo "==> Built & verified: $FINAL_APK"
