# Measuring the practice sim

These drive the built site in a real browser and measure the 3D robot in its
own frame. They exist because the sim's geometry is only as good as what you
can measure about it, and eyeballing a render does not catch a part an inch
out of place.

Start the site first, on whatever port you pass:

    npm run build && npx next start -p 4020

Every script that reads the scene needs a debug hook in place, because the
three.js scene is otherwise private to the component:

    perl -0pi -e 's/(    g\.add\(turret\);\n    this\.turret = turret;)/$1\n    (window as unknown as Record<string, unknown>).__tf = this;/' src/components/practice/three-field.ts

Build, measure, then take it out again and rebuild before committing. Check
with `grep -c "__tf" src/components/practice/three-field.ts`, which must be 0.

| script | what it does |
| --- | --- |
| `bot.cjs dump` | writes every mesh's box to `$SP/meshes.json`, for comparing against `docs/cad/parts.json` |
| `bot.cjs ext` | the robot's extents, and anything outside the 17.47 by 15.91 footprint |
| `bot.cjs clash` | pairs of meshes whose boxes overlap by more than a cubic inch |
| `view.cjs 3d` / `view.cjs 2d` | a screenshot of either view |
| `routes.cjs` | loads all nine routes and reports page errors and failed requests |
| `auto-sweep.mts` | runs AUTO over N seeds: tips, LEAVE, PARK, and whether it ever strands itself |

Two things to know about the numbers.

`clash` counts boxes, and a box is a poor fit for a shell. The tray's annular
floor contains its own kerb, the turret's two rings are concentric, and the
shooter's arc sits in the mouth of a trough. Those show up every run and are
not defects. Read the list, do not chase the count.

`dump` must be taken with both the robot's heading and the turret's rotation
zeroed, which it does. With the turret left where a running match put it,
every part the turret carries reads as being in the wrong place.
