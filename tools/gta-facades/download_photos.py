import json, os, hashlib, urllib.request, concurrent.futures as cf, time
UA={'User-Agent':'glencraft-facade-baker/1.0 (https://github.com/Whatever4567/glencraft)'}
ph={p['id']:p for p in json.load(open('cache/commons.json'))}
ids=sorted({m['photo'] for m in json.load(open('cache/matches.json'))})
def get(i):
    fn='cache/img/'+hashlib.md5(i.encode()).hexdigest()+'.jpg'
    if os.path.exists(fn): return 1
    for k in range(3):
        try:
            d=urllib.request.urlopen(urllib.request.Request(ph[i]['url'],headers=UA),timeout=60).read(); open(fn,'wb').write(d); return 1
        except Exception: time.sleep(3+4*k)
    return 0
with cf.ThreadPoolExecutor(4) as ex: print(len(ids),'photos, got',sum(ex.map(get,ids)))
