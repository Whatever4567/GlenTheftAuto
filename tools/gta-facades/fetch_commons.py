import json, re, html, time, urllib.request, urllib.parse
UA={'User-Agent':'glencraft-facade-baker/1.0 (https://github.com/Whatever4567/glencraft)'}
OK_LIC = re.compile(r'^(CC BY(-SA)? \d\.\d|CC0|Public domain|PD)', re.I)
geo=json.load(open('commons-geo.json')); T=[g['title'] for g in geo]
def api(p):
    for k in range(4):
        try: return json.load(urllib.request.urlopen(urllib.request.Request('https://commons.wikimedia.org/w/api.php?'+urllib.parse.urlencode(dict(p,format='json')),headers=UA),timeout=60))
        except Exception as e: time.sleep(3+5*k)
out=[]; nh=0; nobj=0
for i in range(0,len(T),50):
    r=api({'action':'query','titles':'|'.join(T[i:i+50]),'prop':'revisions|imageinfo','rvprop':'content','rvslots':'main','iiprop':'url|size|mime|extmetadata','iiurlwidth':1280,'iiextmetadatafilter':'Artist|LicenseShortName|DateTimeOriginal'})
    for pg in (r or {}).get('query',{}).get('pages',{}).values():
        try:
            txt=pg['revisions'][0]['slots']['main']['*']; ii=pg['imageinfo'][0]
            if ii.get('mime')!='image/jpeg': continue
            md=ii['extmetadata']; lic=md.get('LicenseShortName',{}).get('value','')
            if not OK_LIC.match(lic): continue
            cam=re.search(r'\{\{Location(?: dec)?\|([-\d.]+)\|([-\d.]+)([^}]*)\}\}',txt,re.I)
            obj=re.search(r'\{\{Object location(?: dec)?\|([-\d.]+)\|([-\d.]+)([^}]*)\}\}',txt,re.I)
            if not cam: continue
            hd=re.search(r'heading:([-\d.]+)',cam.group(3))
            by=html.unescape(re.sub('<[^>]+>','',md.get('Artist',{}).get('value',''))).strip()[:80] or 'unknown'
            d={'id':pg['title'],'ll':[float(cam.group(1)),float(cam.group(2))],'heading':float(hd.group(1)) if hd else None,
               'obj':[float(obj.group(1)),float(obj.group(2))] if obj else None,'url':ii.get('thumburl'),'w':ii.get('width'),'h':ii.get('height'),
               'by':by,'lic':lic,'page':ii['descriptionurl'],'date':re.sub('<[^>]+>','',md.get('DateTimeOriginal',{}).get('value',''))[:10]}
            out.append(d); nh+=d['heading'] is not None; nobj+=d['obj'] is not None
        except Exception: pass
    time.sleep(0.3)
json.dump(out,open('cache/commons.json','w'))
print('commons usable',len(out),'with heading',nh,'with object loc',nobj,'heading or obj',sum(1 for d in out if d['heading'] is not None or d['obj']))
