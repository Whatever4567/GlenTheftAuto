import osmium, json, sys
LAT0, LON0, LAT1, LON1 = 55.848, -4.4575, 55.9355, -4.21964126107074
NX, NZ, CELL = 3712, 2432, 4.0; WX, WZ = NX*CELL, NZ*CELL
KEEP=('building','building:levels','roof:shape','roof:levels','building:colour','building:material','shop','amenity','name','addr:street','height','roof:colour','office','tourism')
out=[]
class H(osmium.SimpleHandler):
    def area(self,a):
        t=a.tags
        if 'building' not in t: return
        try:
            for outer in a.outer_rings():
                o=[(n.lon,n.lat) for n in outer]
                lon=sum(p[0] for p in o)/len(o); lat=sum(p[1] for p in o)/len(o)
                if not (LAT0<=lat<=LAT1 and LON0<=lon<=LON1): return
                d={k:t[k] for k in KEEP if k in t}
                out.append([round((lon-LON0)/(LON1-LON0)*WX,1),round((LAT1-lat)/(LAT1-LAT0)*WZ,1),d]); return
        except Exception: return
H().apply_file(sys.argv[1],locations=True)
json.dump(out,open(sys.argv[2],'w')); print(len(out))
