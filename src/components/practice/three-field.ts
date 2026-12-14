/**
 * 3D driver-view renderer for the practice sim. It does NOT run the game; it
 * reads the same GameState the 2D view uses and draws it in Three.js from the
 * red alliance zone (driver's eye), so practice matches a real match view.
 *
 * Coordinate mapping: field (fx, fy) in inches -> world (x, z) centered on the
 * field (x = fx-72, z = fy-72), world +y is up. Engine heading h (field-plane
 * angle) -> mesh yaw = -h, so a mesh's local +x points along the field heading.
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { GameState } from "@/lib/practice/engine";
import { TIP_ANIM } from "@/lib/practice/engine";
import type { BotSpec } from "@/lib/practice/bots";
import {
  FIELD,
  HIVES,
  HIVE_PIVOT_HEIGHT,
  CELL_OPEN_W,
  CELL_OPEN_SLOPE,
  CELL_SHOULDER,
  cellPose,
  hiveRock,
  HIVE_ARM_REACH,
  CELL_TILT_COS,
  upSide,
  CELL_DEPTH,
  AFRAME_LEGS,
  FLOWERS,
  ROBOT_SIZE,
  LOADING_ZONE,
  RED_ALLIANCE_AREA,
  BLUE_ALLIANCE_AREA,
} from "@/lib/practice/field";
import { drawFieldStatic } from "./render";

const wx = (fx: number) => fx - FIELD / 2;
const wz = (fy: number) => fy - FIELD / 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export class Renderer3D {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private robot: THREE.Group;
  private turret: THREE.Group;
  private hiveGroups: THREE.Group[] = [];
  /** Per-hive content spheres sitting in each cell (neg/pos along z). */
  private hiveContent: { neg: THREE.Mesh[]; pos: THREE.Mesh[] }[] = [];
  private pieceMeshes: THREE.Mesh[] = [];
  private projMeshes: THREE.Mesh[] = [];
  /** Up to 4 POLLEN balls staged in each FLOWER's base, toggled by live count. */
  private flowerPollen: THREE.Mesh[][] = [];
  /** Up to 6 elements stacked in each FLOWER's top (deposited for scoring). */
  private flowerDeposited: THREE.Mesh[][] = [];
  private pollenGeo: THREE.SphereGeometry;
  private nectarGeo: THREE.SphereGeometry;
  private pollenMat: THREE.MeshStandardMaterial;
  private nectarMat: THREE.MeshStandardMaterial;
  private envMap: THREE.Texture;
  private bot: BotSpec;
  private container: HTMLElement;

  constructor(container: HTMLElement, bot: BotSpec) {
    this.container = container;
    this.bot = bot;
    const w = container.clientWidth || 640;
    const h = container.clientHeight || 480;

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    // Soft, physically plausible shadows + filmic tone mapping so bright metal
    // and emissive highlights roll off naturally instead of clipping to white.
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a0e17);
    this.scene.fog = new THREE.Fog(0x0a0e17, 240, 440);

    // Image-based lighting: a PMREM-prefiltered room environment gives every
    // metal and glass surface real reflections and soft ambient occlusion-like
    // fill, which is what sells the "photo" look more than any single light.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new RoomEnvironment();
    this.envMap = pmrem.fromScene(envScene, 0.04).texture;
    this.scene.environment = this.envMap;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(56, w / h, 1, 1200);
    this.setDriverCamera();

    // Lights: a low ambient (the env map supplies most of the fill), a warm key
    // with soft shadows, and a cool hemisphere rim so the field reads as a lit
    // arena rather than a flat render.
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.12));
    this.scene.add(new THREE.HemisphereLight(0xbcd3ff, 0x202430, 0.5));
    const key = new THREE.DirectionalLight(0xfff2e0, 2.6);
    key.position.set(-40, 120, 60);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.5;
    key.shadow.camera.left = -140;
    key.shadow.camera.right = 140;
    key.shadow.camera.top = 140;
    key.shadow.camera.bottom = -140;
    key.shadow.camera.far = 420;
    this.scene.add(key);
    // A dimmer fill from the opposite side softens the shadow terminator.
    const fill = new THREE.DirectionalLight(0x9fb8ff, 0.6);
    fill.position.set(80, 70, -50);
    this.scene.add(fill);

    this.buildFloor();
    this.buildWalls();
    this.buildHives();
    this.buildFlowers();
    this.robot = this.buildRobot(bot);
    this.turret = this.robot.getObjectByName("turret") as THREE.Group;
    this.scene.add(this.robot);

    // piece / projectile pools
    this.pollenGeo = new THREE.SphereGeometry(1.4, 12, 10);
    this.nectarGeo = new THREE.SphereGeometry(1.8, 12, 10);
    // Game pieces are foam balls: matte, no metal, a hint of sheen from the env.
    this.pollenMat = new THREE.MeshStandardMaterial({ color: 0xf2d04b, roughness: 0.82, metalness: 0, envMapIntensity: 0.4 });
    this.nectarMat = new THREE.MeshStandardMaterial({ color: 0xef6f6c, roughness: 0.82, metalness: 0, envMapIntensity: 0.4 });
  }

  /**
   * Camera in the RED alliance zone at driver eye height. Red's ALLIANCE wall is
   * the BOTTOM of the FIELD (y = 144, world +z), so the driver stands beyond it
   * and looks up the FIELD in -z, which is how our CELL mouth faces us at the
   * start of the match.
   */
  private setDriverCamera() {
    // Figure 9-2 and Figure 9-6: our ALLIANCE AREA is a 97" x 54" box on the
    // floor against the LEFT-hand wall (field x = 0), and our LOADING ZONE sits
    // at the top end of it, on the same wall. The DRIVE TEAM stages in that
    // area with the OPERATOR CONSOLES near the perimeter, so we stand on the
    // left wall right beside the LOADING ZONE, not at either end of the FIELD.
    const beside = LOADING_ZONE.y + LOADING_ZONE.h / 2 + 10 - FIELD / 2;
    // 50" back from the wall keeps us inside the 54" depth of the area, and
    // 70" is a standing driver's eye height plus the riser the OPERATOR
    // CONSOLE tables sit on.
    this.camera.position.set(-(FIELD / 2) - 50, 70, beside);
    // Look across at the HIVES rather than down on them: from the area the
    // A-FRAME is above your eyeline. Aiming at the middle of the FIELD keeps
    // both HIVES and our own starting TILE in frame the way a MATCH does.
    this.camera.lookAt(0, 12, 0);
  }

  private buildFloor() {
    const cv = document.createElement("canvas");
    cv.width = 1024;
    cv.height = 1024;
    const ctx = cv.getContext("2d")!;
    drawFieldStatic(ctx, 1024);
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    tex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.PlaneGeometry(FIELD, FIELD);
    // Foam field tiles: very rough, non-metallic, with only a faint environment
    // contribution so the markings stay readable and the surface reads as matte.
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.96, metalness: 0, envMapIntensity: 0.25 });
    const floor = new THREE.Mesh(geo, mat);
    // Lay the plane flat. That alone aligns the drawing: the texture's +u runs
    // along world +x (field +x) and, because three flips v, its top row lands at
    // world -z (field y = 0). So field (x, y) -> world (x - 72, y - 72).
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  private buildWalls() {
    const hH = 10;
    const t = 2;
    const add = (x: number, z: number, w: number, d: number, color: number) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, hH, d),
        // Field perimeter: coated aluminum extrusion, lightly glossy.
        new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.35, envMapIntensity: 0.8 }),
      );
      m.position.set(x, hH / 2, z);
      m.receiveShadow = true;
      this.scene.add(m);
    };
    // The coloured walls are the ones the ROBOTS start against, red at field
    // y = 144 and blue at y = 0. They are NOT where the DRIVE TEAMS stand: the
    // ALLIANCE AREAS are on the side walls (manual 9.5), drawn below.
    const half = FIELD / 2;
    add(0, half, FIELD, t, 0xef6f6c); // red starting wall
    add(0, -half, FIELD, t, 0x5296ff); // blue starting wall
    add(-half, 0, t, FIELD, 0x3a3f49); // left side, red ALLIANCE AREA behind it
    add(half, 0, t, FIELD, 0x3a3f49); // right side, blue ALLIANCE AREA behind it

    // The ALLIANCE AREAS themselves: taped boxes on the floor outside the
    // FIELD, where each DRIVE TEAM stages (Figures 9-2 and 9-6). Ours is the
    // red one, on the left wall, and this camera stands on it.
    for (const [area, color] of [
      [RED_ALLIANCE_AREA, 0xef6f6c],
      [BLUE_ALLIANCE_AREA, 0x5296ff],
    ] as const) {
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(area.w, 0.4, area.h),
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.92,
          metalness: 0,
          envMapIntensity: 0.3,
        }),
      );
      slab.position.set(wx(area.x + area.w / 2), -0.2, wz(area.y + area.h / 2));
      slab.receiveShadow = true;
      this.scene.add(slab);
    }
  }

  private buildHives() {
    // Manual 9.6 + Figures 9-9/9-10/9-11. A welded A-FRAME carries a pivot axis
    // 43.95" above the TILES. Two bi-stable CELLS hang 180 degrees apart on it,
    // so a TIP turns the HIVE half a turn and the up CELL ends up facing the
    // OTHER half of the FIELD. Each CELL is a closed tub with one open face: a
    // 20" x 14" house-shaped mouth tilted 30 degrees off vertical, its bottom
    // lip 53.5" up and its top lip 65.6".
    const legMat = new THREE.MeshStandardMaterial({
      color: 0xb9c0cc,
      roughness: 0.34,
      metalness: 0.92,
      envMapIntensity: 1.1,
    });
    const PIVOT_Y = HIVE_PIVOT_HEIGHT;
    const apex = new THREE.Vector3(0, PIVOT_Y, 0);
    for (const leg of AFRAME_LEGS) {
      const base = new THREE.Vector3(wx(leg.x), 0, wz(leg.y));
      const mid = base.clone().lerp(apex, 0.5);
      const len = base.distanceTo(apex);
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, len, 10), legMat);
      cyl.position.copy(mid);
      cyl.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        apex.clone().sub(base).normalize(),
      );
      cyl.castShadow = true;
      this.scene.add(cyl);
    }
    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.4, HIVES[1].x - HIVES[0].x + 10, 12),
      legMat,
    );
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, PIVOT_Y, 0);
    bar.castShadow = true;
    this.scene.add(bar);

    // The A-FRAME stands on a rail on the TILES rather than on four loose feet
    // (Figure 9-10), one each side joining that side's pair of legs.
    const span = Math.abs(AFRAME_LEGS[2].y - AFRAME_LEGS[0].y) + 6;
    for (const lx of [AFRAME_LEGS[0].x, AFRAME_LEGS[1].x]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.4, span), legMat);
      rail.position.set(wx(lx), 0.7, wz(72));
      rail.castShadow = true;
      rail.receiveShadow = true;
      this.scene.add(rail);
    }

    const OW = CELL_OPEN_W; // 20" across the base of the opening
    const SL = CELL_OPEN_SLOPE; // 14" base to apex
    const SH = CELL_SHOULDER; // 7.61" straight side before the gable
    const DEP = CELL_DEPTH; // 12.04" deep tub
    const PANEL = 0.35;
    const hw = OW / 2;
    const nectarGeo = new THREE.SphereGeometry(1.8, 14, 12);

    // Real clear polycarbonate: physical glass with transmission + thickness so
    // it refracts and picks up the env map, clearcoat for molded-plastic sheen.
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xeaf2fb,
      roughness: 0.06,
      metalness: 0,
      transmission: 0.92,
      ior: 1.49,
      thickness: 1.2,
      clearcoat: 0.6,
      clearcoatRoughness: 0.15,
      transparent: true,
      opacity: 1,
      envMapIntensity: 1.2,
      side: THREE.DoubleSide,
    });
    // The tub's back panel is the solid one, the face the AprilTags ride on.
    const backMat = new THREE.MeshStandardMaterial({
      color: 0xd6dbe4,
      roughness: 0.55,
      metalness: 0.1,
      envMapIntensity: 0.7,
      side: THREE.DoubleSide,
    });

    // The house outline of the CELL opening (Figure 9-11): a 20" base with
    // generously rounded bottom corners, straight sides up to the 7.61"
    // shoulder, then a gable to the apex at 14". The rounded base is what makes
    // the gable read: against two soft corners the apex is unmistakably a peak,
    // where a plain pentagon just looks like a box with its corners clipped.
    const CR = 2.6; // bottom corner radius
    const pts: [number, number][] = [];
    for (const [cx, from] of [
      [-hw + CR, Math.PI],
      [hw - CR, Math.PI * 1.5],
    ] as const) {
      for (let k = 0; k <= 5; k++) {
        const a = from + (Math.PI / 2) * (k / 5);
        pts.push([cx + Math.cos(a) * CR, CR + Math.sin(a) * CR]);
      }
    }
    pts.push([hw, SH], [0, SL], [-hw, SH]);
    // The corners that carry a full-depth extrusion: the two shoulders, the
    // apex, and the middle of each rounded base corner.
    const POSTS: [number, number][] = [
      [hw, SH],
      [0, SL],
      [-hw, SH],
      pts[2],
      pts[9],
    ];
    const outline = new THREE.Shape();
    outline.moveTo(pts[0][0], pts[0][1]);
    for (const q of pts.slice(1)) outline.lineTo(q[0], q[1]);
    outline.closePath();
    const faceGeo = new THREE.ShapeGeometry(outline);

    /** A tube of `len` laid along the edge from a to b, in the mouth plane. */
    const rim = (
      a: [number, number],
      b: [number, number],
      z: number,
      mat: THREE.Material,
      r = 0.62,
    ) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), mat);
      t.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z);
      t.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.PI / 2;
      t.castShadow = true;
      return t;
    };
    /** A ball filling the joint where two rim tubes meet at an angle. */
    const joint = (a: [number, number], z: number, mat: THREE.Material, r: number) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat);
      m.position.set(a[0], a[1], z);
      m.castShadow = true;
      return m;
    };

    HIVES.forEach((h, i) => {
      const allianceColor = i === 0 ? 0xef6f6c : 0x5296ff;
      const nectarMat = new THREE.MeshStandardMaterial({
        color: allianceColor,
        roughness: 0.82,
        metalness: 0,
        envMapIntensity: 0.4,
      });
      // The red/blue tube that frames both ends of the tub.
      const edgeMat = new THREE.MeshStandardMaterial({
        color: allianceColor,
        roughness: 0.3,
        metalness: 0.7,
        envMapIntensity: 1.0,
      });
      // The mouth rim catches the light: a little brighter and a little
      // self-lit, so the house outline stays legible from the driver station.
      const mouthMat = new THREE.MeshStandardMaterial({
        color: allianceColor,
        emissive: allianceColor,
        emissiveIntensity: 0.22,
        roughness: 0.26,
        metalness: 0.55,
        envMapIntensity: 1.2,
      });
      const g = new THREE.Group();
      g.position.set(wx(h.x), PIVOT_Y, wz(h.y));
      const content: { neg: THREE.Mesh[]; pos: THREE.Mesh[] } = { neg: [], pos: [] };

      // sgn = +1 builds the CELL whose mouth faces +field-y (world +z). A HIVE
      // is a rocker, and its two CELLS are MIRROR images of each other, not one
      // rotated 180 degrees about the pivot: Figure 9-9 lays a HIVE out flat
      // and both CELLS sit on the SAME side of the arm. That is what lets one
      // 60-degree rock land the second CELL exactly where the first one was,
      // facing the other ALLIANCE, because a mirror-symmetric body rotates into
      // its own mirror image. So the arms are opposite (sgn) but the offset off
      // the arm, and with it the slope of the mouth, is shared.
      for (const sgn of [-1, 1]) {
        const cell = new THREE.Group();
        // Local frame of the tub: x across the opening, y up the slope from the
        // bottom lip, z out through the opening. The opening leans 30 degrees
        // off vertical, bottom lip 53.5" up and top lip 65.6" (Figure 9-10).
        // Mirroring flips the across-the-mouth axis too, which keeps the frame
        // right-handed. The house outline is symmetric about its centre line,
        // so the flip itself is invisible. The pose comes from the physics so
        // the two views cannot drift apart.
        const pose = cellPose(sgn);
        const nW = new THREE.Vector3(...pose.n);
        const tW = new THREE.Vector3(...pose.t);
        const xW = new THREE.Vector3(...pose.x);
        cell.setRotationFromMatrix(new THREE.Matrix4().makeBasis(xW, tW, nW));
        cell.position.set(...pose.o);

        // Walls: one panel per edge of the house outline, so the tub really is
        // house-shaped and carries its two gable panels, rather than being a
        // plain box with the corners missing.
        for (let k = 0; k < pts.length; k++) {
          const a = pts[k];
          const b = pts[(k + 1) % pts.length];
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const w = new THREE.Mesh(new THREE.BoxGeometry(len, PANEL, DEP), glassMat);
          w.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -DEP / 2);
          w.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]);
          cell.add(w);
        }
        // Solid back panel: the floor the elements rest on once the CELL is up.
        const back = new THREE.Mesh(faceGeo.clone(), backMat);
        back.position.z = -DEP;
        back.receiveShadow = true;
        cell.add(back);

        // Tube frame round BOTH ends of the tub. The mouth rim is the fat,
        // bright one a driver actually picks the CELL out by (Figure 9-11); the
        // rim round the bottom face is thinner and sits in shadow.
        const MOUTH_R = 0.85;
        const BACK_R = 0.55;
        for (let k = 0; k < pts.length; k++) {
          const a = pts[k];
          const b = pts[(k + 1) % pts.length];
          cell.add(rim(a, b, 0, mouthMat, MOUTH_R));
          cell.add(rim(a, b, -DEP, edgeMat, BACK_R));
          cell.add(joint(a, 0, mouthMat, MOUTH_R));
          cell.add(joint(a, -DEP, edgeMat, BACK_R));
        }
        // A full-depth extrusion down each real corner, the apex included, so
        // the gable has a ridge running back from its peak.
        for (const a of POSTS) {
          const post = new THREE.Mesh(
            new THREE.CylinderGeometry(0.55, 0.55, DEP, 8),
            edgeMat,
          );
          post.position.set(a[0], a[1], -DEP / 2);
          post.rotation.x = Math.PI / 2;
          cell.add(post);
        }

        // The AprilTag plate on the outside of the back panel: a white board
        // with two dark tags, which is what a ROBOT's camera looks for.
        const board = new THREE.Mesh(
          new THREE.BoxGeometry(13, 0.3, 4.6),
          new THREE.MeshStandardMaterial({ color: 0xf4f6fa, roughness: 0.85 }),
        );
        board.position.set(0, -PANEL / 2 - 0.2, -DEP / 2);
        cell.add(board);
        for (const dx of [-3.2, 3.2]) {
          const tagMesh = new THREE.Mesh(
            new THREE.BoxGeometry(3.4, 0.2, 3.4),
            new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.95 }),
          );
          tagMesh.position.set(dx, -PANEL / 2 - 0.4, -DEP / 2);
          cell.add(tagMesh);
        }

        // Elements resting on the back panel once this CELL is the up one.
        const dots: THREE.Mesh[] = [];
        for (let k = 0; k < 8; k++) {
          const d = new THREE.Mesh(nectarGeo, nectarMat.clone());
          const col = (k % 4) - 1.5;
          const row = k < 4 ? 0 : 1;
          d.position.set(col * 4.4, 2.6 + row * 4.2, -DEP + 2);
          d.visible = false;
          cell.add(d);
          dots.push(d);
        }
        if (sgn < 0) content.neg = dots;
        else content.pos = dots;
        cell.name = sgn < 0 ? "cellNeg" : "cellPos";
        g.add(cell);
      }

      // The rocker arm the two CELLS hang off: a straight bar through the
      // pivot, reaching both arm tips, lying 30 degrees above horizontal.
      const arm = new THREE.Mesh(
        new THREE.BoxGeometry(3, 1.2, HIVE_ARM_REACH * 2),
        legMat,
      );
      arm.rotation.x = -Math.asin(CELL_TILT_COS);
      arm.castShadow = true;
      g.add(arm);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 4.4, 14), legMat);
      hub.rotation.z = Math.PI / 2;
      g.add(hub);

      this.hiveContent.push(content);
      this.hiveGroups.push(g);
      this.scene.add(g);
    });
  }

  private buildFlowers() {
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x3f7d4a, roughness: 0.7 });
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x6fc37f, roughness: 0.6 });
    const cupMat = new THREE.MeshStandardMaterial({ color: 0x2e6b3b, roughness: 0.7, side: THREE.DoubleSide });
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x24402b, roughness: 0.8 });
    const pollenMat = new THREE.MeshStandardMaterial({ color: 0xf2d04b, roughness: 0.5 });
    const pollenGeo = new THREE.SphereGeometry(1.4, 10, 8);
    for (const fl of FLOWERS) {
      // stem
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, 21.5, 10), stemMat);
      pole.position.set(wx(fl.x), 21.5 / 2, wz(fl.y));
      pole.castShadow = true;
      this.scene.add(pole);
      // top opening (~4" diameter): a short open cup with a guiding rim, at 21.5"
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.0, 3, 16, 1, true), cupMat);
      cup.position.set(wx(fl.x), 21.5 + 1, wz(fl.y));
      this.scene.add(cup);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.5, 8, 16), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(wx(fl.x), 21.5 + 2.5, wz(fl.y));
      this.scene.add(ring);
      // lower ring on the floor (where POLLEN sits, retrievable by the robot)
      const base = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.8, 16), baseMat);
      base.position.set(wx(fl.x), 0.4, wz(fl.y));
      base.receiveShadow = true;
      this.scene.add(base);
      // up to 4 POLLEN resting in the base, toggled by the live count
      const balls: THREE.Mesh[] = [];
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2;
        const b = new THREE.Mesh(pollenGeo, pollenMat);
        b.position.set(wx(fl.x) + Math.cos(a) * 1.3, 1.6, wz(fl.y) + Math.sin(a) * 1.3);
        b.castShadow = true;
        this.scene.add(b);
        balls.push(b);
      }
      this.flowerPollen.push(balls);

      // up to 6 elements stacked in the top scoring volume (deposited pieces).
      // Each uses its own material so its colour can show POLLEN vs NECTAR.
      const stack: THREE.Mesh[] = [];
      for (let k = 0; k < 6; k++) {
        const a = (k / 3) * Math.PI * 2;
        const ring = Math.floor(k / 3);
        const m = new THREE.Mesh(pollenGeo, new THREE.MeshStandardMaterial({ roughness: 0.5 }));
        m.position.set(
          wx(fl.x) + Math.cos(a) * 1.1,
          20 - ring * 1.8,
          wz(fl.y) + Math.sin(a) * 1.1,
        );
        m.visible = false;
        m.castShadow = true;
        this.scene.add(m);
        stack.push(m);
      }
      this.flowerDeposited.push(stack);
    }
  }

  private buildRobot(bot: BotSpec): THREE.Group {
    const g = new THREE.Group();
    const fw = bot.footprint?.w ?? ROBOT_SIZE;
    const fh = bot.footprint?.h ?? ROBOT_SIZE;
    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(fw, 13, fh),
      // Anodized aluminum chassis: glossy metal that catches the arena lights.
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(bot.color),
        roughness: 0.38,
        metalness: 0.75,
        envMapIntensity: 1.0,
      }),
    );
    chassis.position.y = 7;
    chassis.castShadow = true;
    g.add(chassis);
    // front indicator (local +x)
    const front = new THREE.Mesh(
      new THREE.BoxGeometry(2, 3, fh * 0.7),
      new THREE.MeshStandardMaterial({ color: 0x0b0f18 }),
    );
    front.position.set(fw / 2, 11, 0);
    g.add(front);
    // turret (rotates independently) with a barrel along local +x
    const turret = new THREE.Group();
    turret.name = "turret";
    turret.position.y = 14;
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(4, 4, 3, 16),
      new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.35, metalness: 0.8, envMapIntensity: 1.0 }),
    );
    base.castShadow = true;
    turret.add(base);
    const barrel = new THREE.Mesh(
      new THREE.BoxGeometry(12, 2.4, 2.4),
      new THREE.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x114b44 }),
    );
    barrel.name = "barrel";
    barrel.position.set(7, 0, 0);
    turret.add(barrel);
    g.add(turret);
    if (!bot.turret) turret.visible = false;
    return g;
  }

  update(s: GameState) {
    const r = s.robot;
    this.robot.position.set(wx(r.x), 0, wz(r.y));
    this.robot.rotation.y = -r.heading;

    if (this.bot.turret) {
      // turret is a child of the robot (rotation.y = -heading already applied),
      // so set its local yaw to the absolute turret angle minus the chassis yaw.
      this.turret.rotation.y = -s.turretAngle - this.robot.rotation.y;
      const barrel = this.turret.getObjectByName("barrel") as THREE.Mesh;
      const mat = barrel.material as THREE.MeshStandardMaterial;
      mat.color.set(s.turretLocked ? 0x2dd4bf : 0x97a2b8);
      mat.emissive.set(s.turretLocked ? 0x114b44 : 0x1a1d22);
    }

    // hives: tilt so the up cell rises; animate on tip
    this.hiveGroups.forEach((g, i) => {
      // The arm through both CELLS sits 30 degrees above horizontal on one side
      // or the other, so the HIVE rocks 60 degrees between its two stable states
      // and that swing swaps which CELL is up (manual 9.6 + Fig 9-10). The CELLS
      // tip toward one ALLIANCE or the other, and the ALLIANCE walls are the top
      // and bottom of the FIELD, so the swing is about the pivot axis: world x.
      const facesPlusY = upSide(i, s.hiveFlip[i]) === 1;
      const base = hiveRock(facesPlusY ? 1 : -1);
      const anim = s.hiveAnim[i];
      if (anim > 0) {
        // During a tip the hive rocks past its rest angle and settles, for a
        // physical "clunk" rather than a dead linear slide.
        const prog = 1 - anim / TIP_ANIM; // 0 -> 1 over the tip
        const dir = facesPlusY ? -1 : 1;
        const wobble = Math.sin(prog * Math.PI * 2) * (1 - prog) * 0.12 * dir;
        g.rotation.x = lerp(g.rotation.x, base + wobble, 0.5);
      } else {
        g.rotation.x = lerp(g.rotation.x, base, 0.2);
      }
      // The +y-built cell (content.pos) is the up one in the un-swung state.
      const up = s.hiveCell[i];
      const down = s.hiveDownCell[i];
      const upDots = facesPlusY ? this.hiveContent[i].pos : this.hiveContent[i].neg;
      const downDots = facesPlusY ? this.hiveContent[i].neg : this.hiveContent[i].pos;
      const alliance = i === 0 ? 0xef6f6c : 0x5296ff;
      upDots.forEach((d, k) => {
        d.visible = k < up.length;
        if (d.visible) {
          (d.material as THREE.MeshStandardMaterial).color.set(up[k] === "pollen" ? 0xf2d04b : alliance);
        }
      });
      downDots.forEach((d, k) => {
        d.visible = k < down.length;
        if (d.visible) {
          (d.material as THREE.MeshStandardMaterial).color.set(down[k] === "pollen" ? 0xf2d04b : alliance);
        }
      });
    });

    // flower base pollen: show as many as remain uncollected
    for (let i = 0; i < this.flowerPollen.length; i++) {
      const n = s.flowerPollen[i] ?? 0;
      this.flowerPollen[i].forEach((b, k) => (b.visible = k < n));
    }

    // flower top: show deposited elements (pollen first, then nectar) up to 6
    for (let i = 0; i < this.flowerDeposited.length; i++) {
      const store = s.flowerStore[i] ?? { pollen: 0, nectar: 0 };
      const total = Math.min(6, store.pollen + store.nectar);
      this.flowerDeposited[i].forEach((m, k) => {
        m.visible = k < total;
        if (m.visible) {
          const isPollen = k < Math.min(6, store.pollen);
          (m.material as THREE.MeshStandardMaterial).color.set(isPollen ? 0xf2d04b : 0xef6f6c);
        }
      });
    }

    // pieces
    for (let i = 0; i < s.pieces.length; i++) {
      let m = this.pieceMeshes[i];
      const p = s.pieces[i];
      const geo = p.kind === "pollen" ? this.pollenGeo : this.nectarGeo;
      const mat = p.kind === "pollen" ? this.pollenMat : this.nectarMat;
      if (!m) {
        m = new THREE.Mesh(geo, mat);
        m.castShadow = true;
        this.pieceMeshes[i] = m;
        this.scene.add(m);
      }
      m.geometry = geo;
      m.material = mat;
      m.visible = true;
      const rad = p.kind === "pollen" ? 1.4 : 1.8;
      m.position.set(wx(p.x), rad + (p.z || 0), wz(p.y));
    }
    for (let i = s.pieces.length; i < this.pieceMeshes.length; i++) this.pieceMeshes[i].visible = false;

    // projectiles: real ballistic height straight from the physics (z inches)
    for (let i = 0; i < s.projectiles.length; i++) {
      let m = this.projMeshes[i];
      const pr = s.projectiles[i];
      const mat = pr.kind === "pollen" ? this.pollenMat : this.nectarMat;
      const geo = pr.kind === "pollen" ? this.pollenGeo : this.nectarGeo;
      if (!m) {
        m = new THREE.Mesh(geo, mat);
        this.projMeshes[i] = m;
        this.scene.add(m);
      }
      m.geometry = geo;
      m.material = mat;
      m.visible = true;
      const rad = pr.kind === "pollen" ? 1.4 : 1.8;
      m.position.set(wx(pr.x), Math.max(rad, pr.z), wz(pr.y));
    }
    for (let i = s.projectiles.length; i < this.projMeshes.length; i++) this.projMeshes[i].visible = false;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const w = this.container.clientWidth || 640;
    const h = this.container.clientHeight || 480;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  dispose() {
    this.envMap?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  }
}
