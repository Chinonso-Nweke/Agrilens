#!/usr/bin/env bash
# Run from mobile/ after `npx cap add android`. Adds the camera permission, the phone icon and the app colours.
set -euo pipefail
MANIFEST=android/app/src/main/AndroidManifest.xml
if ! grep -q "android.permission.CAMERA" "$MANIFEST"; then
  sed -i 's#<application#<uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n    <application#' "$MANIFEST"
fi
RES=android/app/src/main/res
# Use our own icon for every density (drop Capacitor's adaptive icon so the plain icon is used everywhere).
if command -v convert >/dev/null 2>&1; then
rm -rf "$RES"/mipmap-anydpi-v26 || true
for pair in mdpi:48 hdpi:72 xhdpi:96 xxhdpi:144 xxxhdpi:192; do
  d="${pair%%:*}"; px="${pair##*:}"
  mkdir -p "$RES/mipmap-$d"
  for n in ic_launcher ic_launcher_round ic_launcher_foreground; do
    convert ../public/icons/icon-512.png -resize "${px}x${px}" "$RES/mipmap-$d/$n.png"
  done
done
else
  echo "ImageMagick not found: keeping the default app icon"
fi

# Sign every build with the same key, so a new APK installs over the old one without uninstalling first.
# This is a sideload key kept in the repo on purpose. It is NOT for the Play Store.
cat >> android/app/build.gradle <<'GRADLE'

android {
    signingConfigs {
        debug {
            storeFile file('../../keystore/agrilens-debug.jks')
            storePassword 'agrilens'
            keyAlias 'agrilens'
            keyPassword 'agrilens'
        }
    }
}
GRADLE
