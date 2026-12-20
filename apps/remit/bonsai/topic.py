"""Optional CPU companion. Only explicit --download retrieves public weights."""
import argparse
import hashlib
import http.client
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import urllib.request

BASE = Path(__file__).resolve().parent
MODEL = "Ternary-Bonsai-2-2B-PTQ1_0.gguf"
SIZE = 429183456
SHA = "36061ad406df8a4903a6db005be350c50fabfaf717f9ef0acf4b76adcd9929fa"
REV = "a6032a5089ac27e96be3a80c7b42d1ad0bd89887"
URL = f"https://huggingface.co/prism-ml/Ternary-Bonsai-2-2B-gguf/resolve/{REV}/{MODEL}"
PORT = 52629

def verify(path):
    with path.open("rb") as f:
        if path.stat().st_size != SIZE or hashlib.file_digest(f, "sha256").hexdigest() != SHA:
            raise ValueError("unexpected model file")

def download(path):
    if path.exists():
        return verify(path)
    path.parent.mkdir(parents=True,exist_ok=True)
    if shutil.disk_usage(path.parent).free < SIZE+256*1024**2:
        raise ValueError("insufficient storage")
    with tempfile.TemporaryDirectory(dir=path.parent) as directory:
        part=Path(directory)/"weights.part"
        with urllib.request.urlopen(URL,timeout=90) as response, part.open("xb") as f:
            if not response.geturl().startswith("https://"):
                raise ValueError("expected HTTPS")
            while chunk:=response.read(1024**2):
                if f.tell()+len(chunk)>SIZE:
                    raise ValueError("unexpected download size")
                f.write(chunk)
        verify(part)
        if path.exists():
            raise FileExistsError(path)
        part.rename(path)

def classify(head, vector):
    if head["model_sha256"]!=SHA or head["labels"]!=["wallet","provider","receipt","support","clarify"]:
        raise ValueError("unexpected head")
    norm=math.sqrt(sum(x*x for x in vector))
    if len(vector)!=2048 or not math.isfinite(norm) or not norm:
        raise ValueError("invalid features")
    scores=[b+sum(x*w for x,w in zip(vector,row,strict=True))/norm
            for b,row in zip(head["bias"],head["weight"],strict=True)]
    return head["labels"][max(range(5),key=scores.__getitem__)]

def ask(text):
    # Fixed loopback, no redirects, no linked accounts.
    conn=http.client.HTTPConnection("127.0.0.1",PORT,timeout=60)
    try:
        conn.request("POST","/v1/embeddings",json.dumps({"input":[text],"model":"bonsai-2:2b"}),
                     {"Content-Type":"application/json"})
        res=conn.getresponse()
        if res.status!=200: raise RuntimeError("model response unavailable")
        return json.load(res)["data"][0]["embedding"]
    finally:
        conn.close()

def run(args):
    if args.download: download(args.model)
    verify(args.model)
    head=json.loads((BASE/"head.json").read_text())
    child=subprocess.Popen([args.server,"-m",args.model,"-c","2048","-t","4","-ngl","0",
        "--device","none","--parallel","1","--port",str(PORT),"--host","127.0.0.1",
        "--alias","bonsai-2:2b","--embedding","--pooling","last"],
        stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
        creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
    try:
        for _ in range(120):
            if child.poll() is not None: raise RuntimeError("model server exited")
            conn=http.client.HTTPConnection("127.0.0.1",PORT,timeout=2)
            try:
                conn.request("GET","/health")
                if conn.getresponse().status==200 and child.poll() is None: break
            except OSError: pass
            finally: conn.close()
            time.sleep(0.5)
        else: raise RuntimeError("startup timeout")
        print("Research labels only. Use synthetic text. Blank line exits.")
        while True:
            try: text=input().strip()
            except EOFError: return
            if not text: return
            if child.poll() is not None: raise RuntimeError("model server exited")
            print("clarify" if len(text)>140 else classify(head,ask(text)))
    finally:
        if child.poll() is None: child.terminate()
        child.wait(timeout=10)

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--download",action="store_true",help="fetch the pinned 429 MB model once")
    parser.add_argument("--model",type=Path,default=Path.home()/".cache"/"bitremit"/MODEL)
    parser.add_argument("--server",default="llama-server",help="PrismML llama-server executable")
    run(parser.parse_args())
