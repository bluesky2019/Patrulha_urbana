import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BanditKind,
  BuildingCollider,
  CameraMode,
  CityLayout,
  GamePhase,
  HudSnapshot,
  RadarBlip,
  VirtualInput,
} from './types';
import { PatrolAudio } from './audio';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import { buildCity } from './city';
import {
  CharacterRig,
  createBandit,
  createGetawayCar,
  createOfficer,
  createPoliceCar,
  createTrafficCar,
  PoliceCarRig,
  VehicleRig,
} from './models';

// Pre-allocated math helpers to keep zero GC allocations inside the render loop
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _camLook = new THREE.Vector3();

const HIGH_SCORE_KEY = 'patrulha_urbana_highscore_v1';

interface BanditEntity {
  id: number;
  kind: BanditKind;
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  speed: number;
  hp: number;
  maxHp: number;
  runCycle: number;
  targetX: number;
  targetZ: number;
  rethinkTimer: number;
  hitCooldown: number;
  rig: CharacterRig | VehicleRig;
}

interface TrafficEntity {
  x: number;
  z: number;
  dir: number; // 0=+x, 1=-x, 2=+z, 3=-z
  speed: number;
  roadIdx: number;
  rig: VehicleRig;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createGuideArrow(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const shape = new THREE.Shape();
  shape.moveTo(0, -1.05);
  shape.lineTo(0.65, 0.25);
  shape.lineTo(0, -0.05);
  shape.lineTo(-0.65, 0.25);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  const arrow = new THREE.Mesh(geo, mat);
  arrow.position.set(0, 0.14, -4.1);
  g.add(arrow);
  return g;
}

export class PatrolEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private textures: ProceduralTextureSet;
  private cityLayout: CityLayout;
  private audio = new PatrolAudio();

  private policeCar: PoliceCarRig;
  private officer: CharacterRig;
  private guideArrow: THREE.Group;

  private bandits: BanditEntity[] = [];
  private traffic: TrafficEntity[] = [];
  private particles: BurstParticle[] = [];
  private particleGeo: THREE.BoxGeometry;
  private particleRedMat: THREE.MeshBasicMaterial;
  private particleBlueMat: THREE.MeshBasicMaterial;
  private particleGoldMat: THREE.MeshBasicMaterial;

  // Game state
  private phase: GamePhase = 'menu';
  private score = 0;
  private highScore = 0;
  private arrests = 0;
  private shift = 1;
  private shiftArrests = 0;
  private shiftTarget = 3;
  private timeLeft = 95;
  private combo = 0;
  private comboTimer = 0;
  private nextBanditId = 1;

  // Player state
  private carX = 0;
  private carZ = 31;
  private carYaw = 0;
  private carSpeed = 0;
  private steerAngle = 0;
  private wheelSpin = 0;

  private officerX = 0;
  private officerZ = 31;
  private officerYaw = 0;
  private officerRunCycle = 0;
  private officerDashTimer = 0;
  private officerDashCooldown = 0;

  private inVehicle = true;
  private sirenOn = true;
  private turbo = 100;
  private cameraMode: CameraMode = 'chase';
  private sirenClock = 0;
  private menuOrbitAngle = 0;
  private screenShake = 0;

  // Capture tracking
  private captureTargetId: number | null = null;
  private captureProgress = 0;
  private captureTargetKind: BanditKind | null = null;

  // Toast notifications
  private toastText: string | null = null;
  private toastTone: 'arrest' | 'alert' | 'info' = 'info';
  private toastTimer = 0;
  private toastKey = 0;

  // Input state
  private keys = new Set<string>();
  private virtualInput: VirtualInput = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    turbo: false,
    action: false,
  };

  // Loop & timing
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private hudEmitAccum = 0;
  private shiftClearTimer = 0;
  private camCurrentPos = new THREE.Vector3(0, 10, 48);
  private camCurrentLook = new THREE.Vector3(0, 2, 31);

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareGl();

    try {
      const saved = localStorage.getItem(HIGH_SCORE_KEY);
      if (saved) this.highScore = Math.max(0, parseInt(saved, 10) || 0);
    } catch {
      this.highScore = 0;
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const skyColor = 0xc9dce8;
    this.scene.background = new THREE.Color(skyColor);
    this.scene.fog = new THREE.FogExp2(skyColor, 0.0036);

    // Environment reflection map for crisp metallic & glass highlights
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.2, 650);

    // Warm golden-hour key light + cool sky hemisphere fill
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x4b5563, 0.92);
    hemi.position.set(0, 120, 0);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xffe4b5, 1.85);
    this.sunLight.position.set(70, 110, 55);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    const d = 75;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Rim backlight for crisp car & building silhouettes
    const rim = new THREE.DirectionalLight(0x93c5fd, 0.48);
    rim.position.set(-80, 50, -70);
    this.scene.add(rim);

    // Build textures & city
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    const builtCity = buildCity(this.textures, !this.isSoftwareGl);
    this.scene.add(builtCity.group);
    this.cityLayout = builtCity.layout;

    // Build player cruiser & officer
    this.policeCar = createPoliceCar(!this.isSoftwareGl);
    this.scene.add(this.policeCar.group);

    this.officer = createOfficer(!this.isSoftwareGl);
    this.officer.group.visible = false;
    this.scene.add(this.officer.group);

    // Ground waypoint chevron pointing to closest bandit
    this.guideArrow = createGuideArrow();
    this.scene.add(this.guideArrow);

    // Particle pool assets
    this.particleGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
    this.particleRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    this.particleBlueMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6 });
    this.particleGoldMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

    this.resetWorldForMenu();
    this.spawnTraffic(14);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.lastTime = performance.now();
    this.emitHud();
    this.tick();
  }

  public getCityLayout(): CityLayout {
    return this.cityLayout;
  }

  public startGame(): void {
    this.audio.unlock();
    this.audio.playRadioChirp();
    this.score = 0;
    this.arrests = 0;
    this.shift = 1;
    this.combo = 0;
    this.comboTimer = 0;
    this.turbo = 100;
    this.sirenOn = true;
    this.inVehicle = true;
    this.audio.setSiren(true);

    this.carX = this.cityLayout.roadCenters[2];
    this.carZ = this.cityLayout.roadCenters[3] + 18;
    this.carYaw = 0;
    this.carSpeed = 0;
    this.steerAngle = 0;
    this.officerX = this.carX + 2.5;
    this.officerZ = this.carZ;
    this.officerYaw = 0;
    this.officer.group.visible = false;
    this.policeCar.group.position.set(this.carX, 0, this.carZ);
    this.policeCar.group.rotation.y = this.carYaw;

    this.startShift(1);
    this.phase = 'playing';
    this.showToast('Turno 1: prenda 3 bandidos na cidade!', 'alert');
    this.emitHud();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.audio.setSiren(false);
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.audio.setSiren(this.sirenOn);
      this.lastTime = performance.now();
      this.emitHud();
    }
  }

  public toggleSiren(): void {
    this.audio.unlock();
    this.sirenOn = !this.sirenOn;
    this.audio.setSiren(this.sirenOn && this.phase === 'playing');
    this.showToast(this.sirenOn ? 'Sirene ligada' : 'Sirene desligada', 'info');
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.emitHud();
  }

  public cycleCamera(): void {
    const order: CameraMode[] = ['chase', 'hood', 'tactical'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    const labels: Record<CameraMode, string> = {
      chase: 'Câmera de perseguição',
      hood: 'Câmera no capô',
      tactical: 'Câmera tática alta',
    };
    this.showToast(labels[this.cameraMode], 'info');
    this.emitHud();
  }

  public toggleVehicle(): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    if (this.inVehicle) {
      // Exit cruiser on left side
      const leftX = -Math.cos(this.carYaw) * 2.55;
      const leftZ = Math.sin(this.carYaw) * 2.55;
      this.officerX = this.carX + leftX;
      this.officerZ = this.carZ + leftZ;
      this.resolveEntityCollisions(this.officerX, this.officerZ, 0.5, (nx, nz) => {
        this.officerX = nx;
        this.officerZ = nz;
      });
      this.officerYaw = this.carYaw;
      this.inVehicle = false;
      this.carSpeed *= 0.25;
      this.officer.group.visible = true;
      this.showToast('A pé! Use Espaço para dar arrancada', 'info');
      this.audio.playRadioChirp();
    } else {
      const dist = Math.hypot(this.officerX - this.carX, this.officerZ - this.carZ);
      if (dist <= 6.2) {
        this.inVehicle = true;
        this.officer.group.visible = false;
        this.showToast('De volta à viatura', 'info');
        this.audio.playRadioChirp();
      } else {
        this.showToast('Aproxime-se da viatura para entrar', 'alert');
      }
    }
    this.emitHud();
  }

  public triggerAction(): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    if (!this.inVehicle && this.officerDashCooldown <= 0) {
      this.officerDashTimer = 0.28;
      this.officerDashCooldown = 1.15;
      this.audio.playRadioChirp();
    } else if (this.inVehicle && this.turbo >= 15) {
      this.virtualInput.turbo = true;
      window.setTimeout(() => {
        this.virtualInput.turbo = false;
      }, 380);
    }
  }

  public setVirtualInput(patch: Partial<VirtualInput>): void {
    this.virtualInput = { ...this.virtualInput, ...patch };
  }

  private resetWorldForMenu(): void {
    this.clearBandits();
    this.carX = this.cityLayout.roadCenters[2];
    this.carZ = this.cityLayout.roadCenters[3] + 12;
    this.carYaw = -0.35;
    this.policeCar.group.position.set(this.carX, 0, this.carZ);
    this.policeCar.group.rotation.y = this.carYaw;
    this.sirenOn = true;
    // Preview bandits roaming in the menu backdrop
    this.spawnBanditsForShift(1);
  }

  private startShift(shiftNum: number): void {
    this.shift = shiftNum;
    this.shiftArrests = 0;
    this.shiftTarget = Math.min(8, 2 + shiftNum);
    this.timeLeft = Math.max(65, 95 - (shiftNum - 1) * 4) + shiftNum * 6;
    this.captureTargetId = null;
    this.captureProgress = 0;
    this.clearBandits();
    this.spawnBanditsForShift(shiftNum);
  }

  private clearBandits(): void {
    for (const b of this.bandits) {
      this.scene.remove(b.rig.group);
    }
    this.bandits = [];
  }

  private spawnBanditsForShift(shiftNum: number): void {
    const footColors = [0xdc2626, 0xea580c, 0xca8a04, 0xdb2777];
    const carColors = [0xb91c1c, 0xd97706, 0x0f766e, 0x1e293b];
    const carCount = shiftNum === 1 ? 1 : Math.min(3, Math.floor(shiftNum * 0.75) + 1);
    const footCount = this.shiftTarget - carCount;

    for (let i = 0; i < footCount; i++) {
      this.spawnSingleBandit('foot', footColors[i % footColors.length], shiftNum);
    }
    for (let i = 0; i < carCount; i++) {
      this.spawnSingleBandit('car', carColors[i % carColors.length], shiftNum);
    }
  }

  private spawnSingleBandit(kind: BanditKind, color: number, shiftNum: number): void {
    const px = this.inVehicle ? this.carX : this.officerX;
    const pz = this.inVehicle ? this.carZ : this.officerZ;

    let sx = 0;
    let sz = 0;
    if (kind === 'foot') {
      const spots = this.cityLayout.sidewalkSpots;
      let best = spots[Math.floor(Math.random() * spots.length)];
      for (let attempt = 0; attempt < 20; attempt++) {
        const candidate = spots[Math.floor(Math.random() * spots.length)];
        const dist = Math.hypot(candidate.x - px, candidate.z - pz);
        if (dist > 55 && dist < 165) {
          best = candidate;
          break;
        }
      }
      sx = best.x;
      sz = best.z;
    } else {
      const roads = this.cityLayout.roadCenters;
      for (let attempt = 0; attempt < 24; attempt++) {
        const rx = roads[Math.floor(Math.random() * roads.length)];
        const rz = roads[Math.floor(Math.random() * roads.length)];
        const dist = Math.hypot(rx - px, rz - pz);
        if (dist > 65) {
          sx = rx + 4;
          sz = rz;
          break;
        }
      }
    }

    const rig = kind === 'foot' ? createBandit(!this.isSoftwareGl, color) : createGetawayCar(!this.isSoftwareGl, color);
    rig.group.position.set(sx, 0, sz);
    this.scene.add(rig.group);

    const maxHp = kind === 'car' ? 100 + (shiftNum - 1) * 18 : 100;
    this.bandits.push({
      id: this.nextBanditId++,
      kind,
      x: sx,
      z: sz,
      yaw: Math.random() * Math.PI * 2,
      vx: 0,
      vz: 0,
      speed: kind === 'foot' ? 7.6 + shiftNum * 0.45 : 15.5 + shiftNum * 1.15,
      hp: maxHp,
      maxHp,
      runCycle: Math.random() * Math.PI * 2,
      targetX: sx,
      targetZ: sz,
      rethinkTimer: 0,
      hitCooldown: 0,
      rig,
    });
  }

  private spawnTraffic(count: number): void {
    const colors = [0x94a3b8, 0x475569, 0xe2e8f0, 0x3b82f6, 0x16a34a, 0x78716c, 0xfbbf24];
    const roads = this.cityLayout.roadCenters;

    for (let i = 0; i < count; i++) {
      const roadIdx = i % roads.length;
      const dir = i % 4; // 0:+x, 1:-x, 2:+z, 3:-z
      const laneOffset = 4.2;
      let x = 0;
      let z = 0;
      const pos = (Math.random() - 0.5) * this.cityLayout.halfSize * 1.75;
      if (dir === 0) {
        x = pos;
        z = roads[roadIdx] + laneOffset;
      } else if (dir === 1) {
        x = pos;
        z = roads[roadIdx] - laneOffset;
      } else if (dir === 2) {
        x = roads[roadIdx] - laneOffset;
        z = pos;
      } else {
        x = roads[roadIdx] + laneOffset;
        z = pos;
      }

      const rig = createTrafficCar(colors[i % colors.length]);
      rig.group.position.set(x, 0, z);
      this.scene.add(rig.group);
      this.traffic.push({
        x,
        z,
        dir,
        speed: 7.5 + (i % 3) * 2.1,
        roadIdx,
        rig,
      });
    }
  }

  private showToast(text: string, tone: 'arrest' | 'alert' | 'info'): void {
    this.toastText = text;
    this.toastTone = tone;
    this.toastTimer = 2.6;
    this.toastKey += 1;
  }

  private spawnBurst(x: number, y: number, z: number, count = 18): void {
    const mats = [this.particleRedMat, this.particleBlueMat, this.particleGoldMat];
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.particleGeo, mats[i % mats.length]);
      mesh.position.set(x, y, z);
      const angle = Math.random() * Math.PI * 2;
      const spd = 3 + Math.random() * 8;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(angle) * spd,
        vy: 3.5 + Math.random() * 6.5,
        vz: Math.sin(angle) * spd,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.45,
      });
    }
  }

  private resolveEntityCollisions(
    x: number,
    z: number,
    radius: number,
    apply: (nx: number, nz: number, hit: boolean) => void,
  ): void {
    let nx = x;
    let nz = z;
    let hit = false;
    const limit = this.cityLayout.halfSize + this.cityLayout.roadWidth * 0.45 - radius;
    if (nx < -limit) {
      nx = -limit;
      hit = true;
    } else if (nx > limit) {
      nx = limit;
      hit = true;
    }
    if (nz < -limit) {
      nz = -limit;
      hit = true;
    } else if (nz > limit) {
      nz = limit;
      hit = true;
    }

    const colliders: BuildingCollider[] = this.cityLayout.colliders;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      const closestX = Math.max(c.minX, Math.min(nx, c.maxX));
      const closestZ = Math.max(c.minZ, Math.min(nz, c.maxZ));
      const dx = nx - closestX;
      const dz = nz - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        hit = true;
        if (distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          nx += (dx / dist) * overlap;
          nz += (dz / dist) * overlap;
        } else {
          const pushL = Math.abs(nx - c.minX);
          const pushR = Math.abs(c.maxX - nx);
          const pushT = Math.abs(nz - c.minZ);
          const pushB = Math.abs(c.maxZ - nz);
          const minP = Math.min(pushL, pushR, pushT, pushB);
          if (minP === pushL) nx = c.minX - radius;
          else if (minP === pushR) nx = c.maxX + radius;
          else if (minP === pushT) nz = c.minZ - radius;
          else nz = c.maxZ + radius;
        }
      }
    }

    apply(nx, nz, hit);
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)
    ) {
      e.preventDefault();
    }
    this.keys.add(code);

    if (e.repeat) return;

    if (this.phase === 'menu' && (code === 'Enter' || code === 'Space')) {
      this.startGame();
      return;
    }

    if (code === 'KeyF') this.toggleSiren();
    else if (code === 'KeyV') this.toggleVehicle();
    else if (code === 'KeyC') this.cycleCamera();
    else if (code === 'KeyM') this.toggleMute();
    else if (code === 'KeyP' || code === 'Escape') this.togglePause();
    else if (code === 'Space' || code === 'KeyE') this.triggerAction();
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
  };

  private readControls() {
    const forward = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.virtualInput.forward;
    const backward = this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.virtualInput.backward;
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.virtualInput.left;
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.virtualInput.right;
    const turbo = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.virtualInput.turbo;
    return { forward, backward, left, right, turbo };
  }

  private arrestBandit(b: BanditEntity): void {
    this.scene.remove(b.rig.group);
    this.bandits = this.bandits.filter((item) => item.id !== b.id);

    this.arrests += 1;
    this.shiftArrests += 1;
    this.combo = this.comboTimer > 0 ? this.combo + 1 : 1;
    this.comboTimer = 11;

    const basePts = b.kind === 'car' ? 350 : 200;
    const bonus = (this.combo - 1) * 75 + (this.sirenOn ? 25 : 0);
    const total = basePts + bonus;
    this.score += total;
    this.timeLeft += b.kind === 'car' ? 14 : 9;

    if (this.score > this.highScore) {
      this.highScore = this.score;
      try {
        localStorage.setItem(HIGH_SCORE_KEY, String(this.highScore));
      } catch {
        // Ignore storage errors
      }
    }

    this.spawnBurst(b.x, 1.5, b.z, b.kind === 'car' ? 28 : 18);
    this.screenShake = 0.45;
    this.audio.playArrest();
    this.captureTargetId = null;
    this.captureProgress = 0;
    this.captureTargetKind = null;

    const label = b.kind === 'car' ? 'Veículo interceptado!' : 'Bandido preso!';
    this.showToast(`${label} +${total}${this.combo > 1 ? ` (x${this.combo})` : ''}`, 'arrest');

    if (this.shiftArrests >= this.shiftTarget) {
      this.phase = 'shift_clear';
      this.shiftClearTimer = 2.6;
      this.audio.playShiftClear();
      this.showToast(`Turno ${this.shift} concluído!`, 'arrest');
    }

    this.emitHud();
  }

  private updatePlayer(dt: number): void {
    const { forward, backward, left, right, turbo } = this.readControls();
    let boosting = false;

    if (this.inVehicle) {
      const accel = forward ? 26 : backward ? -20 : 0;
      boosting = turbo && forward && this.turbo > 4;
      const topSpeed = boosting ? 41 : 28.5;

      if (boosting) {
        this.turbo = Math.max(0, this.turbo - dt * 36);
      } else {
        this.turbo = Math.min(100, this.turbo + dt * 16);
      }

      if (accel !== 0) {
        this.carSpeed += accel * dt * (boosting ? 1.55 : 1);
      } else {
        this.carSpeed *= Math.exp(-3.1 * dt);
      }
      this.carSpeed = Math.max(-13, Math.min(topSpeed, this.carSpeed));

      const steerInput = (left ? 1 : 0) - (right ? 1 : 0);
      this.steerAngle = THREE.MathUtils.damp(this.steerAngle, steerInput * 0.45, 11, dt);

      const speedFactor = Math.min(1, Math.abs(this.carSpeed) / 9);
      const reverseSign = this.carSpeed >= -0.2 ? 1 : -1;
      this.carYaw += steerInput * 2.55 * speedFactor * reverseSign * dt;

      const fx = -Math.sin(this.carYaw);
      const fz = -Math.cos(this.carYaw);
      const nx = this.carX + fx * this.carSpeed * dt;
      const nz = this.carZ + fz * this.carSpeed * dt;

      this.resolveEntityCollisions(nx, nz, 1.55, (rx, rz, hit) => {
        this.carX = rx;
        this.carZ = rz;
        if (hit && Math.abs(this.carSpeed) > 6) {
          this.audio.playImpact(Math.abs(this.carSpeed) / 35);
          this.screenShake = Math.max(this.screenShake, 0.25);
          this.carSpeed *= 0.45;
        }
      });

      this.wheelSpin += this.carSpeed * dt * 2.1;
      this.policeCar.wheels.forEach((w, idx) => {
        if (idx < 2) w.rotation.y = this.steerAngle;
        w.children[0].rotation.x = this.wheelSpin;
      });
      this.policeCar.brakeMat.emissiveIntensity = backward ? 3.0 : 0.9;
      this.policeCar.group.position.set(this.carX, 0, this.carZ);
      this.policeCar.group.rotation.y = this.carYaw;
    } else {
      // On foot pursuit mode
      this.turbo = Math.min(100, this.turbo + dt * 18);
      if (this.officerDashCooldown > 0) this.officerDashCooldown -= dt;
      if (this.officerDashTimer > 0) this.officerDashTimer -= dt;

      const moveForward = (forward ? 1 : 0) - (backward ? 1 : 0);
      const turnInput = (left ? 1 : 0) - (right ? 1 : 0);
      this.officerYaw += turnInput * 3.1 * dt;

      const dashBoost = this.officerDashTimer > 0 ? 1.85 : 1;
      const sprintBoost = turbo && this.turbo > 8 ? 1.35 : 1;
      if (turbo && moveForward !== 0 && this.turbo > 8) {
        this.turbo = Math.max(0, this.turbo - dt * 22);
      }

      const speed = 11.2 * dashBoost * sprintBoost * (moveForward >= 0 ? 1 : 0.72);
      const vx = -Math.sin(this.officerYaw) * moveForward * speed;
      const vz = -Math.cos(this.officerYaw) * moveForward * speed;

      this.resolveEntityCollisions(this.officerX + vx * dt, this.officerZ + vz * dt, 0.52, (rx, rz) => {
        this.officerX = rx;
        this.officerZ = rz;
      });

      const moving = Math.abs(moveForward) > 0.1;
      this.officerRunCycle += dt * (moving ? 14 : 2);
      const swing = moving ? Math.sin(this.officerRunCycle) * 0.75 : 0;
      this.officer.leftLeg.rotation.x = swing;
      this.officer.rightLeg.rotation.x = -swing;
      this.officer.leftArm.rotation.x = -swing * 0.85;
      this.officer.rightArm.rotation.x = swing * 0.85;
      this.officer.group.position.set(this.officerX, 0, this.officerZ);
      this.officer.group.rotation.y = this.officerYaw;
      this.carSpeed *= Math.exp(-4 * dt);
    }

    this.audio.update(
      dt,
      this.phase === 'playing',
      Math.abs(this.carSpeed) / 30,
      this.inVehicle,
      boosting,
    );
  }

  private updateBanditsAndCapture(dt: number): void {
    const px = this.inVehicle ? this.carX : this.officerX;
    const pz = this.inVehicle ? this.carZ : this.officerZ;

    let closestCaptureBandit: BanditEntity | null = null;
    let closestCaptureDist = Infinity;

    for (let i = this.bandits.length - 1; i >= 0; i--) {
      const b = this.bandits[i];
      if (b.hitCooldown > 0) b.hitCooldown -= dt;

      const dx = b.x - px;
      const dz = b.z - pz;
      const dist = Math.hypot(dx, dz);

      // Update beacon ring pulse
      if (b.rig.beaconRing) {
        const s = 1 + Math.sin(this.sirenClock * 5 + b.id) * 0.1;
        b.rig.beaconRing.scale.setScalar(s);
      }

      if (b.kind === 'foot') {
        b.rethinkTimer -= dt;
        const fleeAngle = Math.atan2(dx, dz);
        if (dist < 42 || b.rethinkTimer <= 0) {
          // Run generally away from officer with slight zigzag
          const jitter = Math.sin(this.sirenClock * 1.4 + b.id * 2.1) * 0.55;
          b.yaw = normalizeAngle(fleeAngle + jitter + Math.PI);
          b.targetX = b.x + Math.sin(fleeAngle + jitter) * 32;
          b.targetZ = b.z + Math.cos(fleeAngle + jitter) * 32;
          b.rethinkTimer = 0.7 + Math.random() * 0.6;
        }

        const dirX = b.targetX - b.x;
        const dirZ = b.targetZ - b.z;
        const dLen = Math.hypot(dirX, dirZ) || 1;
        const moveSpd = dist < 35 ? b.speed : b.speed * 0.58;
        const nx = b.x + (dirX / dLen) * moveSpd * dt;
        const nz = b.z + (dirZ / dLen) * moveSpd * dt;

        this.resolveEntityCollisions(nx, nz, 0.55, (rx, rz, hit) => {
          b.x = rx;
          b.z = rz;
          if (hit) {
            // Slide sideways around obstacles instead of getting pinned
            b.targetX = b.x + (Math.random() - 0.5) * 45;
            b.targetZ = b.z + (Math.random() - 0.5) * 45;
            b.rethinkTimer = 0.6;
          }
        });

        b.yaw = Math.atan2(-(dirX / dLen), -(dirZ / dLen));
        b.runCycle += dt * (moveSpd * 1.65);
        const charRig = b.rig as CharacterRig;
        const swing = Math.sin(b.runCycle) * 0.85;
        charRig.leftLeg.rotation.x = swing;
        charRig.rightLeg.rotation.x = -swing;
        charRig.leftArm.rotation.x = -swing * 0.85;
        charRig.rightArm.rotation.x = swing * 0.85;
        charRig.group.position.set(b.x, 0, b.z);
        charRig.group.rotation.y = b.yaw;

        // Instant arrest on foot dash/tackle or cruiser pull-up
        const arrestRange = this.inVehicle ? 5.6 : 3.2;
        if (this.phase === 'playing' && dist < arrestRange) {
          this.arrestBandit(b);
          continue;
        }
        if (dist < 12 && dist < closestCaptureDist) {
          closestCaptureDist = dist;
          closestCaptureBandit = b;
        }
      } else {
        // Getaway car AI: pick road intersections farthest from the police officer
        b.rethinkTimer -= dt;
        const toTargetDist = Math.hypot(b.targetX - b.x, b.targetZ - b.z);
        if (toTargetDist < 10 || b.rethinkTimer <= 0) {
          const roads = this.cityLayout.roadCenters;
          let bestScore = -Infinity;
          let bx = roads[0];
          let bz = roads[0];
          for (let rxIdx = 0; rxIdx < roads.length; rxIdx++) {
            for (let rzIdx = 0; rzIdx < roads.length; rzIdx++) {
              const cx = roads[rxIdx];
              const cz = roads[rzIdx];
              const dSelf = Math.hypot(cx - b.x, cz - b.z);
              if (dSelf < 28 || dSelf > 155) continue;
              const dOfficer = Math.hypot(cx - px, cz - pz);
              const score = dOfficer + Math.random() * 25;
              if (score > bestScore) {
                bestScore = score;
                bx = cx;
                bz = cz;
              }
            }
          }
          b.targetX = bx;
          b.targetZ = bz;
          b.rethinkTimer = 2.8;
        }

        const desiredYaw = Math.atan2(-(b.targetX - b.x), -(b.targetZ - b.z));
        const yawDiff = normalizeAngle(desiredYaw - b.yaw);
        b.yaw += Math.max(-2.1 * dt, Math.min(2.1 * dt, yawDiff));

        const spd = dist < 50 ? b.speed : b.speed * 0.72;
        const nx = b.x - Math.sin(b.yaw) * spd * dt;
        const nz = b.z - Math.cos(b.yaw) * spd * dt;
        this.resolveEntityCollisions(nx, nz, 1.55, (rx, rz, hit) => {
          b.x = rx;
          b.z = rz;
          if (hit) {
            b.yaw += 1.4;
            b.rethinkTimer = 0.2;
          }
        });

        const carRig = b.rig as VehicleRig;
        carRig.group.position.set(b.x, 0, b.z);
        carRig.group.rotation.y = b.yaw;
        carRig.wheels.forEach((w) => {
          w.children[0].rotation.x += spd * dt * 2.0;
        });

        // Ramming & boxing-in interception!
        if (this.phase === 'playing') {
          if (this.inVehicle && dist < 4.5 && b.hitCooldown <= 0) {
            const impactDmg = 28 + Math.abs(this.carSpeed) * 1.4;
            b.hp -= impactDmg;
            b.hitCooldown = 0.55;
            this.audio.playImpact(0.85);
            this.screenShake = Math.max(this.screenShake, 0.35);
            this.spawnBurst((b.x + px) * 0.5, 1.1, (b.z + pz) * 0.5, 10);
            this.showToast(`Impacto! Integridade do fugitivo: ${Math.max(0, Math.round((b.hp / b.maxHp) * 100))}%`, 'info');
            if (b.hp <= 0) {
              this.arrestBandit(b);
              continue;
            }
          }

          if (dist < 11.5 && dist < closestCaptureDist) {
            closestCaptureDist = dist;
            closestCaptureBandit = b;
            // Sustained proximity arrest (boxing in the car)
            if (dist < 7.8) {
              b.hp -= dt * (this.sirenOn ? 38 : 26);
              if (b.hp <= 0) {
                this.arrestBandit(b);
                continue;
              }
            }
          }
        }
      }
    }

    if (closestCaptureBandit) {
      this.captureTargetId = closestCaptureBandit.id;
      this.captureTargetKind = closestCaptureBandit.kind;
      this.captureProgress =
        closestCaptureBandit.kind === 'car'
          ? 1 - Math.max(0, closestCaptureBandit.hp / closestCaptureBandit.maxHp)
          : Math.max(0, Math.min(1, 1 - closestCaptureDist / 12));
    } else {
      this.captureTargetId = null;
      this.captureTargetKind = null;
      this.captureProgress = 0;
    }
  }

  private updateTraffic(dt: number): void {
    const limit = this.cityLayout.halfSize + 6;
    const px = this.inVehicle ? this.carX : this.officerX;
    const pz = this.inVehicle ? this.carZ : this.officerZ;

    for (const t of this.traffic) {
      if (t.dir === 0) {
        t.x += t.speed * dt;
        t.rig.group.rotation.y = -Math.PI / 2;
        if (t.x > limit) t.x = -limit;
      } else if (t.dir === 1) {
        t.x -= t.speed * dt;
        t.rig.group.rotation.y = Math.PI / 2;
        if (t.x < -limit) t.x = limit;
      } else if (t.dir === 2) {
        t.z += t.speed * dt;
        t.rig.group.rotation.y = Math.PI;
        if (t.z > limit) t.z = -limit;
      } else {
        t.z -= t.speed * dt;
        t.rig.group.rotation.y = 0;
        if (t.z < -limit) t.z = limit;
      }

      t.rig.group.position.set(t.x, 0, t.z);
      t.rig.wheels.forEach((w) => {
        w.children[0].rotation.x += t.speed * dt * 2.0;
      });

      // Gentle bump against player cruiser
      if (this.phase === 'playing' && this.inVehicle) {
        const d = Math.hypot(t.x - px, t.z - pz);
        if (d < 3.4) {
          const nx = (px - t.x) / (d || 1);
          const nz = (pz - t.z) / (d || 1);
          this.carX += nx * 0.45;
          this.carZ += nz * 0.45;
          if (Math.abs(this.carSpeed) > 8) {
            this.carSpeed *= 0.6;
            this.audio.playImpact(0.5);
            this.screenShake = Math.max(this.screenShake, 0.2);
          }
        }
      }
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 18 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.2, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 7;
      p.mesh.rotation.y += dt * 5;
      const scale = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(scale);
    }
  }

  private updateLightsAndGuide(dt: number): void {
    this.sirenClock += dt;
    const flash = Math.sin(this.sirenClock * 15) > 0;
    const active = this.sirenOn && (this.phase === 'playing' || this.phase === 'menu');

    this.policeCar.redBeaconMat.emissiveIntensity = active && flash ? 4.2 : 0.4;
    this.policeCar.blueBeaconMat.emissiveIntensity = active && !flash ? 4.2 : 0.4;
    this.policeCar.redLight.intensity = active && flash ? 18 : 0;
    this.policeCar.blueLight.intensity = active && !flash ? 18 : 0;

    // Move shadow-casting sun frustum with player
    const px = this.inVehicle ? this.carX : this.officerX;
    const pz = this.inVehicle ? this.carZ : this.officerZ;
    this.sunLight.position.set(px + 65, 105, pz + 52);
    this.sunLight.target.position.set(px, 0, pz);

    // Orient ground arrow to nearest fleeing bandit
    let nearest: BanditEntity | null = null;
    let nearestDist = Infinity;
    for (const b of this.bandits) {
      const d = Math.hypot(b.x - px, b.z - pz);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = b;
      }
    }

    if (nearest && this.phase === 'playing') {
      this.guideArrow.visible = true;
      this.guideArrow.position.set(px, 0.08, pz);
      this.guideArrow.rotation.y = Math.atan2(-(nearest.x - px), -(nearest.z - pz));
    } else {
      this.guideArrow.visible = false;
    }
  }

  private updateCamera(dt: number): void {
    if (this.phase === 'menu') {
      this.menuOrbitAngle += dt * 0.22;
      const dist = 26;
      _camPos.set(
        this.carX + Math.sin(this.menuOrbitAngle) * dist,
        13.5 + Math.sin(this.menuOrbitAngle * 0.7) * 2.5,
        this.carZ + Math.cos(this.menuOrbitAngle) * dist,
      );
      _camLook.set(this.carX, 2.2, this.carZ);
    } else {
      const px = this.inVehicle ? this.carX : this.officerX;
      const pz = this.inVehicle ? this.carZ : this.officerZ;
      const yaw = this.inVehicle ? this.carYaw : this.officerYaw;

      if (this.cameraMode === 'hood' && this.inVehicle) {
        _camPos.set(px - Math.sin(yaw) * 0.55, 1.85, pz - Math.cos(yaw) * 0.55);
        _camLook.set(px - Math.sin(yaw) * 26, 1.45, pz - Math.cos(yaw) * 26);
      } else if (this.cameraMode === 'tactical') {
        _camPos.set(px + Math.sin(yaw) * 18, 36, pz + Math.cos(yaw) * 18);
        _camLook.set(px - Math.sin(yaw) * 6, 0, pz - Math.cos(yaw) * 6);
      } else {
        const dist = this.inVehicle ? 11.8 : 7.6;
        const height = this.inVehicle ? 5.1 : 3.6;
        _camPos.set(px + Math.sin(yaw) * dist, height, pz + Math.cos(yaw) * dist);
        _camLook.set(px - Math.sin(yaw) * 7.5, 1.5, pz - Math.cos(yaw) * 7.5);
      }
    }

    const damping = this.isSoftwareGl ? 10 : this.cameraMode === 'hood' ? 24 : 7.5;
    this.camCurrentPos.x = THREE.MathUtils.damp(this.camCurrentPos.x, _camPos.x, damping, dt);
    this.camCurrentPos.y = THREE.MathUtils.damp(this.camCurrentPos.y, _camPos.y, damping, dt);
    this.camCurrentPos.z = THREE.MathUtils.damp(this.camCurrentPos.z, _camPos.z, damping, dt);

    this.camCurrentLook.x = THREE.MathUtils.damp(this.camCurrentLook.x, _camLook.x, damping + 2, dt);
    this.camCurrentLook.y = THREE.MathUtils.damp(this.camCurrentLook.y, _camLook.y, damping + 2, dt);
    this.camCurrentLook.z = THREE.MathUtils.damp(this.camCurrentLook.z, _camLook.z, damping + 2, dt);

    // Subtle speed FOV surge & collision shake
    const targetFov = this.inVehicle && this.phase === 'playing' ? 62 + Math.min(12, Math.abs(this.carSpeed) * 0.3) : 60;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    }

    if (this.screenShake > 0) {
      this.screenShake = Math.max(0, this.screenShake - dt * 1.4);
      _vecA.set(
        (Math.random() - 0.5) * this.screenShake,
        (Math.random() - 0.5) * this.screenShake * 0.6,
        (Math.random() - 0.5) * this.screenShake,
      );
      _vecB.copy(this.camCurrentPos).add(_vecA);
      this.camera.position.copy(_vecB);
    } else {
      this.camera.position.copy(this.camCurrentPos);
    }
    this.camera.lookAt(this.camCurrentLook);
  }

  private emitHud(): void {
    const px = this.inVehicle ? this.carX : this.officerX;
    const pz = this.inVehicle ? this.carZ : this.officerZ;
    const yaw = this.inVehicle ? this.carYaw : this.officerYaw;

    let nearestDist: number | null = null;
    let nearestKind: BanditKind | null = null;
    let nearestAngleDeg: number | null = null;

    const blips: RadarBlip[] = [];
    for (const b of this.bandits) {
      const d = Math.hypot(b.x - px, b.z - pz);
      if (nearestDist === null || d < nearestDist) {
        nearestDist = d;
        nearestKind = b.kind;
        const worldAngle = Math.atan2(-(b.x - px), -(b.z - pz));
        nearestAngleDeg = (normalizeAngle(yaw - worldAngle) * 180) / Math.PI;
      }
      blips.push({
        x: b.x,
        z: b.z,
        kind: b.kind,
        hpRatio: Math.max(0, b.hp / b.maxHp),
      });
    }
    for (const t of this.traffic) {
      blips.push({ x: t.x, z: t.z, kind: 'traffic', hpRatio: 1 });
    }

    const carDistance = Math.hypot(this.officerX - this.carX, this.officerZ - this.carZ);

    this.onHudUpdate({
      phase: this.phase,
      score: this.score,
      highScore: this.highScore,
      arrests: this.arrests,
      shift: this.shift,
      shiftArrests: this.shiftArrests,
      shiftTarget: this.shiftTarget,
      timeLeft: Math.max(0, this.timeLeft),
      speedKmh: Math.round(Math.abs(this.inVehicle ? this.carSpeed * 4.4 : 0)),
      turbo: Math.round(this.turbo),
      sirenOn: this.sirenOn,
      inVehicle: this.inVehicle,
      muted: this.audio.isMuted(),
      cameraMode: this.cameraMode,
      nearestDistance: nearestDist !== null ? Math.round(nearestDist) : null,
      nearestKind,
      nearestAngleDeg,
      captureProgress: this.captureProgress,
      captureTargetKind: this.captureTargetKind,
      playerX: px,
      playerZ: pz,
      playerYaw: yaw,
      blips,
      toastText: this.toastTimer > 0 ? this.toastText : null,
      toastTone: this.toastTone,
      toastKey: this.toastKey,
      combo: this.combo,
      canToggleVehicle: this.inVehicle || carDistance <= 6.2,
      carDistance: Math.round(carDistance),
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.toastTimer > 0) this.toastTimer -= dt;
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    if (this.phase === 'playing') {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.phase = 'gameover';
        this.audio.setSiren(false);
        this.audio.update(dt, false, 0, this.inVehicle, false);
        this.emitHud();
      } else {
        this.updatePlayer(dt);
        this.updateBanditsAndCapture(dt);
        this.updateTraffic(dt);
      }
    } else if (this.phase === 'shift_clear') {
      this.shiftClearTimer -= dt;
      this.updateTraffic(dt);
      this.carSpeed *= Math.exp(-3 * dt);
      this.audio.update(dt, false, 0, this.inVehicle, false);
      if (this.shiftClearTimer <= 0) {
        this.startShift(this.shift + 1);
        this.phase = 'playing';
        this.showToast(`Turno ${this.shift}: prenda ${this.shiftTarget} bandidos!`, 'alert');
        this.audio.playRadioChirp();
      }
    } else if (this.phase === 'menu') {
      this.updateTraffic(dt);
      this.updateBanditsAndCapture(dt);
    }

    this.updateParticles(dt);
    this.updateLightsAndGuide(dt);
    this.updateCamera(dt);

    this.renderer.render(this.scene, this.camera);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.065) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);

    this.audio.dispose();
    this.textures.dispose();
    this.particleGeo.dispose();
    this.particleRedMat.dispose();
    this.particleBlueMat.dispose();
    this.particleGoldMat.dispose();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
