import * as THREE from 'three';

function createContactShadow(w: number, d: number, opacity = 0.45): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, d);
  geo.rotateX(-Math.PI / 2);

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0,0,0,0.9)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.45)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.04;
  return mesh;
}

export interface PoliceCarRig {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  redBeaconMat: THREE.MeshStandardMaterial;
  blueBeaconMat: THREE.MeshStandardMaterial;
  redLight: THREE.PointLight;
  blueLight: THREE.PointLight;
  brakeMat: THREE.MeshStandardMaterial;
}

/**
 * Multi-part composite police interceptor cruiser (facing -Z).
 */
export function createPoliceCar(castShadow: boolean): PoliceCarRig {
  const group = new THREE.Group();

  const whitePaint = new THREE.MeshPhysicalMaterial({
    color: 0xf1f5f9,
    roughness: 0.22,
    metalness: 0.15,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1,
  });

  const navyPaint = new THREE.MeshPhysicalMaterial({
    color: 0x0f1c30,
    roughness: 0.2,
    metalness: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const darkTrim = new THREE.MeshStandardMaterial({
    color: 0x161c24,
    roughness: 0.72,
    metalness: 0.25,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    roughness: 0.18,
    metalness: 0.92,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x102033,
    roughness: 0.08,
    metalness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x171717,
    roughness: 0.9,
    metalness: 0.05,
  });

  // Lower navy chassis skirt
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.56, 4.55), navyPaint);
  lowerBody.position.set(0, 0.62, 0);
  lowerBody.castShadow = castShadow;
  lowerBody.receiveShadow = true;
  group.add(lowerBody);

  // Hood and trunk navy caps
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.14, 1.38), navyPaint);
  hood.position.set(0, 0.92, -1.42);
  hood.castShadow = castShadow;
  group.add(hood);

  // White side doors & roof band (iconic police livery)
  const midDoor = new THREE.Mesh(new THREE.BoxGeometry(2.09, 0.42, 1.88), whitePaint);
  midDoor.position.set(0, 0.68, -0.05);
  midDoor.castShadow = castShadow;
  group.add(midDoor);

  // Gold side stripe accent
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.35,
    metalness: 0.55,
  });
  const stripeL = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 3.8), stripeMat);
  stripeL.position.set(-1.055, 0.68, 0);
  const stripeR = stripeL.clone();
  stripeR.position.x = 1.055;
  group.add(stripeL, stripeR);

  // Upper cabin greenhouse
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.62, 2.08), whitePaint);
  cabin.position.set(0, 1.21, 0.12);
  cabin.castShadow = castShadow;
  group.add(cabin);

  // Windshield & rear glass wraps
  const glassBand = new THREE.Mesh(new THREE.BoxGeometry(1.81, 0.46, 1.86), glassMat);
  glassBand.position.set(0, 1.22, 0.12);
  group.add(glassBand);

  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.48, 0.12), glassMat);
  frontGlass.position.set(0, 1.18, -0.9);
  frontGlass.rotation.x = 0.28;
  group.add(frontGlass);

  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.46, 0.12), glassMat);
  rearGlass.position.set(0, 1.18, 1.14);
  rearGlass.rotation.x = -0.25;
  group.add(rearGlass);

  // Front push bumper / bullbar
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.24, 0.36), darkTrim);
  bumper.position.set(0, 0.42, -2.35);
  group.add(bumper);

  const bullbarBase = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.44, 0.14), chromeMat);
  bullbarBase.position.set(0, 0.68, -2.44);
  group.add(bullbarBase);

  // Rear spoiler & dual exhausts
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.3), darkTrim);
  spoiler.position.set(0, 1.08, 2.06);
  group.add(spoiler);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.24, 0.25), darkTrim);
  rearBumper.position.set(0, 0.4, 2.3);
  group.add(rearBumper);

  // Headlights (warm white emissive)
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff3c4,
    emissiveIntensity: 2.2,
    roughness: 0.1,
  });
  const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.08), headMat);
  hl.position.set(-0.68, 0.7, -2.28);
  const hr = hl.clone();
  hr.position.x = 0.68;
  group.add(hl, hr);

  // Brake lights (crimson emissive)
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 0.9,
    roughness: 0.15,
  });
  const bl = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.15, 0.08), brakeMat);
  bl.position.set(-0.66, 0.72, 2.28);
  const br = bl.clone();
  br.position.x = 0.66;
  group.add(bl, br);

  // Roof lightbar (base + red & blue beacons)
  const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.08, 0.32), darkTrim);
  barBase.position.set(0, 1.56, -0.02);
  group.add(barBase);

  const redBeaconMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 2.4,
    roughness: 0.12,
    metalness: 0.1,
  });
  const blueBeaconMat = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    emissive: 0x2563eb,
    emissiveIntensity: 2.4,
    roughness: 0.12,
    metalness: 0.1,
  });

  const redBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.24), redBeaconMat);
  redBeacon.position.set(-0.36, 1.66, -0.02);
  const blueBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.24), blueBeaconMat);
  blueBeacon.position.set(0.36, 1.66, -0.02);
  group.add(redBeacon, blueBeacon);

  // Flashing siren glow lights (subtle range for performance)
  const redLight = new THREE.PointLight(0xff2d2d, 0, 14, 2);
  redLight.position.set(-0.5, 2.0, -0.02);
  const blueLight = new THREE.PointLight(0x2563eb, 0, 14, 2);
  blueLight.position.set(0.5, 2.0, -0.02);
  group.add(redLight, blueLight);

  // Wheels (4 articulated cylinders with metallic hubs)
  const wheels: THREE.Object3D[] = [];
  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.3, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.32, 10);
  rimGeo.rotateZ(Math.PI / 2);

  const wheelPositions: Array<[number, number, number]> = [
    [-1.02, 0.38, -1.42],
    [1.02, 0.38, -1.42],
    [-1.02, 0.38, 1.38],
    [1.02, 0.38, 1.38],
  ];

  for (const [wx, wy, wz] of wheelPositions) {
    const wGroup = new THREE.Group();
    wGroup.position.set(wx, wy, wz);
    const tire = new THREE.Mesh(wheelGeo, tireMat);
    const rim = new THREE.Mesh(rimGeo, chromeMat);
    tire.castShadow = castShadow;
    wGroup.add(tire, rim);
    group.add(wGroup);
    wheels.push(wGroup);
  }

  // Ground contact shadow
  group.add(createContactShadow(3.2, 5.8, 0.52));

  return { group, wheels, redBeaconMat, blueBeaconMat, redLight, blueLight, brakeMat };
}

export interface CharacterRig {
  group: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  beaconRing?: THREE.Mesh;
}

/**
 * Articulated police officer on foot.
 */
export function createOfficer(castShadow: boolean): CharacterRig {
  const group = new THREE.Group();

  const navyUniform = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.7, metalness: 0.08 });
  const vestMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8, metalness: 0.15 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a077, roughness: 0.65, metalness: 0.0 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45, metalness: 0.2 });
  const badgeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25, metalness: 0.9 });

  const makeLimb = (w: number, h: number, d: number, mat: THREE.Material, py: number) => {
    const pivot = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.y = py;
    mesh.castShadow = castShadow;
    pivot.add(mesh);
    return pivot;
  };

  const leftLeg = makeLimb(0.22, 0.72, 0.22, navyUniform, -0.36);
  leftLeg.position.set(-0.15, 0.82, 0);
  const leftBoot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.3), bootMat);
  leftBoot.position.set(0, -0.74, -0.04);
  leftLeg.add(leftBoot);

  const rightLeg = makeLimb(0.22, 0.72, 0.22, navyUniform, -0.36);
  rightLeg.position.set(0.15, 0.82, 0);
  const rightBoot = leftBoot.clone();
  rightLeg.add(rightBoot);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.68, 0.34), navyUniform);
  torso.position.set(0, 1.18, 0);
  torso.castShadow = castShadow;

  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.46, 0.38), vestMat);
  vest.position.set(0, 1.2, 0);
  vest.castShadow = castShadow;

  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.04), badgeMat);
  badge.position.set(0.16, 1.32, -0.2);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), skinMat);
  head.position.set(0, 1.72, 0);
  head.castShadow = castShadow;

  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.42), vestMat);
  cap.position.set(0, 1.94, 0);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.2), vestMat);
  visor.position.set(0, 1.88, -0.25);

  const leftArm = makeLimb(0.18, 0.58, 0.18, navyUniform, -0.26);
  leftArm.position.set(-0.4, 1.46, 0);
  const rightArm = makeLimb(0.18, 0.58, 0.18, navyUniform, -0.26);
  rightArm.position.set(0.4, 1.46, 0);

  group.add(leftLeg, rightLeg, torso, vest, badge, head, cap, visor, leftArm, rightArm);
  group.add(createContactShadow(1.1, 1.1, 0.45));

  return { group, leftLeg, rightLeg, leftArm, rightArm };
}

/**
 * High-contrast fleeing bandit on foot with duffel bag and ground marker ring.
 */
export function createBandit(castShadow: boolean, jacketColor: number): CharacterRig {
  const group = new THREE.Group();

  const hoodieMat = new THREE.MeshStandardMaterial({ color: jacketColor, roughness: 0.72, metalness: 0.05 });
  const jeansMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.88, metalness: 0.02 });
  const bagMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.78, metalness: 0.18 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc68b60, roughness: 0.65, metalness: 0 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55, metalness: 0.05 });

  const makeLimb = (w: number, h: number, d: number, mat: THREE.Material, py: number) => {
    const pivot = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.y = py;
    mesh.castShadow = castShadow;
    pivot.add(mesh);
    return pivot;
  };

  const leftLeg = makeLimb(0.21, 0.7, 0.21, jeansMat, -0.35);
  leftLeg.position.set(-0.14, 0.8, 0);
  const shoeL = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.13, 0.3), shoeMat);
  shoeL.position.set(0, -0.72, -0.04);
  leftLeg.add(shoeL);

  const rightLeg = makeLimb(0.21, 0.7, 0.21, jeansMat, -0.35);
  rightLeg.position.set(0.14, 0.8, 0);
  rightLeg.add(shoeL.clone());

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.66, 0.36), hoodieMat);
  torso.position.set(0, 1.16, 0);
  torso.castShadow = castShadow;

  const duffel = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.32, 0.28), bagMat);
  duffel.position.set(0, 1.18, 0.28);
  duffel.castShadow = castShadow;

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 0.35), skinMat);
  head.position.set(0, 1.7, 0);
  head.castShadow = castShadow;

  const beanie = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.38), bagMat);
  beanie.position.set(0, 1.88, 0);

  const leftArm = makeLimb(0.17, 0.56, 0.17, hoodieMat, -0.25);
  leftArm.position.set(-0.39, 1.44, 0);
  const rightArm = makeLimb(0.17, 0.56, 0.17, hoodieMat, -0.25);
  rightArm.position.set(0.39, 1.44, 0);

  // Subtle ground pursuit ring for readability across busy city blocks
  const ringGeo = new THREE.RingGeometry(0.9, 1.15, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beaconRing = new THREE.Mesh(ringGeo, ringMat);
  beaconRing.position.y = 0.08;

  group.add(leftLeg, rightLeg, torso, duffel, head, beanie, leftArm, rightArm, beaconRing);
  group.add(createContactShadow(1.1, 1.1, 0.42));

  return { group, leftLeg, rightLeg, leftArm, rightArm, beaconRing };
}

export interface VehicleRig {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  beaconRing?: THREE.Mesh;
}

/**
 * Sporty getaway vehicle driven by fleeing bandits (facing -Z).
 */
export function createGetawayCar(castShadow: boolean, bodyColor: number): VehicleRig {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: bodyColor,
    roughness: 0.28,
    metalness: 0.45,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.75, metalness: 0.2 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0b1523, roughness: 0.1, metalness: 0.3, clearcoat: 1 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.2, metalness: 0.88 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.5, 4.35), bodyMat);
  chassis.position.set(0, 0.56, 0);
  chassis.castShadow = castShadow;
  chassis.receiveShadow = true;
  group.add(chassis);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.52, 1.95), bodyMat);
  cabin.position.set(0, 1.05, 0.22);
  cabin.castShadow = castShadow;
  group.add(cabin);

  const glass = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.38, 1.72), glassMat);
  glass.position.set(0, 1.06, 0.22);
  group.add(glass);

  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.36), trimMat);
  wing.position.set(0, 1.05, 2.02);
  const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.26, 0.2), trimMat);
  strutL.position.set(-0.68, 0.92, 2.0);
  const strutR = strutL.clone();
  strutR.position.x = 0.68;
  group.add(wing, strutL, strutR);

  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xff2a2a,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const tl = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.08), tailMat);
  tl.position.set(-0.62, 0.62, 2.18);
  const tr = tl.clone();
  tr.position.x = 0.62;
  group.add(tl, tr);

  const headMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfef08a,
    emissiveIntensity: 1.6,
  });
  const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.08), headMat);
  hl.position.set(-0.64, 0.6, -2.18);
  const hr = hl.clone();
  hr.position.x = 0.64;
  group.add(hl, hr);

  const wheels: THREE.Object3D[] = [];
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 8);
  rimGeo.rotateZ(Math.PI / 2);

  const positions: Array<[number, number, number]> = [
    [-0.98, 0.36, -1.3],
    [0.98, 0.36, -1.3],
    [-0.98, 0.36, 1.3],
    [0.98, 0.36, 1.3],
  ];
  for (const [wx, wy, wz] of positions) {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, wz);
    wg.add(new THREE.Mesh(wheelGeo, tireMat), new THREE.Mesh(rimGeo, rimMat));
    group.add(wg);
    wheels.push(wg);
  }

  // Ground target ring so fleeing cars stand out from civilian traffic
  const ringGeo = new THREE.RingGeometry(2.85, 3.2, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beaconRing = new THREE.Mesh(ringGeo, ringMat);
  beaconRing.position.y = 0.09;
  group.add(beaconRing);
  group.add(createContactShadow(3.1, 5.4, 0.48));

  return { group, wheels, beaconRing };
}

/**
 * Civilian traffic sedan cruising city lanes.
 */
export function createTrafficCar(bodyColor: number): VehicleRig {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.42, metalness: 0.2 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.15, metalness: 0.35 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9, metalness: 0.05 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.54, 4.15), bodyMat);
  base.position.set(0, 0.56, 0);
  base.receiveShadow = true;
  group.add(base);

  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.54, 1.98), bodyMat);
  cab.position.set(0, 1.08, 0.1);
  group.add(cab);

  const win = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.38, 1.78), glassMat);
  win.position.set(0, 1.09, 0.1);
  group.add(win);

  const wheels: THREE.Object3D[] = [];
  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wy, wz] of [
    [-0.95, 0.34, -1.25],
    [0.95, 0.34, -1.25],
    [-0.95, 0.34, 1.25],
    [0.95, 0.34, 1.25],
  ] as Array<[number, number, number]>) {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, wz);
    wg.add(new THREE.Mesh(wheelGeo, tireMat));
    group.add(wg);
    wheels.push(wg);
  }

  group.add(createContactShadow(2.8, 5.0, 0.38));
  return { group, wheels };
}

/**
 * Multi-part urban tree grounded at bottom-center.
 */
export function createTreeGroup(scale = 1, tint = 0x3b7a40): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.92, metalness: 0.02 });
  const leafMat = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.85, metalness: 0.02 });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 2.8, 7), trunkMat);
  trunk.position.y = 1.4;
  g.add(trunk);

  const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.75, 0), leafMat);
  crown1.position.set(0, 3.6, 0);
  const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.25, 0), leafMat);
  crown2.position.set(0.85, 3.2, 0.6);
  const crown3 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), leafMat);
  crown3.position.set(-0.75, 3.3, -0.55);

  g.add(crown1, crown2, crown3);
  g.scale.setScalar(scale);
  return g;
}

/**
 * Tall streetlamp with warm glowing globe.
 */
export function createStreetLamp(): THREE.Group {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.75 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xffd166,
    emissiveIntensity: 1.8,
    roughness: 0.15,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.55, 8), poleMat);
  base.position.y = 0.275;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 6.2, 7), poleMat);
  pole.position.y = 3.4;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.1), poleMat);
  arm.position.set(0.65, 6.45, 0);
  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.28), bulbMat);
  bulb.position.set(1.25, 6.32, 0);

  g.add(base, pole, arm, bulb);
  return g;
}
