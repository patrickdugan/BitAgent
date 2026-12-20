#!/usr/bin/env bash
# Linux CI test on a fresh disposable emulator.
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
export ANDROID_AVD_HOME="$RUNNER_TEMP/bitremit-avd"
mkdir -p "$ANDROID_AVD_HOME"
image='system-images;android-35;google_apis;x86_64'
sdkmanager --install "$image" >/dev/null
echo no | avdmanager create avd -n bitremit -k "$image" --device pixel_5
sudo setfacl -m "u:$USER:rw" /dev/kvm
emulator @bitremit -no-snapshot -no-window -no-audio -gpu swiftshader_indirect -no-boot-anim > "$RUNNER_TEMP/emulator.log" 2>&1 &
pid=$!
trap 'adb emu kill >/dev/null 2>&1 || true' EXIT
for i in {1..120}; do
  if ! kill -0 "$pid"; then tail -40 "$RUNNER_TEMP/emulator.log"; exit 1; fi
  if [[ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == 1 ]]; then break; fi
  sleep 2
done
adb shell input keyevent 82
adb install out/BitRemit-test.apk
adb shell am start -W -n org.bitagent.bitremit/.MainActivity
sleep 4
adb shell dumpsys activity activities | grep 'org.bitagent.bitremit/.MainActivity' > "$RUNNER_TEMP/activity"
adb exec-out screencap -p > out/home.png
adb shell uiautomator dump /sdcard/screen.xml
adb pull /sdcard/screen.xml out/home.xml
python3 - <<'PY'
import re, subprocess, xml.etree.ElementTree as ET
root=ET.parse('out/home.xml')
for node in root.iter('node'):
    if 'English' in (node.get('text'),node.get('content-desc')):
        a,b,c,d=map(int,re.findall(r'\d+',node.get('bounds')))
        subprocess.run(['adb','shell','input','tap',str((a+c)//2),str((b+d)//2)],check=True)
        break
else:
    raise RuntimeError("English toggle not found in Android accessibility tree")
PY
sleep 1
adb shell uiautomator dump /sdcard/screen.xml
adb pull /sdcard/screen.xml out/english.xml
adb exec-out screencap -p > out/english.png
grep -Fq 'What do you need?' out/english.xml
python3 - <<'PY'
import re, subprocess, xml.etree.ElementTree as ET
root=ET.parse('out/english.xml')
assert any('Find' in (n.get('text'),n.get('content-desc')) for n in root.iter('node')), "Missing offline search"
for node in root.iter('node'):
    if 'Español' in (node.get('text'),node.get('content-desc')):
        a,b,c,d=map(int,re.findall(r'\d+',node.get('bounds')))
        subprocess.run(['adb','shell','input','tap',str((a+c)//2),str((b+d)//2)],check=True)
        break
else:
    raise RuntimeError("Spanish toggle missing")
PY
sleep 1
adb shell uiautomator dump /sdcard/screen.xml
adb pull /sdcard/screen.xml out/spanish.xml
adb exec-out screencap -p > out/spanish.png
grep -Fq 'Qué necesitas' out/spanish.xml
echo "Android launch, search availability and Arabic to English to Spanish switching passed."
