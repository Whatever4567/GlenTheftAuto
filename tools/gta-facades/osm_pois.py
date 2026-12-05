import osmium, json, sys
LAT0, LON0, LAT1, LON1 = 55.848, -4.4575, 55.9355, -4.21964126107074
WX, WZ = 3712*4.0, 2432*4.0
out=[]
class H(osmium.SimpleHandler):
    def node(self,n):
        t=n.tags
        if not ('shop' in t or t.get('amenity') in ('pub','bar','cafe','restaurant','fast_food','bank','pharmacy','bookmaker','post_office','dentist','doctors','betting') or 'office' in t): return
        lat,lon=n.location.lat,n.location.lon
        if not (LAT0<=lat<=LAT1 and LON0<=lon<=LON1): return
        out.append([round((lon-LON0)/(LON1-LON0)*WX,1),round((LAT1-lat)/(LAT1-LAT0)*WZ,1),t.get('shop') or t.get('amenity') or 'office',t.get('name','')])
H().apply_file(sys.argv[1])
json.dump(out,open(sys.argv[2],'w')); print(len(out))
