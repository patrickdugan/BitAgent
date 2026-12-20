"""Train a small linear topic head on frozen Bonsai 2B last-token embeddings."""
from pathlib import Path
import argparse, csv, hashlib, json, subprocess, time, urllib.request, os
import numpy as np

ROOT = Path(__file__).resolve().parent
MODEL_SHA = "36061ad406df8a4903a6db005be350c50fabfaf717f9ef0acf4b76adcd9929fa"
LABELS = ["wallet","provider","receipt","support","clarify"]
PORT = 52629

def embeddings(texts):
    url=f"http://127.0.0.1:{PORT}/v1/embeddings"
    rows=[]
    for i in range(0,len(texts),8):
        batch=texts[i:i+8]
        req=urllib.request.Request(url,json.dumps(dict(input=batch,model='bonsai-2:2b')).encode(),
                                   {'Content-Type':'application/json'})
        with urllib.request.urlopen(req,timeout=90) as result:
            data=sorted(json.load(result)['data'], key=lambda x:x['index'])
        if [x['index'] for x in data] != list(range(len(batch))):
            raise ValueError('batch shape')
        rows.extend(x['embedding'] for x in data)
        if i%40==0: print(len(rows), 'embeddings',flush=True)
    X=np.asarray(rows,dtype=np.float64)
    if not np.isfinite(X).all() or (np.linalg.norm(X,axis=1)==0).any():
        raise ValueError('invalid features')
    return X/np.linalg.norm(X,axis=1,keepdims=True)

def fit():
    with (ROOT.parent/'language/train.tsv').open(encoding='utf8') as f:
        table=list(csv.reader(f,delimiter='\t'))
    train=[(t,r[0]) for r in table[1:] for t in r[1:]]
    prompts=json.loads(subprocess.check_output(['node','--experimental-strip-types','--input-type=module','-e',
       "import {prompts} from './language-probe.ts';console.log(JSON.stringify(prompts))"],cwd=ROOT.parent))
    dev=[(t,r[0]) for r in prompts for t in r[1:]]
    if set(t for t,_ in dev)&set(t for t,_ in train): raise ValueError('overlap')
    X=embeddings([t for t,_ in train+dev])
    n=len(train)
    mean=X[:n].mean(axis=0)
    Z=X-mean
    y=np.eye(len(LABELS))[[LABELS.index(y) for _,y in train]]
    w=Z[:n].T@np.linalg.solve(Z[:n]@Z[:n].T+0.1*np.eye(n), y-y.mean(axis=0))
    b=y.mean(axis=0)-mean@w
    head=dict(labels=LABELS,model_sha256=MODEL_SHA,pooling='last',normalization='l2',
              weight=np.round(w.T,7).tolist(),bias=np.round(b,7).tolist())
    preds=(X[n:]@np.array(head['weight']).T+head['bias']).argmax(axis=1)
    scores={}
    for i,key in enumerate(['en','ar','ar-PS','mixed']):
        wrong=[j+1 for j,((_,y),p) in enumerate(zip(dev[i::4],preds[i::4])) if LABELS[p]!=y]
        scores[key]=dict(n=len(prompts),exact=len(prompts)-len(wrong),misses=wrong,
                         missedSupport=sum(prompts[j-1][0]=='support' for j in wrong))
    (ROOT/'head.json').write_text(json.dumps(head,separators=(',',':'))+'\n',encoding='utf8',newline='\n')
    report={'train':n,'width':X.shape[1],'ridge':0.1,'development':scores}
    (ROOT/'scores.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8',newline='\n')
    print(report)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('server',type=Path)
    parser.add_argument('model',type=Path)
    args=parser.parse_args()
    with args.model.open('rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest()!=MODEL_SHA: raise ValueError('unexpected model')
    with open('embeddings-local.log','w') as log:
        p=subprocess.Popen([args.server,'-m',args.model,'-c','2048','-t','4','-ngl','0','--device','none',
                            '--parallel','1','--port',str(PORT),'--host','127.0.0.1','--alias','bonsai-2:2b',
                            '--embedding','--pooling','last'],stdout=log,stderr=log,
                            creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        try:
            for _ in range(60):
                if p.poll() is not None: raise RuntimeError('server failed')
                try:
                    with urllib.request.urlopen(f'http://127.0.0.1:{PORT}/health',timeout=1) as reply:
                        if reply.status==200: break
                except OSError: time.sleep(.5)
            else: raise RuntimeError('startup timeout')
            fit()
        finally:
            if p.poll() is None: p.terminate()
