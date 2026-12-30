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
import { COWL_RADIUS, ROBOT, proboscisOut } from "@/lib/practice/robot-model";
import { PLATE_OUTLINE, PLATE_POCKETS } from "@/lib/practice/plate-profile";
import { drawFieldStatic } from "./render";

/**
 * The dimples on the grip wheels. They are blind pockets, not holes, so this
 * is a separate pattern from the perforated sheet: a staggered grid of soft
 * dark pits that catch the light round their rim.
 */
let dimpleTex: THREE.Texture | null = null;
function dimpleTexture(): THREE.Texture {
  if (dimpleTex) return dimpleTex;
  const px = 128;
  const c = document.createElement("canvas");
  c.width = px;
  c.height = px;
  const x = c.getContext("2d");
  if (!x) {
    dimpleTex = new THREE.Texture();
    return dimpleTex;
  }
  x.fillStyle = "#5d646d";
  x.fillRect(0, 0, px, px);
  const step = px / 4;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      // stagger every other row, the way the real pattern runs
      const cx = (i + (j % 2 ? 0.5 : 0)) * step + step / 2;
      const cy = (j + 0.5) * step;
      const r = step * 0.3;
      const grad = x.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
      grad.addColorStop(0, "#2b3036");
      grad.addColorStop(0.75, "#3c424a");
      grad.addColorStop(1, "#6b727b");
      x.fillStyle = grad;
      x.beginPath();
      x.arc(cx, cy, r, 0, Math.PI * 2);
      x.fill();
    }
  }
  dimpleTex = new THREE.CanvasTexture(c);
  dimpleTex.wrapS = THREE.RepeatWrapping;
  dimpleTex.wrapT = THREE.RepeatWrapping;
  dimpleTex.repeat.set(6, 1);
  dimpleTex.anisotropy = 4;
  return dimpleTex;
}

/**
 * The hole pattern on goBILDA perforated sheet, drawn once into a canvas and
 * reused. Real geometry for a few hundred holes would cost far more than it
 * reads at driver distance.
 */
let perfTex: THREE.Texture | null = null;
function perforatedTexture(): THREE.Texture {
  if (perfTex) return perfTex;
  const px = 128;
  const c = document.createElement("canvas");
  c.width = px;
  c.height = px;
  const x = c.getContext("2d");
  if (!x) {
    perfTex = new THREE.Texture();
    return perfTex;
  }
  x.fillStyle = "#8a929c";
  x.fillRect(0, 0, px, px);
  x.fillStyle = "#0e1013";
  const step = px / 4;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      x.beginPath();
      x.arc((i + 0.5) * step, (j + 0.5) * step, step * 0.3, 0, Math.PI * 2);
      x.fill();
    }
  }
  perfTex = new THREE.CanvasTexture(c);
  perfTex.wrapS = THREE.RepeatWrapping;
  perfTex.wrapT = THREE.RepeatWrapping;
  perfTex.repeat.set(3.6, 6);
  perfTex.anisotropy = 4;
  return perfTex;
}

const wx = (fx: number) => fx - FIELD / 2;
const wz = (fy: number) => fy - FIELD / 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export class Renderer3D {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private robot: THREE.Group;
  private turret: THREE.Group;
  /**
   * How fast the motor shaft is turning, in radians a frame. It tracks the
   * engine's own flywheel state, which rises and dips to our measured numbers.
   */
  private shaftSpin = 0;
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

  /**
   * Team 8381's actual robot, built to the measurements in robot-model.ts.
   *
   * Local frame: +x is the robot's forward (the intake face), +z is its right,
   * +y is up off the floor. The turret group sits over the rear and is spun to
   * the absolute aim angle by the caller, and the shooter hangs off the BACK of
   * that group, which is why the arc is 45 degrees either side of straight
   * back rather than around the nose.
   */  /**
   * Team 8381's robot, built off the eight CAD renders.
   *
   * What the orthographic views give us, at 0.0137 in/px: the red side plates
   * are stepped, tall at the intake end and pocketed into an organic web of
   * rounded triangles, capped by a dark goBILDA rail and backed by pale blue
   * anodized inner plates. Behind them sits a big clear hopper bowl that
   * fills the chassis and funnels down to a throat. The front carries three
   * full width intake shafts on grey end pulleys with rubber bands between.
   * The turret is a toothed ring driven by a pinion, carrying the dual
   * belt driven under-shooter, with its inertia stack and motor behind it.
   */
  private buildRobot(bot: BotSpec): THREE.Group {
    const g = new THREE.Group();
    const L = bot.footprint?.h ?? ROBOT.length;
    const W = bot.footprint?.w ?? ROBOT.width;
    const halfL = L / 2;
    const halfW = W / 2;

    const plateMat = new THREE.MeshStandardMaterial({
      color: ROBOT.plate.color,
      roughness: 0.34,
      metalness: 0.15,
      envMapIntensity: 0.9,
      side: THREE.DoubleSide,
    });
    const anodized = new THREE.MeshStandardMaterial({
      color: ROBOT.structure.color,
      roughness: 0.52,
      metalness: 0.5,
      envMapIntensity: 0.45,
    });
    // The chassis pan and the bracketry carrying it: dark, bead-blasted
    // aluminium. It lives under the hopper and reads as shadow from outside.
    const chassisMat = new THREE.MeshStandardMaterial({
      color: 0x24282d,
      roughness: 0.88,
      metalness: 0.12,
      envMapIntensity: 0.18,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x23262c,
      roughness: 0.5,
      metalness: 0.5,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: ROBOT.rail.color,
      roughness: 0.55,
      metalness: 0.6,
      envMapIntensity: 0.4,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x9aa2ad,
      roughness: 0.34,
      metalness: 0.85,
      envMapIntensity: 0.6,
    });
    // goBILDA perforated plate: the hole pattern rides in the map, so the
    // base colour stays white rather than multiplying it down into a slab.
    const perfMat = new THREE.MeshStandardMaterial({
      // white, so the hole texture carries the colour rather than being
      // multiplied down into a black slab
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.42,
      envMapIntensity: 0.3,
      map: perforatedTexture(),
      side: THREE.DoubleSide,
    });
    const greyMat = new THREE.MeshStandardMaterial({
      color: 0x7b828b,
      roughness: 0.5,
      metalness: 0.6,
      envMapIntensity: 0.45,
    });
    const motorMat = new THREE.MeshStandardMaterial({
      color: 0xe8b317,
      roughness: 0.42,
      metalness: 0.45,
    });
    // the blue rubber bands of the intake cages, and the white plastic hubs
    // and spiders that hold them out
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0x3a7cc0,
      roughness: 0.78,
      metalness: 0.02,
    });
    const bandDarkMat = new THREE.MeshStandardMaterial({
      color: 0x1f3f6b,
      roughness: 0.8,
      metalness: 0.02,
    });
    const plasticMat = new THREE.MeshStandardMaterial({
      color: 0xe4e7ea,
      roughness: 0.52,
      metalness: 0.03,
    });
    const rubberMat = new THREE.MeshStandardMaterial({
      color: 0x15171b,
      roughness: 0.95,
      metalness: 0,
    });
    const clearMat = new THREE.MeshPhysicalMaterial({
      color: 0xdff0ec,
      transmission: 0.92,
      thickness: 0.35,
      ior: 1.49,
      roughness: 0.06,
      metalness: 0,
      transparent: true,
      opacity: 0.4,
      side: THREE.DoubleSide,
      envMapIntensity: 1.0,
    });

    const add = (m: THREE.Mesh, cast = true) => {
      m.castShadow = cast;
      g.add(m);
      return m;
    };

    const pt = ROBOT.plate.thickness;
    const pb = ROBOT.plate.bottom;
    const ph = ROBOT.plate.top - pb;
    const pbody = ROBOT.plate.bodyTop - pb;
    const tl = ROBOT.plate.towerLength;

    // ---- The red side plates, traced off the CAD side elevation.
    // The pockets are an organic web rather than a pattern, so the outline and
    // every opening come from PLATE_OUTLINE / PLATE_POCKETS, which are the
    // render's own contours in inches. Coordinates there are absolute: x
    // forward of the robot's centre, y above the TILE, so the mesh sits at 0.
    const outline = new THREE.Shape();
    PLATE_OUTLINE.forEach(([x, y], i) => {
      if (i === 0) outline.moveTo(x, y);
      else outline.lineTo(x, y);
    });
    outline.closePath();
    for (const poly of PLATE_POCKETS) {
      const path = new THREE.Path();
      poly.forEach(([x, y], i) => {
        if (i === 0) path.moveTo(x, y);
        else path.lineTo(x, y);
      });
      path.closePath();
      outline.holes.push(path);
    }

    const plateGeo = new THREE.ExtrudeGeometry(outline, { depth: pt, bevelEnabled: false });
    for (const side of [-1, 1]) {
      const plate = new THREE.Mesh(plateGeo, plateMat);
      plate.position.set(0, 0, side < 0 ? -halfW : halfW - pt);
      add(plate);
    }
    // The CAD has four plates, not two: an Inner Plate each side at 5.71,
    // the same length and height as the outer pair and cut the same way.
    // They show through the outer plates' pockets, which is most of them.
    {
      const innerMat = new THREE.MeshStandardMaterial({
        color: 0x8d1b20,
        roughness: 0.42,
        metalness: 0.2,
      });
      for (const side of [-1, 1]) {
        const plate = new THREE.Mesh(plateGeo, innerMat);
        plate.position.set(0, 0, side * ROBOT.plate.innerAt - (side > 0 ? pt : 0));
        add(plate, false);
      }
    }

    // There is no rail capping each plate, and no pale blue inner panel
    // below it. Both were read off renders, and the CAD has nothing within
    // half an inch of either. The rail mattered: it ran along the inner
    // face at the height of the Control Hub, which is why the Hub had been
    // pushed half an inch off its measured place to clear it.

    // ---- There is no base plate. The CAD has no wide flat part anywhere
    // low in the chassis: the structure is the four side plates and the four
    // U-channels across them, which is how a goBILDA chassis goes together.
    // A floor had been drawn in two sections with a cutout for the tray, and
    // it survived an earlier audit only because a plate that size has
    // something near its centre whatever else is true.
    // The battery in its holder on the right-hand side, under the Control
    // Hub, where the CAD has it. It had been invented, down on the chassis
    // floor on the other side of the robot.
    {
      const BT = ROBOT.battery;
      const bat = new THREE.Mesh(
        new THREE.BoxGeometry(BT.frontX - BT.backX, BT.top - BT.bottom, BT.width),
        darkMat,
      );
      bat.position.set((BT.backX + BT.frontX) / 2, (BT.bottom + BT.top) / 2, BT.z - BT.width / 2);
      add(bat, false);
      const SG = ROBOT.switchGuard;
      const gd = new THREE.Mesh(
        new THREE.BoxGeometry(SG.frontX - SG.backX, SG.top - SG.bottom, 0.11),
        greyMat,
      );
      gd.position.set((SG.backX + SG.frontX) / 2, (SG.bottom + SG.top) / 2, SG.z - 0.06);
      add(gd, false);
    }

    // ---- Mecanum wheels: GripForce 104 mm with 40A rollers. The rollers are
    // what reads as mecanum from the driver station, so they are modelled as
    // the canted barrels they are rather than a tyre band.
    const wr = ROBOT.wheel.diameter / 2;
    const hubGeo = new THREE.CylinderGeometry(wr * 0.56, wr * 0.56, ROBOT.wheel.width * 0.58, 20);
    hubGeo.rotateX(Math.PI / 2);
    // The side discs the roller pins run between, which is what gives a
    // mecanum its rim even where the rollers leave a gap.
    const diskGeo = new THREE.CylinderGeometry(wr * 0.74, wr * 0.74, 0.16, 24);
    diskGeo.rotateX(Math.PI / 2);
    const rollerGeo = new THREE.CapsuleGeometry(0.33, ROBOT.wheel.width * 0.62, 4, 10);
    const rollerMat = new THREE.MeshStandardMaterial({
      color: 0xd8a01a,
      roughness: 0.78,
      metalness: 0.05,
    });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const wheel = new THREE.Group();
        wheel.position.set(
          ROBOT.wheel.offset + (sx * ROBOT.wheel.base) / 2,
          wr,
          (sz * ROBOT.wheel.track) / 2,
        );
        const whub = new THREE.Mesh(hubGeo, darkMat);
        whub.castShadow = true;
        wheel.add(whub);
        for (const dz2 of [-1, 1]) {
          const disk = new THREE.Mesh(diskGeo, darkMat);
          disk.position.z = (dz2 * ROBOT.wheel.width) / 2;
          wheel.add(disk);
        }
        // all canted 45 degrees off the axle and mirrored corner to corner,
        // which is the whole reason the drive can strafe
        const cant = ((sx * sz > 0 ? 1 : -1) * Math.PI) / 4;
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const slot = new THREE.Group();
          slot.rotation.z = a;
          const arm = new THREE.Group();
          arm.position.y = wr * 0.775;
          const cantG = new THREE.Group();
          cantG.rotation.y = cant;
          const roller = new THREE.Mesh(rollerGeo, rollerMat);
          roller.rotation.x = Math.PI / 2;
          cantG.add(roller);
          arm.add(cantG);
          slot.add(arm);
          wheel.add(slot);
        }
        g.add(wheel);
      }
    }

    // ---- The drive motors. One Yellow Jacket a side, lying along the frame
    // between that side's two wheels, barrel outboard and gearbox inboard,
    // where the bottom view shows them.
    {
      const D = ROBOT.drive;
      const motorMat = new THREE.MeshStandardMaterial({
        color: 0xe0ae1c,
        roughness: 0.42,
        metalness: 0.45,
      });
      const boxMat = new THREE.MeshStandardMaterial({
        color: 0x25282d,
        roughness: 0.5,
        metalness: 0.35,
      });
      const mGeo = new THREE.CylinderGeometry(
        D.motorDiameter / 2, D.motorDiameter / 2, D.motorLength, 18,
      );
      mGeo.rotateZ(Math.PI / 2);
      // one for each wheel, so two a side, barrels pointing opposite ways
      // out of a gearbox pair in the middle of the side
      // Each motor where the CAD puts it: the rear pair standing on end
      // over the rear wheels, the middle pair lying along the frame.
      for (const M of D.motors) {
        const motor = new THREE.Mesh(mGeo, motorMat);
        if (M.upright) motor.rotation.z = Math.PI / 2;
        motor.position.set(M.x, M.y, M.z);
        add(motor);
        const gx = M.upright ? M.x : M.x + D.motorLength / 2 + D.gearboxLength / 2;
        const gy = M.upright ? M.y - D.motorLength / 2 - D.gearboxLength / 2 : M.y;
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(
            M.upright ? D.gearboxSize : D.gearboxLength,
            M.upright ? D.gearboxLength : D.gearboxSize,
            D.gearboxSize,
          ),
          boxMat,
        );
        box.position.set(gx, gy, M.z);
        add(box);
        // the output shaft running on to the wheel it drives
        const out = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 1.6, 10), steelMat);
        if (M.upright) out.position.set(gx, gy - D.gearboxLength / 2 - 0.8, M.z);
        else {
          out.rotation.z = Math.PI / 2;
          out.position.set(gx + D.gearboxLength / 2 + 0.8, gy, M.z);
        }
        add(out, false);
      }
    }

    // ---- The TRAY, rebuilt off the true top view. The hopper is neither a
    // funnel nor a tub: it is a half circle centred on the shooter that holds
    // what the intake has brought back, and the shooter pulls from it by
    // gravity. Fitting the arc in that view puts its centre 6.03 in from the
    // back of the frame against 5.83 for the turret axis, so it is concentric
    // with the shooter, which is what makes a gravity feed work at any aim.
    //
    // The chute that used to stand at the front has gone with it. Its two
    // perforated faces were a misreading of the elevations: those are the
    // dimpled GRIP WHEELS, seen through the robot.
    const TRAY = ROBOT.tray;
    const trayCx = -halfL + ROBOT.turret.centreFromBack;
    {
      const a0 = -Math.PI / 2;
      const a1 = Math.PI / 2;
      const seg = 40;
      const pos: number[] = [];
      const pt = (ang: number, rad: number, y: number): [number, number, number] => [
        trayCx + rad * Math.cos(ang),
        y,
        rad * Math.sin(ang),
      ];
      for (let i = 0; i < seg; i++) {
        const t0 = a0 + ((a1 - a0) * i) / seg;
        const t1 = a0 + ((a1 - a0) * (i + 1)) / seg;
        const yo = TRAY.floor;
        const yi = TRAY.floor - TRAY.fall;
        const A = pt(t0, TRAY.outerRadius, yo);
        const B = pt(t1, TRAY.outerRadius, yo);
        const C = pt(t1, TRAY.innerRadius, yi);
        const D = pt(t0, TRAY.innerRadius, yi);
        pos.push(...A, ...C, ...B, ...A, ...D, ...C);
      }
      const floorGeo = new THREE.BufferGeometry();
      floorGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      floorGeo.computeVertexNormals();
      const floor = new THREE.Mesh(
        floorGeo,
        new THREE.MeshStandardMaterial({
          color: 0xb9bfc7,
          roughness: 0.45,
          metalness: 0.75,
          side: THREE.DoubleSide,
        }),
      );
      floor.receiveShadow = true;
      add(floor);

      // the clear outer wall that keeps elements in, and the inner kerb
      // THREE measures a cylinder's theta from +z toward +x, not from +x the
      // way the floor above is swept, so the walls take 0..PI to land on the
      // same forward half. Taking the floor's own a0 put them round the
      // robot's right instead, hanging 0.8 in out past the back of the frame.
      const outer = new THREE.Mesh(
        new THREE.CylinderGeometry(
          TRAY.outerRadius, TRAY.outerRadius, TRAY.wallHeight, 48, 1, true,
          (Math.PI - TRAY.tallArc) / 2, TRAY.tallArc,
        ),
        clearMat,
      );
      outer.position.set(trayCx, TRAY.floor + TRAY.wallHeight / 2, 0);
      g.add(outer);
      // Beyond that arc the wall is a stub. The CAD's Tray reaches only to
      // x 2.69, and the shooter stands on the two ends of the half circle,
      // so a full height wall all the way round runs through it.
      for (const a0 of [0, (Math.PI + TRAY.tallArc) / 2]) {
        const stub = new THREE.Mesh(
          new THREE.CylinderGeometry(
            TRAY.outerRadius, TRAY.outerRadius, 1.0, 16, 1, true,
            a0, (Math.PI - TRAY.tallArc) / 2,
          ),
          clearMat,
        );
        stub.position.set(trayCx, TRAY.floor + 0.5, 0);
        g.add(stub);
      }
      const kerb = new THREE.Mesh(
        new THREE.CylinderGeometry(
          TRAY.innerRadius, TRAY.innerRadius, 0.9, 40, 1, true, 0, Math.PI,
        ),
        anodized,
      );
      kerb.position.set(trayCx, TRAY.floor - TRAY.fall + 0.45, 0);
      g.add(kerb);
      const rimGeo = new THREE.TorusGeometry(TRAY.outerRadius, 0.1, 8, 48, Math.PI);
      rimGeo.rotateZ(-Math.PI / 2);
      rimGeo.rotateX(Math.PI / 2);
      const rim = new THREE.Mesh(rimGeo, anodized);
      rim.position.set(trayCx, TRAY.floor + TRAY.wallHeight, 0);
      add(rim);
    }

    // ---- The transfer deflectors. A pair of white sculpted sheets standing
    // over the TRAY, sloping down and inward to a throat on the centre line.
    // They catch what the intake throws back over its top tier, which leaves
    // at about twelve inches, and funnel it down to the shooter.
    //
    // An earlier pass took these for the tray's own outer wall and deleted
    // them. The top front view shows them plainly as a separate converging
    // pair standing well above the tray, so they are back.
    {
      const DF = ROBOT.deflector;
      const dfX = -halfL + ROBOT.turret.centreFromBack + 1.9;
      const span = Math.hypot(DF.highY - DF.lowY, DF.outer - DF.innerHigh);
      const tilt = Math.atan2(DF.highY - DF.lowY, DF.outer - DF.innerHigh);
      for (const side of [-1, 1]) {
        const sheet = new THREE.Mesh(
          new THREE.BoxGeometry(DF.length, DF.thickness, span),
          plasticMat,
        );
        sheet.position.set(
          dfX,
          (DF.lowY + DF.highY) / 2,
          side * ((DF.innerHigh + DF.outer) / 2),
        );
        sheet.rotation.x = -side * tilt;
        sheet.castShadow = true;
        sheet.receiveShadow = true;
        add(sheet);
        // the lip that turns down at the inner edge, which is what actually
        // drops an element into the throat
        const lip = new THREE.Mesh(
          new THREE.BoxGeometry(DF.length, 1.1, DF.thickness),
          plasticMat,
        );
        lip.position.set(dfX, DF.lowY - 0.45, side * DF.innerLow);
        add(lip);
        // and the rib along the outer edge that stiffens the sheet
        const rib = new THREE.Mesh(
          new THREE.BoxGeometry(DF.length, 0.5, DF.thickness + 0.1),
          anodized,
        );
        rib.position.set(dfX, DF.highY + 0.2, side * DF.outer);
        add(rib, false);
      }
    }

    // ---- No transfer barrel and no funnel wings. Both were built to carry
    // an element up from a hopper floor into the shooter, and the robot does
    // not work that way: the TRAY feeds the shooter by gravity, with nothing
    // powered between them. The pair of grey sheets behind the robot that the
    // wings were traced from are the tray's own outer wall, measured at 6.1
    // out against the 6.5 the top view fits.
    const drumX = -halfL + ROBOT.turret.centreFromBack + 1.4;

    // The two slim pale blue posts that used to stand either side of it have
    // gone. They were read off the rear elevation, and the CAD has nothing
    // within 0.8 of either. What is down there at that height is the pair of
    // linear rails the proboscis slides on, which are modelled separately.

    // ---- Odometry pods: two sprung wheels riding the TILE, which is what the
    // turret actually aims from.
    {
      const OD = ROBOT.odometry;
      const pr2 = OD.diameter / 2;
      // Both sit on the left of the robot, at different x, one reading
      // forward and one across. They had been drawn one each side at the
      // same x, which is a mirrored pair and not what the CAD has.
      for (const { x: px, z: pz, across } of OD.pods) {
        const podWheel = new THREE.Mesh(
          new THREE.CylinderGeometry(pr2, pr2, 0.28, 18),
          darkMat,
        );
        if (across) podWheel.rotation.z = Math.PI / 2;
        else podWheel.rotation.x = Math.PI / 2;
        podWheel.position.set(px, pr2, pz);
        add(podWheel);
        const arm = new THREE.Mesh(
          new THREE.BoxGeometry(across ? 0.4 : 1.9, 0.3, across ? 1.9 : 0.4),
          greyMat,
        );
        // both pods are hard against a plate, so the arm reaches inboard
        arm.position.set(
          px + (across ? 0 : 1.0),
          pr2 + 0.55,
          pz - Math.sign(pz) * (across ? 1.0 : 0),
        );
        add(arm, false);
      }
    }

    // ---- Front intake: three shafts across the nose on grey end pulleys,
    // with the rubber bands strung between them.
    const pr = ROBOT.intake.pulleyDiameter / 2;
    const shaftGeo = new THREE.CylinderGeometry(
      ROBOT.intake.shaftDiameter / 2,
      ROBOT.intake.shaftDiameter / 2,
      ROBOT.width,
      10,
    );
    shaftGeo.rotateX(Math.PI / 2);
    const pulleyGeo = new THREE.CylinderGeometry(pr, pr, 0.5, 20);
    pulleyGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < ROBOT.intake.tiers; i++) {
      const y = ROBOT.intake.firstHeight + i * ROBOT.intake.pitch;
      // measured in the CAD: the lower two cages are level and the top one
      // is drawn back. They stop a quarter inch inside the plates, which are
      // what set the robot's 17.47.
      const x = ROBOT.intake.shaftX[i];
      const shaft = new THREE.Mesh(shaftGeo, steelMat);
      shaft.position.set(x, y, 0);
      add(shaft);
      for (const side of [-1, 1]) {
        const pulley = new THREE.Mesh(pulleyGeo, greyMat);
        pulley.position.set(x, y, side * (ROBOT.intake.span / 2 - 0.25));
        add(pulley);
      }
      // Each tier is a CAGE OF RUBBER BANDS, which is what actually touches
      // an element. A photo of the real robot settles it: the bands run the
      // length of the shaft held out at the ends by hub discs and in the
      // middle by white spiders, so the drum is the bands themselves. There
      // are no compliant wheels on these shafts at all.
      const bt = ROBOT.intake.bandThickness;
      // the cage's 3.2 is its outside, so the bands ride on a circle half a
      // band thinner than that: otherwise the front tier stands proud of the
      // nose by half a band
      const rr = ROBOT.intake.rollerDiameter / 2 - bt / 2;
      const usable = (i === 0 ? ROBOT.intake.span : ROBOT.intake.spanUpper) - 1.4;
      const nb = ROBOT.intake.bands;
      const bandGeo = new THREE.CylinderGeometry(bt / 2, bt / 2, usable, 7);
      bandGeo.rotateX(Math.PI / 2);
      for (let k = 0; k < nb; k++) {
        const ang = (k / nb) * Math.PI * 2;
        const band = new THREE.Mesh(
          bandGeo,
          k % 3 === 0 ? bandDarkMat : bandMat,
        );
        band.position.set(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr, 0);
        add(band, false);
      }
      // the hub discs at each end, and the spiders between that stop the
      // bands collapsing inward along the span
      const hubGeo = new THREE.CylinderGeometry(rr - bt, rr - bt, 0.3, 26);
      hubGeo.rotateX(Math.PI / 2);
      for (const side of [-1, 1]) {
        const hub = new THREE.Mesh(hubGeo, plasticMat);
        hub.position.set(x, y, side * (usable / 2 - 0.15));
        add(hub);
      }
      const ns = ROBOT.intake.spiders;
      for (let k = 0; k < ns; k++) {
        const z = ((k + 1) / (ns + 1) - 0.5) * usable;
        for (const turn of [0, Math.PI / 2]) {
          const arm = new THREE.Mesh(
            new THREE.BoxGeometry(rr * 2 - bt * 2, 0.34, 0.22),
            plasticMat,
          );
          arm.rotation.z = turn;
          arm.position.set(x, y, z);
          add(arm, false);
        }
        const boss = new THREE.Mesh(
          new THREE.CylinderGeometry(0.34, 0.34, 0.5, 12),
          plasticMat,
        );
        boss.rotation.x = Math.PI / 2;
        boss.position.set(x, y, z);
        add(boss, false);
      }
    }
    // The bevel gear pairs that drive the shafts, which the front elevation
    // shows standing between the hopper and each plate: a fine toothed wheel
    // on the shaft with a pale hub, one at each end of the lower two tiers.
    for (let i = 0; i < 2; i++) {
      const y = ROBOT.intake.firstHeight + i * ROBOT.intake.pitch;
      const x = ROBOT.intake.shaftX[i];
      for (const side of [-1, 1]) {
        const gear = new THREE.Mesh(
          new THREE.CylinderGeometry(0.85, 0.85, 0.34, 30),
          new THREE.MeshStandardMaterial({ color: 0x2b2f35, roughness: 0.45, metalness: 0.7 }),
        );
        gear.rotation.x = Math.PI / 2;
        gear.position.set(x, y, side * (halfW - 1.5));
        add(gear);
        const gearHub = new THREE.Mesh(
          new THREE.CylinderGeometry(0.3, 0.3, 0.42, 14),
          anodized,
        );
        gearHub.rotation.x = Math.PI / 2;
        gearHub.position.set(x, y, side * (halfW - 1.5));
        add(gearHub, false);
      }
    }

    // the Yellow Jacket and its chain run, inboard on the left plate
    // the intake's own Yellow Jacket, up at the front on the left where the
    // CAD has it, belt driving the cages
    const IM = ROBOT.drive.intakeMotor;
    const inMotor = new THREE.Mesh(
      new THREE.CylinderGeometry(
        ROBOT.drive.motorDiameter / 2,
        ROBOT.drive.motorDiameter / 2,
        ROBOT.drive.motorLength,
        12,
      ),
      motorMat,
    );
    inMotor.rotation.z = Math.PI / 2;
    inMotor.position.set(IM.x, IM.y, IM.z);
    add(inMotor);

    // ---- The two cut spacers across the gutter between each pair of
    // plates at the front, high up, measured in the CAD.
    for (const side of [-1, 1]) {
      const sp = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.32, ROBOT.width / 2 - ROBOT.plate.innerAt),
        greyMat,
      );
      sp.position.set(8.39, 9.58, side * 6.81);
      add(sp, false);
    }

    // ---- The Turret Holder: the deck the bearing stands on. A plate most
    // of the width of the robot with a bore through it for the shooter to
    // reach down through, which is the only way a scoop that deep fits.
    {
      const TH = ROBOT.turretHolder;
      const shp = new THREE.Shape();
      shp.moveTo(TH.backX, -TH.halfWidth);
      shp.lineTo(TH.frontX, -TH.halfWidth);
      shp.lineTo(TH.frontX, TH.halfWidth);
      shp.lineTo(TH.backX, TH.halfWidth);
      shp.closePath();
      const bore = new THREE.Path();
      const br = ROBOT.turret.ringDiameter / 2 + 0.2;
      const bx = -halfL + ROBOT.turret.centreFromBack;
      bore.absarc(bx, 0, br, 0, Math.PI * 2, true);
      shp.holes.push(bore);
      // Its top face is the deck. The part is 2.2 deep, so the walls below
      // it are drawn too, rather than a sheet floating at its top edge.
      const geo = new THREE.ExtrudeGeometry(shp, { depth: TH.deck, bevelEnabled: false });
      geo.rotateX(Math.PI / 2);
      const deck = new THREE.Mesh(geo, greyMat);
      deck.position.y = TH.top;
      {
        // Its walls run down the two long sides only. An extrusion of the
        // whole outline, bore and all, is not enough: the shooter's arc
        // reaches 3.35 either side of the turret axis and dips to 6.78,
        // below the deck, so it passes through where the front and back of
        // such a ring would be.
        const hgt = TH.top - TH.bottom - TH.deck;
        for (const sz of [-1, 1]) {
          const wall = new THREE.Mesh(
            new THREE.BoxGeometry(TH.frontX - TH.backX, hgt, 0.3),
            greyMat,
          );
          wall.position.set(
            (TH.backX + TH.frontX) / 2,
            TH.bottom + hgt / 2,
            sz * (TH.halfWidth - 0.15),
          );
          add(wall);
        }
      }
      add(deck);
      // Nothing stands under it: the U-channel at -4.9 runs right beneath
      // the Turret Holder's back half, with its top at 5.87 against the
      // deck's 5.72, so the channel is what carries it.
    }

    // ---- The four U-channels tying the inner plates together. A goBILDA
    // channel is a C section, not a bar, so it is drawn as one.
    {
      const CS = ROBOT.channelSize;
      const wall = 0.12;
      const prof = new THREE.Shape();
      prof.moveTo(-CS / 2, -CS / 2);
      prof.lineTo(CS / 2, -CS / 2);
      prof.lineTo(CS / 2, -CS / 2 + wall);
      prof.lineTo(-CS / 2 + wall, -CS / 2 + wall);
      prof.lineTo(-CS / 2 + wall, CS / 2 - wall);
      prof.lineTo(CS / 2, CS / 2 - wall);
      prof.lineTo(CS / 2, CS / 2);
      prof.lineTo(-CS / 2, CS / 2);
      prof.closePath();
      const chGeo = new THREE.ExtrudeGeometry(prof, {
        depth: ROBOT.channelHalfWidth * 2,
        bevelEnabled: false,
      });
      chGeo.translate(0, 0, -ROBOT.channelHalfWidth);
      for (const C of ROBOT.crossChannels) {
        const ch = new THREE.Mesh(chGeo, greyMat);
        ch.position.set(C.x, C.y, 0);
        add(ch);
      }
    }

    // ---- The RubberHolder plates the cages' bands run between, and the
    // pair of panels standing inboard of the plates behind the turret.
    {
      for (const H of ROBOT.bandHolders) {
        for (const side of [-1, 1]) {
          const hp = new THREE.Mesh(
            new THREE.BoxGeometry(H.frontX - H.backX, H.top - H.bottom, 0.13),
            anodized,
          );
          hp.position.set((H.backX + H.frontX) / 2, (H.bottom + H.top) / 2, side * H.z);
          add(hp, false);
        }
      }
      const RW = ROBOT.rearWedge;
      for (const side of [-1, 1]) {
        const w = new THREE.Mesh(
          new THREE.BoxGeometry(RW.frontX - RW.backX, RW.top - RW.bottom, RW.outer - RW.inner),
          anodized,
        );
        w.position.set(
          (RW.backX + RW.frontX) / 2,
          (RW.bottom + RW.top) / 2,
          side * (RW.inner + RW.outer) / 2,
        );
        add(w);
      }
    }

    // ---- Two blocks and a servo the CAD places that nothing covered.
    {
      for (const B of ROBOT.blocks) {
        const blk = new THREE.Mesh(
          new THREE.BoxGeometry(B.size, B.size, B.size),
          darkMat,
        );
        blk.position.set(B.x, B.y, B.z);
        add(blk);
      }
      const SS = ROBOT.sideServo;
      const sv = new THREE.Mesh(
        new THREE.BoxGeometry(SS.frontX - SS.backX, SS.top - SS.bottom, SS.outer - SS.inner),
        darkMat,
      );
      sv.position.set(
        (SS.backX + SS.frontX) / 2,
        (SS.bottom + SS.top) / 2,
        (SS.inner + SS.outer) / 2,
      );
      add(sv);
    }

    // ---- The Control Hub shielding on the inner face of the right plate.
    {
      const HS = ROBOT.hubShield;
      const sh = new THREE.Mesh(
        new THREE.BoxGeometry(HS.frontX - HS.backX, HS.top - HS.bottom, 0.12),
        new THREE.MeshStandardMaterial({ color: 0x2b303a, roughness: 0.7, metalness: 0.2 }),
      );
      sh.position.set((HS.backX + HS.frontX) / 2, (HS.bottom + HS.top) / 2, HS.z - 0.06);
      add(sh, false);
    }

    // ---- The chute: the ball path from the intake up to the tray. Three
    // stages whose heights run straight into one another, gathering across
    // the full width low down and narrowing as they climb, so an element
    // rides up behind the intake and drops out of the top into the bowl.
    {
      const CH = ROBOT.chute;
      const sheet = new THREE.MeshPhysicalMaterial({
        color: 0xb9c6d2,
        roughness: 0.3,
        metalness: 0.1,
        transmission: 0.55,
        thickness: 0.3,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
      });
      for (const st of CH.stages) {
        const len = st.frontX - st.backX;
        const high = st.top - st.bottom;
        const midX = (st.backX + st.frontX) / 2;
        const midY = (st.bottom + st.top) / 2;
        // a wall each side, converging as the stages climb
        for (const z of [st.left, st.right]) {
          const w = new THREE.Mesh(
            new THREE.BoxGeometry(len, high, CH.thickness),
            sheet,
          );
          w.position.set(midX, midY, z - Math.sign(z) * CH.thickness / 2);
          add(w, false);
        }
        // and a back wall closing the shaft behind it
        const back = new THREE.Mesh(
          new THREE.BoxGeometry(CH.thickness, high, st.left - st.right),
          sheet,
        );
        back.position.set(st.backX + CH.thickness / 2, midY, (st.left + st.right) / 2);
        add(back, false);
      }
    }

    // ---- The funnel wedges in the front corners, turning an element off the
    // end of the intake in toward the chute.
    {
      const FW = ROBOT.frontWedge;
      for (const side of [-1, 1]) {
        const shp = new THREE.Shape();
        shp.moveTo(FW.backX, side * FW.inner);
        shp.lineTo(FW.frontX, side * FW.outer);
        shp.lineTo(FW.backX, side * FW.outer);
        shp.closePath();
        const geo = new THREE.ExtrudeGeometry(shp, {
          depth: FW.top - FW.bottom,
          bevelEnabled: false,
        });
        geo.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(geo, anodized);
        m.position.y = FW.bottom;
        add(m);
      }
    }

    // ---- REV Control Hub, bolted behind the window in the right-hand plate.
    const hub2 = new THREE.Mesh(
      new THREE.BoxGeometry(ROBOT.hub.w, ROBOT.hub.h, ROBOT.hub.d),
      new THREE.MeshStandardMaterial({
        color: ROBOT.hub.color,
        roughness: 0.55,
        metalness: 0.3,
      }),
    );
    hub2.position.set(ROBOT.hub.x, ROBOT.hub.y, ROBOT.hub.z - ROBOT.hub.d / 2);
    add(hub2);

    // ---- The camera over the intake. On the centre line, on a short
    // bracket off the back of the intake cap, rather than the long mast hard
    // against one side plate it used to stand on.
    const camTop = ROBOT.camera.top;
    const camY = camTop - ROBOT.camera.h / 2;
    const camX = halfL - ROBOT.camera.fromFront;
    const mastBot = ROBOT.plate.bodyTop;
    const mastH = camY - ROBOT.camera.h / 2 - mastBot;
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.5, mastH, 1.2), anodized);
    mast.position.set(camX, mastBot + mastH / 2, 0);
    add(mast);
    const cam = new THREE.Mesh(
      new THREE.BoxGeometry(ROBOT.camera.d, ROBOT.camera.h, ROBOT.camera.w),
      new THREE.MeshStandardMaterial({
        color: ROBOT.camera.color,
        roughness: 0.45,
        metalness: 0.3,
      }),
    );
    cam.position.set(camX, camY, 0);
    add(cam);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.25, 14), darkMat);
    lens.rotation.z = Math.PI / 2;
    lens.position.set(camX + ROBOT.camera.d / 2, camY, 0);
    add(lens);
    // There is no red block above the plate's front tower. It stood beside
    // the camera's old mast, and the CAD has nothing within 0.8 of it.

    // ---- The intake surrounds. A photo of the real robot shows a clear
    // polycarbonate sheet standing either side of the band cages, closing the
    // stack in so an element cannot squirt out sideways, with an aluminium
    // channel capping the whole stack across the nose.
    {
      const topY = ROBOT.intake.firstHeight + 2 * ROBOT.intake.pitch
        + ROBOT.intake.rollerDiameter / 2;
      const botY = ROBOT.intake.firstHeight - ROBOT.intake.rollerDiameter / 2;
      const deep = ROBOT.intake.rollerDiameter + 2 * 0.55 + 0.4;
      const cx2 = halfL - deep / 2;
      for (const side of [-1, 1]) {
        const pane = new THREE.Mesh(
          new THREE.BoxGeometry(deep, topY - botY, 0.14),
          clearMat,
        );
        pane.position.set(cx2, (topY + botY) / 2, side * (ROBOT.intake.span / 2 + 0.08));
        pane.castShadow = false;
        g.add(pane);
        // the bearing blocks the shaft ends turn in, bolted to that pane
        for (let i2 = 0; i2 < ROBOT.intake.tiers; i2++) {
          const by = ROBOT.intake.firstHeight + i2 * ROBOT.intake.pitch;
          const bx = ROBOT.intake.shaftX[i2];
          const blk = new THREE.Mesh(
            new THREE.BoxGeometry(0.9, 0.9, 0.42),
            greyMat,
          );
          const half = (i2 === 0 ? ROBOT.intake.span : ROBOT.intake.spanUpper) / 2;
          blk.position.set(bx, by, side * (half + 0.25));
          add(blk);
          const bore = new THREE.Mesh(
            new THREE.CylinderGeometry(0.26, 0.26, 0.5, 14),
            steelMat,
          );
          bore.rotation.x = Math.PI / 2;
          bore.position.set(bx, by, side * (half + 0.25));
          add(bore, false);
        }
      }
      // The channel capping the stack is one of the four real U-channels,
      // drawn with the rest of them. It used to be invented here as a slim
      // extrusion across the nose, an inch forward of where the CAD has it,
      // so the two overlapped once the real one went in.
    }

    // ---- The wall the balls run up. The bands on the intake tiers press each
    // element against this panel on the way into the hopper, so there is a
    // real channel rather than open air behind the rollers.
    const IW = ROBOT.intakeWall;
    const wallH = IW.top - IW.bottom;
    // It is polycarbonate, like the hopper it feeds, so you can watch an
    // element run up the channel rather than it disappearing behind a slab.
    const inWall = new THREE.Mesh(
      new THREE.BoxGeometry(IW.thickness, wallH, IW.width),
      clearMat,
    );
    inWall.position.set(halfL - IW.inset, IW.bottom + wallH / 2, 0);
    g.add(inWall);
    // the pale blue frame that carries it
    for (const edge of [-1, 1]) {
      const stile = new THREE.Mesh(
        new THREE.BoxGeometry(IW.thickness + 0.2, wallH, 0.5),
        anodized,
      );
      stile.position.set(halfL - IW.inset, IW.bottom + wallH / 2, edge * (IW.width / 2 - 0.25));
      add(stile);
      const rail2 = new THREE.Mesh(
        new THREE.BoxGeometry(IW.thickness + 0.2, 0.5, IW.width),
        anodized,
      );
      rail2.position.set(
        halfL - IW.inset,
        edge < 0 ? IW.bottom + 0.25 : IW.top - 0.25,
        0,
      );
      add(rail2);
    }
    // the two side cheeks that close the channel, so an element cannot squirt
    // out sideways between the rollers and the hopper
    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(
        new THREE.BoxGeometry(IW.inset - 0.4, wallH, 0.18),
        anodized,
      );
      cheek.position.set(halfL - IW.inset / 2 - 0.2, IW.bottom + wallH / 2, side * (IW.width / 2));
      add(cheek);
    }
    // There is no ramp at the foot of the channel. I had invented one to
    // lift an element off the TILE; the chute's Entrance stage is the real
    // part there, and the ramp stood in the proboscis head's path.

    // The two Slide mounts the proboscis carriage rides, running fore and
    // aft along the chassis floor, one inboard of each plate. An earlier
    // pass had a single bar across the bottom of the nose, which is not a
    // thing the CAD has: the wide part down there moves, and is the head.
    {
      const SR = ROBOT.slideRail;
      for (const side of [-1, 1]) {
        const rail3 = new THREE.Mesh(
          new THREE.BoxGeometry(SR.length, SR.top - SR.bottom, SR.width),
          anodized,
        );
        rail3.position.set(SR.centreX, (SR.top + SR.bottom) / 2, side * SR.centreZ);
        add(rail3);
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(SR.length - 0.3, 0.16, SR.width - 0.5),
          darkMat,
        );
        cap.position.set(SR.centreX, SR.top + 0.08, side * SR.centreZ);
        add(cap);
      }
    }

    // ---- The two perforated panels that close the back of the robot. They are
    // the rear wall of the ball chamber, so the elements sit against them.
    const BP = ROBOT.backPanel;
    const bpH = BP.top - BP.bottom;
    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(BP.thickness, bpH, BP.width),
        perfMat,
      );
      panel.position.set(
        -halfL + pt + BP.thickness / 2,
        BP.bottom + bpH / 2,
        side * (BP.gap / 2 + BP.width / 2),
      );
      panel.castShadow = true;
      add(panel);
      // the pale blue angle that bolts each panel to the chassis
      const angle = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.2, BP.width), anodized);
      angle.position.set(
        -halfL + pt + 0.55,
        BP.top + 0.1,
        side * (BP.gap / 2 + BP.width / 2),
      );
      add(angle);
    }

    // ---- The housing that carries the turret above the plates, tapering
    // forward the way the CAD does.
    const tc = -halfL + ROBOT.turret.centreFromBack;
    // The bearing sits low, on a cross plate spanning the chassis, so the
    // pedestal under it is short and the tower above it is tall. That is the
    // other way round from how this was built before.
    const crossBot = ROBOT.tray.floor;
    const crossH = ROBOT.turret.ringHeight - crossBot;
    // kept behind the turret axis, because the tray fills the half circle in
    // front of it and the plate used to run straight through the tray's wall
    const cross = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.3, W - 2 * pt - 1.2), greyMat);
    cross.position.set(tc - 1.5, ROBOT.turret.ringHeight - 0.15, 0);
    cross.castShadow = true;
    add(cross);
    // Its legs are gone: the Turret Holder's own posts carry it, and the
    // CAD has nothing where the legs stood.

    // ---- The turret: a toothed ring driven by a pinion.
    const ringR = ROBOT.turret.ringDiameter / 2;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.22, 10, 44), steelMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(tc, ROBOT.turret.ringHeight, 0);
    add(ring);
    // its teeth, suggested as a crown of small blocks
    const toothGeo = new THREE.BoxGeometry(0.16, 0.3, 0.2);
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const tooth = new THREE.Mesh(toothGeo, steelMat);
      tooth.position.set(
        tc + Math.cos(a) * (ringR + 0.18),
        ROBOT.turret.ringHeight,
        Math.sin(a) * (ringR + 0.18),
      );
      tooth.rotation.y = -a;
      g.add(tooth);
    }
    const pinR = ROBOT.turret.pinionDiameter / 2;
    const pinion = new THREE.Mesh(new THREE.CylinderGeometry(pinR, pinR, 0.45, 16), steelMat);
    pinion.position.set(tc + ringR + pinR + 0.2, ROBOT.turret.ringHeight, -1.6);
    add(pinion);

    const turret = new THREE.Group();
    turret.name = "turret";
    turret.position.set(tc, ROBOT.turret.ringHeight, 0);

    // The shooter hangs off the BACK of the turret group (local -x), so when
    // the group yaws to the aim angle the muzzle points at the CELL.
    // A solid plate again: the whole shooter stands on top of the bearing,
    // so nothing has to pass through it.
    // There is no deck plate. The arc is 5.16 across and the ring is 5.48, so
    // a disc between them would have to pass through one or the other: the
    // arc's low point is 6.78 and the ring is at 6.70. The shooter is carried
    // from its sides by the brace below instead, which is how it has to be.
    const hub = new THREE.Mesh(
      new THREE.TorusGeometry(ringR - 0.3, 0.16, 8, 32),
      greyMat,
    );
    hub.rotation.x = Math.PI / 2;
    hub.castShadow = true;
    turret.add(hub);
    // The bracket that carries the shooter up off that plate. The rear
    // elevation shows it as a pale blue U straddling the housing, its
    // uprights 1.32 across at 4.85 out from the centre line and its crossbar
    // up at 14.94, above the wall line, where it picks up the motor shaft.
    // 2.8, not the 4.85 this once was. The rear elevation measures the tub
    // 5.17 across, so a brace at 4.85 out would stand a full inch proud of
    // the thing it carries, and it swept straight through the transfer
    // deflectors every time the turret came round. 2.8 puts the uprights just
    // outside the arc's walls, which sit at 2.58, so they carry it rather
    // than passing through it.
    const braceZ = 2.8;
    const braceTop = 14.94 - ROBOT.turret.ringHeight;
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(1.32, braceTop, 0.42),
        anodized,
      );
      post.position.set(-0.6, braceTop / 2, sz * braceZ);
      post.castShadow = true;
      turret.add(post);
    }
    {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(1.32, 0.42, braceZ * 2 + 0.42),
        anodized,
      );
      bar.position.set(-0.6, braceTop - 0.21, 0);
      bar.castShadow = true;
      turret.add(bar);
    }
    // There is no chute standing on this deck. An element never comes up
    // through the middle of the turret: it runs along the tray, under the
    // wheels and out of the cowl mouth, all of it well below this deck. The
    // cone that used to stand here poked straight through the cowl roof.

    // ---- The UNDERSHOOTER, built the way the CAD has it: two shafts and a
    // belt between them, not one shaft doing both jobs.
    //
    // High at the back sits the MOTOR shaft, carrying a stack of machined
    // steel discs and a toothed drive pulley. Those discs never touch a game
    // element: they are inertia, so the wheel speed hardly dips when one goes
    // through. Low and forward, inside the cowl, sits the FLYWHEEL shaft,
    // belt driven off that pulley, carrying the two dimpled wheels that do
    // the throwing. The element runs UNDER them and out of the cowl mouth.
    const SH = ROBOT.shooter;
    const fr = SH.flywheelDiameter / 2;
    // local heights, measured from the turret ring the group sits on
    const flyY = SH.axleHeight - ROBOT.turret.ringHeight;
    const motY = SH.inertia.axleHeight - ROBOT.turret.ringHeight;
    // the muzzle is at turret-local -x, so a forward measurement lands at -value
    const flyX = -SH.axleForward;
    const motX = 0.4;

    const steelDisc = new THREE.MeshStandardMaterial({
      color: 0xd8d3c6,
      roughness: 0.4,
      metalness: 0.75,
      envMapIntensity: 0.5,
    });
    const dimpled = new THREE.MeshStandardMaterial({
      // white, so the dimple pattern carries the shade rather than being
      // multiplied down into a flat dark disc
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.2,
      envMapIntensity: 0.25,
      map: dimpleTexture(),
    });
    const beltMat = new THREE.MeshStandardMaterial({
      color: 0x16181c,
      roughness: 0.92,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });

    // --- the flywheel shaft: two dimpled wheels, the thing that throws
    const wheels = new THREE.Group();
    wheels.name = "flywheel";
    const wheelGeo = new THREE.CylinderGeometry(fr, fr, SH.flywheelWidth, 30);
    wheelGeo.rotateX(Math.PI / 2);
    for (const side of [-1, 1]) {
      const w = new THREE.Mesh(wheelGeo, dimpled);
      w.position.z = (side * SH.flywheelSpacing) / 2;
      w.castShadow = true;
      wheels.add(w);
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.55, SH.flywheelWidth + 0.08, 6),
        steelMat,
      );
      hub.rotation.x = Math.PI / 2;
      hub.position.z = w.position.z;
      wheels.add(hub);
    }
    wheels.position.set(flyX, flyY, 0);
    turret.add(wheels);
    const flyShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, SH.pulleyOffset * 2 + 1.4, 12),
      steelMat,
    );
    flyShaft.rotation.x = Math.PI / 2;
    flyShaft.position.set(flyX, flyY, 0);
    turret.add(flyShaft);
    // the driven pulley, out level with the drive pulley so the belt is square
    const dp = new THREE.Mesh(
      new THREE.CylinderGeometry(
        SH.drivenPulleyDiameter / 2,
        SH.drivenPulleyDiameter / 2,
        0.36,
        20,
      ),
      darkMat,
    );
    dp.rotation.x = Math.PI / 2;
    dp.position.set(flyX, flyY, SH.pulleyOffset);
    turret.add(dp);

    // --- the motor shaft: the Yellow Jacket, its drive pulley, the inertia
    const IN = SH.inertia;
    const shooterMotor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.67, 0.67, 2.6, 16),
      motorMat,
    );
    shooterMotor.rotation.x = Math.PI / 2;
    shooterMotor.position.set(motX, motY, SH.motorOffset);
    turret.add(shooterMotor);
    const mCap = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.0, 14), darkMat);
    mCap.rotation.x = Math.PI / 2;
    mCap.position.set(motX, motY, SH.motorOffset - 1.8);
    turret.add(mCap);
    const mGear = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.25, 1.5), darkMat);
    mGear.position.set(motX, motY, SH.motorOffset + 2.1);
    turret.add(mGear);
    // It stops just past the inertia stack. It used to run on to 6.3, two
    // and a half inches past the outermost disc, with nothing on the end.
    const shaftEnd = SH.inertia.offset + SH.inertia.stackWidth / 2 + 0.25;
    const motorShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19, 0.19, shaftEnd + 1.1, 12),
      steelMat,
    );
    motorShaft.rotation.x = Math.PI / 2;
    motorShaft.position.set(motX, motY, SH.motorOffset + (shaftEnd - 1.1) / 2);
    turret.add(motorShaft);
    const drivePulley = new THREE.Mesh(
      new THREE.CylinderGeometry(
        SH.drivePulleyDiameter / 2,
        SH.drivePulleyDiameter / 2,
        0.36,
        20,
      ),
      darkMat,
    );
    drivePulley.rotation.x = Math.PI / 2;
    drivePulley.position.set(motX, motY, SH.pulleyOffset);
    turret.add(drivePulley);
    // the inertia: a stack of steel discs, dead weight by design
    const inertia = new THREE.Group();
    inertia.name = "inertia";
    const discGeo = new THREE.CylinderGeometry(IN.diameter / 2, IN.diameter / 2, 0.2, 28);
    discGeo.rotateX(Math.PI / 2);
    const gap = (IN.stackWidth - 0.2) / (IN.discs - 1);
    for (let i = 0; i < IN.discs; i++) {
      const d = new THREE.Mesh(discGeo, steelDisc);
      d.position.z = -IN.stackWidth / 2 + 0.1 + i * gap;
      d.castShadow = true;
      inertia.add(d);
    }
    const ihub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, IN.stackWidth + 0.1, 6),
      darkMat,
    );
    ihub.rotation.x = Math.PI / 2;
    inertia.add(ihub);
    inertia.position.set(motX, motY, IN.offset);
    turret.add(inertia);

    // --- the belt between the two pulleys: two straight runs on the tangents
    const bdx = flyX - motX;
    const bdy = flyY - motY;
    const span = Math.hypot(bdx, bdy);
    const beltAng = Math.atan2(bdy, bdx);
    for (const edge of [-1, 1]) {
      const run = new THREE.Mesh(new THREE.BoxGeometry(span, 0.09, 0.32), beltMat);
      // offset each run out to the rim of the pulleys it wraps
      const off = (edge * (SH.drivePulleyDiameter + SH.drivenPulleyDiameter)) / 4;
      run.position.set(
        motX + bdx / 2 - Math.sin(beltAng) * off,
        motY + bdy / 2 + Math.cos(beltAng) * off,
        SH.pulleyOffset,
      );
      run.rotation.z = beltAng;
      turret.add(run);
    }

    // --- the UNDERSHOOTER itself: an arc extruded about the flywheel shaft,
    // with a straight extension off the muzzle side and a wall closing each
    // end. The element runs round the inside of that arc, squeezed between it
    // and the wheels, and comes off the extension. It is not a flat roofed box
    // over the top: everything that touches the element is below the shaft.
    const exit = ((bot.shooter.exitAngleDeg ?? 65) * Math.PI) / 180;
    const CW = SH.cowl;
    const hoodMat = new THREE.MeshStandardMaterial({
      color: 0x3f444b,
      roughness: 0.55,
      metalness: 0.45,
      envMapIntensity: 0.35,
      side: THREE.DoubleSide,
    });

    // The element leaves where the arc's tangent already points at the exit
    // angle, so that is where the arc stops and the extension takes over. The
    // muzzle is at turret-local -x, so "out" is -x here.
    const R = COWL_RADIUS;
    const tanX = flyX - R * Math.sin(exit);
    const tanY = flyY - R * Math.cos(exit);
    // angles round the shaft, with the arc running from there under the wheels
    const a0 = Math.atan2(tanY - flyY, tanX - flyX);
    const a1 = a0 + (CW.wrapDeg * Math.PI) / 180;
    const farX = flyX + R * Math.cos(a1);
    const farY = flyY + R * Math.sin(a1);
    // the extension, tangent to the arc, running out and up at the exit angle
    const dx = -Math.cos(exit);
    const dy = Math.sin(exit);
    const tipX = tanX + dx * CW.extension;
    const tipY = tanY + dy * CW.extension;

    const shellT = 0.18;
    const cowlSpan = CW.halfWidth * 2;

    // the arc, a band of sheet swept about the shaft
    const cowlBandShape = new THREE.Shape();
    cowlBandShape.absarc(flyX, flyY, R, a0, a1, false);
    cowlBandShape.absarc(flyX, flyY, R + shellT, a1, a0, true);
    cowlBandShape.closePath();
    const cowlBandGeo = new THREE.ExtrudeGeometry(cowlBandShape, {
      depth: cowlSpan,
      bevelEnabled: false,
    });
    cowlBandGeo.translate(0, 0, -CW.halfWidth);
    const cowlBand = new THREE.Mesh(cowlBandGeo, hoodMat);
    cowlBand.castShadow = true;
    cowlBand.receiveShadow = true;
    turret.add(cowlBand);

    // the extension off the muzzle side, carrying on from the tangent
    const extLen = CW.extension;
    const ext = new THREE.Mesh(
      new THREE.BoxGeometry(extLen, shellT, cowlSpan),
      hoodMat,
    );
    ext.position.set(tanX + (dx * extLen) / 2, tanY + (dy * extLen) / 2, 0);
    ext.rotation.z = Math.atan2(dy, dx);
    ext.castShadow = true;
    turret.add(ext);

    // --- the two side walls. The CAD has them as thick plates carrying both
    // shafts, their top edge peaking over the wheels and dropping away to the
    // back, with the inertia stack poking up above them on its own neck.
    const wallTopY = CW.wallTop - ROBOT.turret.ringHeight;
    const wallBackY = CW.wallBack - ROBOT.turret.ringHeight;
    const wallShape = new THREE.Shape();
    wallShape.moveTo(tipX, tipY);
    wallShape.lineTo(tanX, tanY);
    wallShape.absarc(flyX, flyY, R, a0, a1, false);
    wallShape.lineTo(farX, wallBackY);
    wallShape.lineTo(flyX - 0.3, wallTopY);
    wallShape.lineTo(tipX, tipY + 1.2);
    wallShape.closePath();
    const wallGeo = new THREE.ExtrudeGeometry(wallShape, {
      depth: 0.22,
      bevelEnabled: false,
    });
    for (const edge of [-1, 1]) {
      const w = new THREE.Mesh(wallGeo, greyMat);
      w.position.z = edge * (CW.halfWidth + 0.02) - (edge > 0 ? 0 : 0.22);
      w.castShadow = true;
      turret.add(w);
    }
    // the bosses each shaft turns in, on the outside of those walls
    for (const edge of [-1, 1]) {
      for (const [bx, by] of [
        [flyX, flyY],
        [motX, motY],
      ]) {
        const boss = new THREE.Mesh(
          new THREE.CylinderGeometry(0.46, 0.46, 0.3, 16),
          steelMat,
        );
        boss.rotation.x = Math.PI / 2;
        boss.position.set(bx, by, edge * (CW.halfWidth + 0.35));
        turret.add(boss);
      }
    }
    // ---- The back of the housing. In the rear elevation this is the face
    // you actually see of the shooter: a dark panel closing the tub from the
    // bearing up to the wall line, carrying a row of vertical ribs. The ribs
    // are what give it the fluted look from behind.
    {
      const backX = farX + 0.1;
      const backH = wallTopY - (farY - 0.2);
      const back = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, backH, cowlSpan),
        hoodMat,
      );
      back.position.set(backX, (wallTopY + farY - 0.2) / 2, 0);
      back.castShadow = true;
      turret.add(back);
      const ribs = 7;
      for (let i = 0; i < ribs; i++) {
        const z = -CW.halfWidth + ((i + 0.5) * cowlSpan) / ribs;
        const rib = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, backH - 0.5, 0.2),
          greyMat,
        );
        rib.position.set(backX + 0.17, (wallTopY + farY - 0.2) / 2, z);
        turret.add(rib);
      }
    }

    // and the neck that carries the motor shaft up above the wall line
    const neck = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, motY - wallTopY - 0.67, cowlSpan - 0.2),
      greyMat,
    );
    neck.position.set(motX, (motY - 0.67 + wallTopY) / 2, 0);
    turret.add(neck);

    // ---- The TRAY and the TRANSFER AREA, which ride with the turret. The
    // element comes up the chassis barrel, drops into this trough at the open
    // end of the arc, and is pushed round into the nip by the feed roller.
    const TR = ROBOT.feedTray;
    const trayMat = new THREE.MeshStandardMaterial({
      color: ROBOT.structure.color,
      roughness: 0.5,
      metalness: 0.4,
      side: THREE.DoubleSide,
    });
    const trayFloor = new THREE.Mesh(
      new THREE.BoxGeometry(TR.length, TR.thickness, TR.width),
      trayMat,
    );
    // it sits INBOARD of the arc's open lip, reaching back over the chassis
    // barrel: the handoff happens at the turret axis, which is the whole point
    // of a turret, so nothing here swings out through the hopper.
    const trayX = farX - TR.length / 2 - 0.1 + 1.7;
    trayFloor.position.set(trayX, farY - 0.1, 0);
    trayFloor.rotation.z = 0.14;
    trayFloor.castShadow = true;
    turret.add(trayFloor);
    for (const sy of [-1, 1]) {
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(TR.length, TR.wallHeight, TR.thickness),
        trayMat,
      );
      wall.position.set(trayX, farY - 0.1 + TR.wallHeight / 2, sy * (TR.width / 2));
      wall.rotation.z = 0.14;
      turret.add(wall);
    }
    // the funnel that necks the trough down to the width of the arc
    const trayFunnelShape = new THREE.Shape();
    trayFunnelShape.moveTo(-TR.width / 2, 0);
    trayFunnelShape.lineTo(TR.width / 2, 0);
    trayFunnelShape.lineTo(CW.halfWidth - 0.1, 1.5);
    trayFunnelShape.lineTo(-CW.halfWidth + 0.1, 1.5);
    trayFunnelShape.closePath();
    const trayFunnelGeo = new THREE.ExtrudeGeometry(trayFunnelShape, {
      depth: TR.thickness,
      bevelEnabled: false,
    });
    const trayFunnel = new THREE.Mesh(trayFunnelGeo, trayMat);
    trayFunnel.rotation.y = Math.PI / 2;
    trayFunnel.position.set(farX - 0.1, farY - 0.2, 0);
    turret.add(trayFunnel);
    // the roller at the mouth of the tray that pushes the element into the nip
    const feedRoll = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, TR.width - 0.4, 14),
      rubberMat,
    );
    feedRoll.rotation.x = Math.PI / 2;
    feedRoll.position.set(farX - 0.35, farY + 0.6, 0);
    turret.add(feedRoll);

    // muzzle marker at the mouth of the cowl: lit when the turret has the CELL
    const muzzle = new THREE.Mesh(
      new THREE.TorusGeometry(0.4, 0.1, 8, 18),
      new THREE.MeshStandardMaterial({
        color: 0x2dd4bf,
        emissive: 0x114b44,
        roughness: 0.3,
        metalness: 0.5,
      }),
    );
    muzzle.name = "barrel";
    muzzle.position.set(tipX, tipY, 0);
    muzzle.rotation.y = Math.PI / 2;
    muzzle.rotation.x = exit;
    turret.add(muzzle);

    g.add(turret);
    this.turret = turret;

    // ---- The proboscis: rear mounted, comes out the front. The carriage
    // and its arm live at the back of the chassis and ride the slide mounts
    // forward, pushing the wide curved head out under the intake.
    const prob = new THREE.Group();
    prob.name = "proboscis";
    const P = ROBOT.proboscis;
    const probSteel = new THREE.MeshStandardMaterial({
      color: 0x1d2025,
      roughness: 0.6,
      metalness: 0.35,
    });
    const scoopMat = new THREE.MeshStandardMaterial({
      color: P.color,
      roughness: 0.45,
      metalness: 0.45,
      side: THREE.DoubleSide,
    });
    // The carriage at the back, on the slides.
    const car = new THREE.Mesh(
      new THREE.BoxGeometry(P.carriage.length, P.carriage.height, P.carriage.width),
      probSteel,
    );
    car.position.set(P.carriage.x, P.carriage.y, 0);
    prob.add(car);
    // The wide thin connector the carriage pushes, measured in the CAD. It
    // had been a bar 2.4 across down the middle of the robot, which nothing
    // in the CAD stands within an inch of.
    const headFront = halfL + P.stowed;
    {
      const PC = ROBOT.probConnector;
      const con = new THREE.Mesh(
        new THREE.BoxGeometry(PC.frontX - PC.backX, PC.thickness, PC.width),
        probSteel,
      );
      con.position.set((PC.backX + PC.frontX) / 2, PC.y, 0);
      prob.add(con);
      // and the two telescoping stages of rail that carry the head forward
      for (const R of ROBOT.probRails) {
        for (const side of [-1, 1]) {
          const rail = new THREE.Mesh(
            new THREE.BoxGeometry(R.frontX - R.backX, R.top - R.bottom, 0.4),
            probSteel,
          );
          rail.position.set(
            (R.backX + R.frontX) / 2,
            (R.bottom + R.top) / 2,
            side * R.z,
          );
          prob.add(rail);
        }
      }
    }
    // The curved head: a wide shallow scoop that sweeps POLLEN along the
    // floor, with its leading lip turned down.
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(P.headLength, P.height, P.width),
      scoopMat,
    );
    head.position.set(headFront - P.headLength / 2, P.z, 0);
    prob.add(head);
    const lip = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, P.height + P.scoopDepth, P.width),
      scoopMat,
    );
    lip.position.set(headFront - 0.09, P.z - P.scoopDepth / 2, 0);
    prob.add(lip);
    // the servo that drives it, on its bracket at the back of the chassis
    {
      const PS = ROBOT.probServo;
      const PB = ROBOT.probBracket;
      const brk = new THREE.Mesh(
        new THREE.BoxGeometry(PB.frontX - PB.backX, PB.top - PB.bottom, PB.outer - PB.inner),
        anodized,
      );
      brk.position.set(
        (PB.backX + PB.frontX) / 2,
        (PB.bottom + PB.top) / 2,
        (PB.inner + PB.outer) / 2,
      );
      g.add(brk);
      const sv = new THREE.Mesh(
        new THREE.BoxGeometry(PS.size, PS.size, PS.length),
        probSteel,
      );
      sv.position.set(PS.x, PS.y, PS.z);
      g.add(sv);
      // and the arm reaching out from it toward the plate
      const PE = ROBOT.probExtension;
      const ext = new THREE.Mesh(
        new THREE.BoxGeometry(PE.frontX - PE.backX, PE.top - PE.bottom, PE.outer - PE.inner),
        probSteel,
      );
      ext.position.set(
        (PE.backX + PE.frontX) / 2,
        (PE.bottom + PE.top) / 2,
        (PE.inner + PE.outer) / 2,
      );
      g.add(ext);
    }
    g.add(prob);

    // the shaft braced across the front between the inner plates
    {
      const FB = ROBOT.frontBrace;
      const br = new THREE.Mesh(
        new THREE.CylinderGeometry(FB.diameter / 2, FB.diameter / 2, ROBOT.plate.innerAt * 2, 10),
        steelMat,
      );
      br.rotation.x = Math.PI / 2;
      br.position.set(FB.x, FB.y, 0);
      g.add(br);
    }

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
      // The engine owns how fast the wheel is turning, so the picture and the
      // physics cannot disagree about whether it is up to speed.
      this.shaftSpin = 0.92 * s.flywheel;
      // The inertia rides on the motor shaft. The wheels hang off the belt, so
      // they turn at the pulley ratio, the same way round but slower.
      const ratio = ROBOT.shooter.drivePulleyDiameter / ROBOT.shooter.drivenPulleyDiameter;
      const rate: Record<string, number> = {
        inertia: this.shaftSpin,
        flywheel: this.shaftSpin * ratio,
      };
      for (const name of ["flywheel", "inertia"]) {
        const o = this.turret.getObjectByName(name);
        if (o) o.rotation.z += rate[name];
      }
    }

    // The proboscis slides out of the nose while we are drawing POLLEN from a
    // FLOWER and runs back in the moment we pull away.
    const prob = this.robot.getObjectByName("proboscis");
    if (prob) {
      // The whole slide rides out as one piece, built in its stowed place.
      prob.position.x = proboscisOut(s.proboscis) - ROBOT.proboscis.stowed;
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
