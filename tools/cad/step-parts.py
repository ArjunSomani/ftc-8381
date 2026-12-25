import re, sys, json, bisect
F = sys.argv[1]
vp = {}            # vertex id -> point id
need = set()
solids = []        # (id, name)
rx_vp = re.compile(rb"^#(\d+)=VERTEX_POINT\('[^']*',#(\d+)\)")
rx_sb = re.compile(rb"^#(\d+)=MANIFOLD_SOLID_BREP\('([^']*)'")
rx_cp = re.compile(rb"^#(\d+)=CARTESIAN_POINT\('[^']*',\(([^)]*)\)\)")
with open(F, "rb") as f:
    for line in f:
        if not line.startswith(b"#"):
            continue
        m = rx_vp.match(line)
        if m:
            a = int(m.group(1)); b = int(m.group(2))
            vp[a] = b; need.add(b); continue
        m = rx_sb.match(line)
        if m:
            solids.append((int(m.group(1)), m.group(2).decode("utf-8", "replace")))
pts = {}
with open(F, "rb") as f:
    for line in f:
        if not line.startswith(b"#"):
            continue
        m = rx_cp.match(line)
        if m:
            i = int(m.group(1))
            if i in need:
                pts[i] = tuple(float(v) for v in m.group(2).split(b","))
solids.sort()
ids = [s[0] for s in solids]
buck = {i: [] for i in ids}
for v, p in vp.items():
    k = bisect.bisect_left(ids, v)
    if k < len(ids) and p in pts:
        buck[ids[k]].append(pts[p])
out = []
for sid, name in solids:
    P = buck[sid]
    if not P: continue
    xs = [p[0] for p in P]; ys = [p[1] for p in P]; zs = [p[2] for p in P]
    out.append({"id": sid, "name": name, "n": len(P),
        "mm": [round(min(xs),2), round(max(xs),2), round(min(ys),2), round(max(ys),2), round(min(zs),2), round(max(zs),2)],
        "in": [round((max(xs)-min(xs))/25.4,3), round((max(ys)-min(ys))/25.4,3), round((max(zs)-min(zs))/25.4,3)]})
json.dump(out, open("parts.json", "w"), indent=0)
print("solids", len(solids), "with points", len(out), "verts", len(vp), "pts", len(pts))
