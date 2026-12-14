import numpy as np
def contains(poly,P):
  x=P[:,0];z=P[:,1];ins=np.zeros(len(P),bool);n=len(poly)
  for i in range(n):
    ax,az=poly[i];bx,bz=poly[(i+1)%n]
    c=((az>z)!=(bz>z))
    with np.errstate(divide='ignore',invalid='ignore'):
      xi=ax+(z-az)*(bx-ax)/(bz-az)
    ins^= c & (x<xi)
  return ins

# ---- v1.2.279 placement audit (Visualz): world/microcube/height-fix.json ----
# Decodes world/gta-buildings.bin.gz, matches world/microcube/buildings-ref.bin.gz by centroid (7 m, as brefApply does), samples
# Skulpter's 1 m nDSM tiles (gta-microcube-share/terrain/ndsm/1m, Scottish Public Sector LiDAR, OGL v3) inside each footprint and writes
# a height fix where buildings-ref has no medium+ height and the game is more than 3 m off the LiDAR roof (p90; median+1.1 when a tree canopy
# overhangs a small roof). Post-LiDAR new-build terraces (nDSM ~0, but present on Esri World Imagery) get 8.5 m. Footprint positions were
# checked against Esri World Imagery (reference only, no pixels kept) and agree to about 1 m, matching Skulpter's own ±1 m LiDAR fit.
# Usage: python3 bake-height-fix.py NDSM_DIR  (the five Dalmuir Court 'T' rows were added by hand from the same nDSM numbers)
