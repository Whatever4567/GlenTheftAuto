# GLX-GROUNDV2 asset builder: packs the Earth Accuracy v2 ground maps + detail textures into game files.
import os, json, numpy as np
from PIL import Image
SRC='/tmp/earth-handoff/ground/'; OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'world', 'cube-ground', 'gv2') + '/'
MATS=['grass','paving','road','carpark','path','planting','trees','ballast','platform']  # slots 0..8 ; material idx 10 -> slot 8
idx=json.load(open(SRC+'textures/index.json'))
# index map: palette PNG -> grey PNG, value = material index
im=Image.open(SRC+'dalmuir_ground_material_index_0p5m.png'); assert im.mode=='P'
a=np.array(im).astype(np.uint8); Image.fromarray(a, 'L').save(OUT+'gv2-index.png')
Image.open(SRC+'dalmuir_ground_tint_0p5m.png').convert('RGB').save(OUT+'gv2-tint.jpg', quality=92, subsampling=0)
def s2l(c): c=c/255.0; return np.where(c<=0.04045, c/12.92, ((c+0.055)/1.055)**2.4)
meta={'grid':{'x0':1604,'z0':2320,'size':640,'px':1280,'mpp':0.5},'slots':MATS,'atlas':{}}
for res,S in (('1k',1024),):   # only 1K atlases are shipped (2K would be 8192 px and ~100 MB)
    A=S*4; cell=A//3; inner=S; g=(cell-inner)//2
    for kind in ('albedo','normal'):
        atl=np.zeros((A,A,3),np.uint8)
        for s,m in enumerate(MATS):
            t=np.asarray(Image.open(SRC+f'textures/{m}_{kind}_{res}.jpg').convert('RGB'))
            assert t.shape[0]==S
            big=np.tile(t,(3,3,1)); o=S-g   # wrapped copy: centre tile plus g pixels of wrap on each side
            pad=big[o:o+inner+2*g, o:o+inner+2*g]
            cx=(s%3)*cell; cy=(s//3)*cell
            atl[cy:cy+pad.shape[0], cx:cx+pad.shape[1]]=pad
        q=90 if kind=='albedo' else 92
        Image.fromarray(atl).save(OUT+f'gv2-{kind}-{res}.jpg', quality=q, subsampling=0)
    meta['atlas'][res]={'size':A,'cell':cell,'inner':inner,'gutter':g}
for s,m in enumerate(MATS):
    t=np.asarray(Image.open(SRC+f'textures/{m}_albedo_2k.jpg').convert('RGB')).astype(float)
    meta.setdefault('mean_linear',[]).append([round(float(x),5) for x in s2l(t).reshape(-1,3).mean(0)])
    meta.setdefault('tile_m',[]).append(idx[m]['tile_metres'])
json.dump(meta,open(OUT+'gv2.json','w'),indent=1)
print(json.dumps(meta))
