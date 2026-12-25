import re, sys, json, bisect, math
F = sys.argv[1]
CONV = sys.argv[2] if len(sys.argv) > 2 else "a"

pat = {
 "nauo": re.compile(rb"^#(\d+)=NEXT_ASSEMBLY_USAGE_OCCURRENCE\('([^']*)','[^']*','[^']*',#(\d+),#(\d+)"),
 "pds":  re.compile(rb"^#(\d+)=PRODUCT_DEFINITION_SHAPE\('[^']*','[^']*',#(\d+)\)"),
 "sdr":  re.compile(rb"^#(\d+)=SHAPE_DEFINITION_REPRESENTATION\(#(\d+),#(\d+)\)"),
 "cdsr": re.compile(rb"^#(\d+)=CONTEXT_DEPENDENT_SHAPE_REPRESENTATION\(#(\d+),#(\d+)\)"),
 "rr":   re.compile(rb"^#(\d+)=\(REPRESENTATION_RELATIONSHIP\('[^']*','[^']*',#(\d+),#(\d+)\)REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION\(#(\d+)\)"),
 "idt":  re.compile(rb"^#(\d+)=ITEM_DEFINED_TRANSFORMATION\('[^']*','[^']*',#(\d+),#(\d+)\)"),
 "a2p":  re.compile(rb"^#(\d+)=AXIS2_PLACEMENT_3D\('[^']*',#(\d+),#(\d+),#(\d+)\)"),
 "dir":  re.compile(rb"^#(\d+)=DIRECTION\('[^']*',\(([^)]*)\)\)"),
 "cp":   re.compile(rb"^#(\d+)=CARTESIAN_POINT\('[^']*',\(([^)]*)\)\)"),
 "vp":   re.compile(rb"^#(\d+)=VERTEX_POINT\('[^']*',#(\d+)\)"),
 "brep": re.compile(rb"^#(\d+)=MANIFOLD_SOLID_BREP\('([^']*)'"),
 "absr": re.compile(rb"^#(\d+)=(?:ADVANCED_BREP_SHAPE_REPRESENTATION|SHAPE_REPRESENTATION)\('([^']*)',\(([^)]*)\),#(\d+)\)"),
 "srr":  re.compile(rb"^#(\d+)=SHAPE_REPRESENTATION_RELATIONSHIP\('[^']*','[^']*',#(\d+),#(\d+)\)"),
}
D = {k: {} for k in pat}
D["nauo"] = {}
with open(F, "rb") as f:
    for line in f:
        if not line.startswith(b"#"): continue
        for k, rx in pat.items():
            m = rx.match(line)
            if not m: continue
            g = m.groups()
            i = int(g[0])
            if k == "nauo": D[k][i] = (g[1].decode(), int(g[2]), int(g[3]))
            elif k in ("dir", "cp"): D[k][i] = tuple(float(v) for v in g[1].split(b","))
            elif k == "brep": D[k][i] = g[1].decode("utf-8", "replace")
            elif k == "absr": D[k][i] = (g[1].decode("utf-8","replace"),
                                         [int(x[1:]) for x in g[2].split(b",") if x.strip().startswith(b"#")])
            else: D[k][i] = tuple(int(x) for x in g[1:])
            break
print("counts", {k: len(v) for k, v in D.items()}, file=sys.stderr)

def mat(aid):
    p, zd, xd = D["a2p"][aid]
    o = D["cp"][p]
    z = D["dir"][zd] if zd in D["dir"] else (0., 0., 1.)
    x = D["dir"][xd] if xd in D["dir"] else (1., 0., 0.)
    def norm(v):
        n = math.sqrt(sum(c * c for c in v)) or 1.0
        return tuple(c / n for c in v)
    z = norm(z)
    x = norm(tuple(x[i] - sum(x[j] * z[j] for j in range(3)) * z[i] for i in range(3)))
    y = (z[1]*x[2]-z[2]*x[1], z[2]*x[0]-z[0]*x[2], z[0]*x[1]-z[1]*x[0])
    return ([x, y, z], o)          # rows are the local axes in parent coords

def mul(A, B):
    (Ra, ta), (Rb, tb) = A, B
    R = [[sum(Ra[i][k] * Rb[k][j] for k in range(3)) for j in range(3)] for i in range(3)]
    t = tuple(ta[i] + sum(Ra[i][k] * tb[k] for k in range(3)) for i in range(3))
    return (R, t)

def inv(A):
    R, t = A
    Ri = [[R[j][i] for j in range(3)] for i in range(3)]
    ti = tuple(-sum(Ri[i][k] * t[k] for k in range(3)) for i in range(3))
    return (Ri, ti)

def apply(A, p):
    R, t = A
    return tuple(t[i] + sum(R[i][k] * p[k] for k in range(3)) for i in range(3))

def basis(aid):
    # columns = local axes expressed in the parent frame
    (ax, o) = mat(aid)
    R = [[ax[0][i], ax[1][i], ax[2][i]] for i in range(3)]
    return (R, o)

# which rep belongs to which product definition
rep_of_pd = {}
pds_of = {i: v[0] for i, v in D["pds"].items()}      # pds -> pd or nauo
for sid, (pdsid, rep) in D["sdr"].items():
    if pdsid in pds_of: rep_of_pd[pds_of[pdsid]] = rep

# rep -> list of (childRep, transform childRep->rep). The direction is taken
# from the occurrence itself rather than guessed: the NAUO names the parent
# and the child product, so whichever of the relationship's two reps is the
# parent's is the one being mapped into.
edges = {}
unresolved = 0
for cid, (rrid, pdsid) in D["cdsr"].items():
    if rrid not in D["rr"] or pdsid not in pds_of: continue
    nauo = pds_of[pdsid]
    if nauo not in D["nauo"]: continue
    _, pPD, cPD = D["nauo"][nauo]
    pRep, cRep = rep_of_pd.get(pPD), rep_of_pd.get(cPD)
    r1, r2, itd = D["rr"][rrid]
    a1, a2 = D["idt"][itd]
    if a1 not in D["a2p"] or a2 not in D["a2p"]: continue
    M1, M2 = basis(a1), basis(a2)
    if r2 == pRep and r1 == cRep:   parent, child, Mc, Mp = r2, r1, M1, M2
    elif r1 == pRep and r2 == cRep: parent, child, Mc, Mp = r1, r2, M2, M1
    else:
        unresolved += 1
        parent, child, Mc, Mp = r2, r1, M1, M2
    T = mul(Mp, inv(Mc)) if CONV == "a" else mul(inv(Mp), Mc)
    edges.setdefault(parent, []).append((child, T))
print("unresolved direction", unresolved, "of", len(D["cdsr"]), file=sys.stderr)

# reps that carry solids, directly or through SHAPE_REPRESENTATION_RELATIONSHIP
solid_of_rep = {}
for rid, (name, items) in D["absr"].items():
    s = [i for i in items if i in D["brep"]]
    if s: solid_of_rep[rid] = s
for sid, (a, b) in D["srr"].items():
    if b in solid_of_rep and a not in solid_of_rep: solid_of_rep[a] = solid_of_rep[b]
    if a in solid_of_rep and b not in solid_of_rep: solid_of_rep[b] = solid_of_rep[a]

roots = [r for r in edges if not any(r == c for v in edges.values() for c, _ in v)]
print("roots", roots, file=sys.stderr)

ident = ([[1.,0.,0.],[0.,1.,0.],[0.,0.,1.]], (0.,0.,0.))
place = {}
def walk(rep, T, depth=0):
    if depth > 12: return
    if rep in solid_of_rep:
        for s in solid_of_rep[rep]: place.setdefault(s, []).append(T)
    for c, Tc in edges.get(rep, []):
        walk(c, mul(T, Tc), depth + 1)
for r in roots: walk(r, ident)
json.dump({str(k): [[list(map(list, R)), list(t)] for R, t in v] for k, v in place.items()},
          open("step/placements_%s.json" % CONV, "w"))
print("placed solids", len(place), file=sys.stderr)
