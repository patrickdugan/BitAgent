#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:?Set ANDROID_HOME}}"
bt="$sdk/build-tools/36.0.0"
jar="$sdk/platforms/android-36/android.jar"
tmp="$(mktemp -d)"
trap 'rm -rf -- "$tmp"' EXIT
mkdir -p "$tmp/classes" "$tmp/assets" "$tmp/dex" out
python3 ../package.py
unzip -p BitRemit.zip BitRemit.html > "$tmp/assets/BitRemit.html"
test -s "$tmp/assets/BitRemit.html"
"$bt/aapt2" compile --dir res -o "$tmp/res.zip"
"$bt/aapt2" link -I "$jar" --manifest AndroidManifest.xml -A "$tmp/assets" -o "$tmp/app.apk" "$tmp/res.zip"
javac -encoding UTF-8 -source 8 -target 8 -classpath "$jar" -d "$tmp/classes" MainActivity.java
"$bt/d8" --min-api 26 --lib "$jar" --output "$tmp/dex" "$tmp/classes"/org/bitagent/bitremit/*.class
(cd "$tmp/dex" && zip -q "$tmp/app.apk" classes.dex)
"$bt/zipalign" -p -f 4 "$tmp/app.apk" "$tmp/aligned.apk"
keytool -genkeypair -keystore "$tmp/test.p12" -storepass android -alias test -keyalg RSA -keysize 3072 \
  -validity 365 -dname 'CN=BitRemit Test'
"$bt/apksigner" sign --ks "$tmp/test.p12" --ks-pass pass:android --out out/BitRemit-test.apk "$tmp/aligned.apk"
"$bt/apksigner" verify --verbose --print-certs out/BitRemit-test.apk
"$bt/zipalign" -c 4 out/BitRemit-test.apk
"$bt/aapt2" dump badging out/BitRemit-test.apk > "$tmp/info"
grep "package: name='org.bitagent.bitremit'" "$tmp/info"
grep "launchable-activity: name='org.bitagent.bitremit.MainActivity'" "$tmp/info"
if grep -q 'uses-permission' "$tmp/info"; then exit 1; fi
unzip -p out/BitRemit-test.apk assets/BitRemit.html | cmp "$tmp/assets/BitRemit.html" -
cp BitRemit.zip out/
(cd out && sha256sum BitRemit-test.apk BitRemit.zip | tee SHA256SUMS)
