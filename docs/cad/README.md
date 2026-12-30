# The robot's CAD, measured

`parts.json` holds a bounding box for every solid in the team's Onshape
assembly, in the practice sim's own robot frame: **+x toward the intake face,
+y up from the TILE, +z to the robot's right**, origin on the robot's centre
at floor level, inches.

It is the authority for `src/lib/practice/robot-model.ts`. Before this
existed, every dimension in that file came from tracing pixels on CAD
screenshots, and several of them were wrong.

## Where it came from

The team exported `Full Assembly.step` from Onshape (HOOPS Exchange 2026.8,
AP242, millimetres). The file is about 250 MB and is not in this repository.
Two scripts in `tools/cad/` read it:

```bash
python3 -I tools/cad/step-parts.py "Full Assembly.step"
```

writes `parts.json`: one vertex bounding box per `MANIFOLD_SOLID_BREP`, in
that part's own frame. Vertices are found by ID locality, because this
exporter writes each solid's entities contiguously below its own ID.

```bash
python3 -I tools/cad/step-assembly.py "Full Assembly.step" b
```

writes `placements_b.json`: the transform placing each solid in the assembly.
It walks `NEXT_ASSEMBLY_USAGE_OCCURRENCE` for the parent and child of every
occurrence, finds that occurrence's `CONTEXT_DEPENDENT_SHAPE_REPRESENTATION`
and its `ITEM_DEFINED_TRANSFORMATION`, and composes down the tree.

The `b` argument picks the direction of that transformation. STEP allows it
to be read either way round and exporters disagree, so both are implemented
and the right one is the one whose assembly measures the size of the real
robot: `b` gives 17.5 by 16.2 by 17.6, against a robot that is 17.47 by 15.91
by 17.48. `a` gives 31.9 by 31.0 by 34.8, which is the model mirrored through
its own origin.

## What to trust

Each box is axis aligned in its part's own frame and then transformed, so **a
part mounted at an angle reads slightly larger than it is**. Sizes are right
to about a twentieth of an inch for anything square to the robot, and are an
upper bound otherwise.

Heights are measured from the lowest point in the assembly. A mecanum roller
bottoms out 0.04 above that, so heights carry about that much slack.

Fasteners and stickers are left out. Named parts worth knowing:

| Part | What it is |
| --- | --- |
| `Outer Plate`, `Inner Plate` | the four chassis plates |
| `Spinner Long`, `Spinner Short` | the three intake band cages |
| `RubberHolder` | the spiders holding each cage's bands out |
| `Undershooter` | the shooter scoop |
| `Turret Holder` | the plate the turret bearing sits on |
| `1628-0105-0001-Inner-Race`, `-Outer-Race` | the turret bearing |
| `5103 Gearbox Barrel` | the Yellow Jacket drive motors |
| `Tray`, `TrayWedge*`, `Wedge*` | the transfer |
| `3122-0004-0001-*-Case` | the camera |
| `Proboscis slider`, `Extension Arm`, `Pollen Ex Connector z` | the proboscis |

## Auditing the model against this file

Two directions, both worth running:

1. **Gaps.** For each CAD box, the distance from its centre to the nearest
   mesh. Anything over about 0.4 in is a part with nothing modelled near it.
   Do not use volumetric coverage: a CAD part's box is solid but the model
   draws walls, so a shell scores badly while being right.
2. **Invented geometry.** The same measure the other way round: a mesh whose
   centre has no CAD box within half an inch. This is the direction that
   found the rail along the top of the plate, which did not exist and had
   pushed the Control Hub half an inch off its measured place.

Measure in the robot's own frame, with both the robot's heading and the
turret's rotation zeroed. With the turret left where a running match put it,
every part the turret carries reads as invented.

Of the 233 distinct solid names in the file, 74 did not place. Nearly all of
those are `CAGE:1__Body*`, the individual rubber bands of the intake cages,
which is why the bands in the model have no CAD solid to sit near and should
be skipped in direction 2. Outside the intake, absence from this file is
good evidence that a part is not on the robot.

Audit every placement, not the first of each part. The file holds 586 of
them against 159 named parts, and a part placed four times, such as the
U-channels, can be right in one place and missing in three. Checking only
`boxes[0]` hid the second odometry pod entirely, which is on the same side
as the first rather than mirrored.
