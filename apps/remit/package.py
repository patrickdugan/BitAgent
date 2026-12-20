"""Build a recipient-only offline release. Only the help classifier is included."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
from hashlib import sha256

guide = Path(__file__).with_name("BitRemit.html").read_bytes().replace(b"\r\n", b"\n")
classifier = Path(__file__).with_name("language").joinpath("intent.js").read_bytes().replace(b"\r\n", b"\n")
assert b"</script" not in classifier.lower() and b"bitRemitIntent" in classifier
assert guide.count(b"/* bundled classifier */") == 1
guide = guide.replace(b"/* bundled classifier */", classifier + b"\n;")
instructions = """افتح ملف BitRemit.html في متصفحك بعد فكّ الضغط.
الدليل يعمل دون إنترنت. لا يحتاج إلى مفتاح أو تسجيل دخول.

Extract the ZIP and open BitRemit.html in a browser that runs JavaScript.
Tap English, then Español to switch languages. The guide works offline.
Keep passwords, API keys and recovery words private.
This guide cannot send funds or verify payments.
""".encode()
items = {"BitRemit.html": guide, "START.txt": instructions}
dest = Path("BitRemit.zip")
with ZipFile(dest, "w") as archive:
    for name, content in items.items():
        entry = ZipInfo(name, (2026, 12, 20, 0, 0, 0))
        entry.create_system = 3
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, content, compress_type=ZIP_DEFLATED, compresslevel=9)
with ZipFile(dest) as archive:
    assert archive.testzip() is None
    assert archive.namelist() == list(items)
    assert all(archive.read(k) == v for k, v in items.items())
print(dest.resolve(), dest.stat().st_size, sha256(dest.read_bytes()).hexdigest())
