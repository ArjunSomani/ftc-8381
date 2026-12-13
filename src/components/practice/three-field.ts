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
  HIVE_CELL_OFFSET,
  HIVE_RIM_HEIGHT,
  CELL_OPEN_HALF_W,
  CELL_OPEN_HALF_L,
  CELL_DEPTH,
  AFRAME_LEGS,
  FLOWERS,
  ROBOT_SIZE,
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

  /** Camera in the RED alliance zone (behind the left wall), driver eye height. */
  private setDriverCamera() {
    this.camera.position.set(-(FIELD / 2) - 40, 64, 0);
    this.camera.lookAt(26, -4, 0);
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
    floor.rotation.x = -Math.PI / 2;
    // align texture: field x -> world x, field y -> world z
    floor.rotation.z = Math.PI;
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
    const half = FIELD / 2;
    add(-half, 0, t, FIELD, 0xef6f6c); // left = red
    add(half, 0, t, FIELD, 0x5296ff); // right = blue
    add(0, -half, FIELD, t, 0x3a3f49); // top
    add(0, half, FIELD, t, 0x3a3f49); // bottom
  }

  private buildHives() {
    // Manual 9.6: a welded metal A-FRAME carries a pivot axis; two bi-stable
    // CELLS tilt on it. The pivot is set so the tilted-up cell's opening lands at
    // HIVE_RIM_HEIGHT, where the engine ballistics score a shot.
    // Brushed aluminum A-frame: high metalness, mid roughness, env reflections.
    const legMat = new THREE.MeshStandardMaterial({
      color: 0xb9c0cc,
      roughness: 0.34,
      metalness: 0.92,
      envMapIntensity: 1.1,
    });
    const PIVOT_Y = HIVE_RIM_HEIGHT - 9.5;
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
    // pivot crossbar spanning the two hives
    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.4, HIVES[1].x - HIVES[0].x + 10, 12),
      legMat,
    );
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, PIVOT_Y, 0);
    bar.castShadow = true;
    this.scene.add(bar);

    // Opening 20" x 14" (manual), cell 12" deep. Local cell frame: x = opening
    // width, y = vertical depth (opening is the +y face), z = opening length.
    const OW = CELL_OPEN_HALF_W * 2; // 20
    const OL = CELL_OPEN_HALF_L * 2; // 14
    const DEP = CELL_DEPTH; // 12
    const PANEL = 0.4;
    const nectarGeo = new THREE.SphereGeometry(1.8, 12, 10);

    // Real clear polycarbonate, shared across all four cells: physical glass with
    // transmission + a touch of thickness so it refracts and picks up the env,
    // and clearcoat for the wet sheen of molded plastic.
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

    HIVES.forEach((h, i) => {
      const allianceColor = i === 0 ? 0xef6f6c : 0x5296ff;
      const nectarMat = new THREE.MeshStandardMaterial({
        color: allianceColor,
        roughness: 0.82,
        metalness: 0,
        envMapIntensity: 0.4,
      });
      // Thin anodized-aluminum frame edging the clear bin (alliance-tinted).
      const edgeMat = new THREE.MeshStandardMaterial({
        color: allianceColor,
        roughness: 0.3,
        metalness: 0.85,
        envMapIntensity: 1.0,
      });
      const g = new THREE.Group();
      g.position.set(wx(h.x), PIVOT_Y, 0);
      const content: { neg: THREE.Mesh[]; pos: THREE.Mesh[] } = { neg: [], pos: [] };

      for (const sgn of [-1, 1]) {
        const cell = new THREE.Group();

        // Clear bin: closed floor + four clear walls, open top (the scoring face).
        const floor = new THREE.Mesh(new THREE.BoxGeometry(OW, PANEL, OL), glassMat);
        floor.position.y = -DEP / 2;
        const wallPX = new THREE.Mesh(new THREE.BoxGeometry(PANEL, DEP, OL), glassMat);
        wallPX.position.set(OW / 2, 0, 0);
        const wallNX = new THREE.Mesh(new THREE.BoxGeometry(PANEL, DEP, OL), glassMat);
        wallNX.position.set(-OW / 2, 0, 0);
        const wallPZ = new THREE.Mesh(new THREE.BoxGeometry(OW, DEP, PANEL), glassMat);
        wallPZ.position.set(0, 0, OL / 2);
        const wallNZ = new THREE.Mesh(new THREE.BoxGeometry(OW, DEP, PANEL), glassMat);
        wallNZ.position.set(0, 0, -OL / 2);
        cell.add(floor, wallPX, wallNX, wallPZ, wallNZ);

        // Metal rim around the opening (four edge bars) for definition.
        const rimLX = new THREE.Mesh(new THREE.BoxGeometry(OW + 1, 1, 1), edgeMat);
        rimLX.position.set(0, DEP / 2, OL / 2);
        const rimLX2 = rimLX.clone();
        rimLX2.position.set(0, DEP / 2, -OL / 2);
        const rimLZ = new THREE.Mesh(new THREE.BoxGeometry(1, 1, OL + 1), edgeMat);
        rimLZ.position.set(OW / 2, DEP / 2, 0);
        const rimLZ2 = rimLZ.clone();
        rimLZ2.position.set(-OW / 2, DEP / 2, 0);
        for (const b of [rimLX, rimLX2, rimLZ, rimLZ2]) b.castShadow = true;
        cell.add(rimLX, rimLX2, rimLZ, rimLZ2);

        // AprilTag plate on the underside of the bin floor (manual: tags under
        // each cell), a dark square the vision target would sit on.
        const tag = new THREE.Mesh(
          new THREE.BoxGeometry(6, 0.3, 6),
          new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.9 }),
        );
        tag.position.y = -DEP / 2 - 0.3;
        cell.add(tag);

        // Up to TIP_THRESHOLD elements resting on the bin floor, in a grid.
        const dots: THREE.Mesh[] = [];
        for (let k = 0; k < 6; k++) {
          const d = new THREE.Mesh(nectarGeo, nectarMat.clone());
          const col = (k % 3) - 1;
          const row = (k < 3 ? 0 : 1) - 0.5;
          d.position.set(col * 5.5, -DEP / 2 + 2, row * 4.5);
          d.visible = false;
          cell.add(d);
          dots.push(d);
        }
        if (sgn < 0) content.neg = dots;
        else content.pos = dots;
        cell.position.set(0, 0, sgn * HIVE_CELL_OFFSET);
        cell.name = sgn < 0 ? "cellNeg" : "cellPos";
        g.add(cell);
      }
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
      const base = s.hiveFlip[i] === 0 ? 0.46 : -0.46;
      const anim = s.hiveAnim[i];
      if (anim > 0) {
        // During a tip the hive rocks past its rest angle and settles, for a
        // physical "clunk" rather than a dead linear slide.
        const prog = 1 - anim / TIP_ANIM; // 0 -> 1 over the tip
        const dir = s.hiveFlip[i] === 0 ? 1 : -1;
        const wobble = Math.sin(prog * Math.PI * 2) * (1 - prog) * 0.1 * dir;
        g.rotation.x = lerp(g.rotation.x, base + wobble, 0.5);
      } else {
        g.rotation.x = lerp(g.rotation.x, base, 0.2);
      }
      // show the elements in BOTH cells (cellNeg is up when flip === 0). The
      // down cell keeps its staged NECTAR, visible resting in the lower cell.
      const up = s.hiveCell[i];
      const down = s.hiveDownCell[i];
      const upDots = s.hiveFlip[i] === 0 ? this.hiveContent[i].neg : this.hiveContent[i].pos;
      const downDots = s.hiveFlip[i] === 0 ? this.hiveContent[i].pos : this.hiveContent[i].neg;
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
