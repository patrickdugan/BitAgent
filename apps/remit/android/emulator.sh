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
adb shell svc power stayon true
adb shell input keyevent 82
adb shell wm dismiss-keyguard
adb install --no-incremental out/BitRemit-test.apk
adb shell am start -W -n org.bitagent.bitremit/.MainActivity
python3 - <<'PY'
import re, subprocess, time, xml.etree.ElementTree as ET
def adb(*args):
    return subprocess.check_output(['adb',*args],timeout=25)
def wait(page,required,tap=None):
    for i in range(10):
        time.sleep(2)
        try:
            adb('shell','uiautomator','dump','/sdcard/screen.xml')
            xml=adb('exec-out','cat','/sdcard/screen.xml')
            root=ET.fromstring(xml)
        except (ET.ParseError,subprocess.SubprocessError):
            continue
        labels={s.strip():n for n in root.iter('node') for s in
                (n.get('text',''),n.get('content-desc','')) if s.strip()}
        print(page,i,sorted(labels),flush=True)
        if not all(s in labels for s in required):
            if i==4 and page=='home':
                adb('shell','wm','dismiss-keyguard')
                adb('shell','am','start','-W','-n','org.bitagent.bitremit/.MainActivity')
            continue
        open('out/'+page+'.xml','wb').write(xml)
        open('out/'+page+'.png','wb').write(adb('exec-out','screencap','-p'))
        if tap:
            a,b,c,d=map(int,re.findall(r'\d+',labels[tap].get('bounds')))
            adb('shell','input','tap',str((a+c)//2),str((b+d)//2))
        return
    open('out/failure.png','wb').write(adb('exec-out','screencap','-p'))
    raise RuntimeError('Missing controls on '+page)
wait('home',['English'],'English')
wait('english',['What do you need?','Find','Español'],'Español')
wait('spanish',['¿Qué necesitas?','Buscar'])
PY
echo "Android launch, search availability and Arabic to English to Spanish switching passed."
