import * as THREE from 'three';
import { CityLayout, BuildingCollider, RadarCityBlock } from './types';
import { ProceduralTextureSet } from './textures';
import { createTreeGroup, createStreetLamp } from './models';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface BuiltCity {
  group: THREE.Group;
  layout: CityLayout;
}

/**
 * Generates a vibrant, continuous 5x5 city grid surrounded by rolling perimeter
 * hills, coastal horizon, and distant skyline silhouettes (no floating box wall).
 */
export function buildCity(textures: ProceduralTextureSet, castShadow: boolean): BuiltCity {
  const group = new THREE.Group();
  const rand = seededRand(2026);

  const gridCount = 5; // 5x5 city blocks
  const blockSize = 44; // inner sidewalk + building footprint
  const roadWidth = 18;
  const step = blockSize + roadWidth; // 62m pitch
  const sidewalkWidth = 3.8;
  const halfSize = (gridCount * step) / 2; // 155m

  // Road centers between blocks and around perimeter
  const roadCenters: number[] = [];
  for (let i = 0; i <= gridCount; i++) {
    roadCenters.push(-halfSize + i * step);
  }

  // Extended terrain base (goes far into fog so city feels vast)
  const worldGroundGeo = new THREE.PlaneGeometry(1400, 1400);
  worldGroundGeo.rotateX(-Math.PI / 2);
  const worldGroundMat = new THREE.MeshStandardMaterial({
    color: 0x3b4d3f,
    roughness: 0.96,
    metalness: 0.0,
  });
  const worldGround = new THREE.Mesh(worldGroundGeo, worldGroundMat);
  worldGround.position.y = -0.18;
  worldGround.receiveShadow = true;
  group.add(worldGround);

  // Asphalt city road bed
  const cityPadSize = halfSize * 2 + roadWidth;
  const roadBedGeo = new THREE.PlaneGeometry(cityPadSize, cityPadSize);
  roadBedGeo.rotateX(-Math.PI / 2);
  const roadBedMat = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    roughness: 0.88,
    metalness: 0.05,
  });
  const roadBed = new THREE.Mesh(roadBedGeo, roadBedMat);
  roadBed.position.y = 0;
  roadBed.receiveShadow = true;
  group.add(roadBed);

  // Lane markings using InstancedMesh for crisp low-draw-call roads
  const dashGeo = new THREE.PlaneGeometry(0.28, 3.6);
  dashGeo.rotateX(-Math.PI / 2);
  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xf4c430,
    roughness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const dummy = new THREE.Object3D();
  const yellowPositions: Array<{ x: number; z: number; rotY: number }> = [];
  const crosswalkPositions: Array<{ x: number; z: number; rotY: number }> = [];

  for (const rc of roadCenters) {
    for (let s = -halfSize + 10; s <= halfSize - 10; s += 8) {
      // Skip intersections
      const nearIntersection = roadCenters.some((r) => Math.abs(s - r) < roadWidth * 0.62);
      if (nearIntersection) continue;
      // N-S dashes
      yellowPositions.push({ x: rc, z: s, rotY: 0 });
      // E-W dashes
      yellowPositions.push({ x: s, z: rc, rotY: Math.PI / 2 });
    }
  }

  for (const rx of roadCenters) {
    for (const rz of roadCenters) {
      for (const offset of [-5.2, -3.5, -1.8, 0, 1.8, 3.5, 5.2]) {
        if (Math.abs(rz - roadWidth / 2 - 1.8) < halfSize + 4) {
          crosswalkPositions.push({ x: rx + offset, z: rz - roadWidth * 0.54, rotY: 0 });
          crosswalkPositions.push({ x: rx + offset, z: rz + roadWidth * 0.54, rotY: 0 });
        }
        if (Math.abs(rx - roadWidth / 2 - 1.8) < halfSize + 4) {
          crosswalkPositions.push({ x: rx - roadWidth * 0.54, z: rz + offset, rotY: Math.PI / 2 });
          crosswalkPositions.push({ x: rx + roadWidth * 0.54, z: rz + offset, rotY: Math.PI / 2 });
        }
      }
    }
  }

  const yellowInst = new THREE.InstancedMesh(dashGeo, yellowMat, yellowPositions.length);
  yellowPositions.forEach((p, idx) => {
    dummy.position.set(p.x, 0.025, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    yellowInst.setMatrixAt(idx, dummy.matrix);
  });
  yellowInst.computeBoundingSphere();
  group.add(yellowInst);

  const cwGeo = new THREE.PlaneGeometry(0.65, 2.8);
  cwGeo.rotateX(-Math.PI / 2);
  const cwInst = new THREE.InstancedMesh(cwGeo, whiteMat, crosswalkPositions.length);
  crosswalkPositions.forEach((p, idx) => {
    dummy.position.set(p.x, 0.03, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cwInst.setMatrixAt(idx, dummy.matrix);
  });
  cwInst.computeBoundingSphere();
  group.add(cwInst);

  // Materials shared across buildings
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalk,
    roughness: 0.85,
    metalness: 0.02,
  });
  const grassMat = new THREE.MeshStandardMaterial({
    map: textures.grass,
    roughness: 0.94,
    metalness: 0.0,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.88,
    metalness: 0.1,
  });
  const roofUnitMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.55,
    metalness: 0.4,
  });
  const facadeMats = textures.facades.map(
    (tex) =>
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.58,
        metalness: 0.16,
      }),
  );

  const colliders: BuildingCollider[] = [];
  const blocks: RadarCityBlock[] = [];
  const parks: CityLayout['parks'] = [];
  const sidewalkSpots: Array<{ x: number; z: number }> = [];

  for (let gx = 0; gx < gridCount; gx++) {
    for (let gz = 0; gz < gridCount; gz++) {
      const cx = -halfSize + step * (gx + 0.5);
      const cz = -halfSize + step * (gz + 0.5);

      const isCentralPark = gx === 2 && gz === 2;
      const isCornerPlaza = (gx === 1 && gz === 3) || (gx === 3 && gz === 1);
      const isPark = isCentralPark || isCornerPlaza;

      blocks.push({ x: cx, z: cz, w: blockSize, d: blockSize, isPark });

      // Sidewalk raised curb slab
      const swMesh = new THREE.Mesh(new THREE.BoxGeometry(blockSize, 0.24, blockSize), sidewalkMat);
      swMesh.position.set(cx, 0.12, cz);
      swMesh.receiveShadow = true;
      group.add(swMesh);

      // Register sidewalk patrol/bandit spawn points along block edges
      const edge = blockSize * 0.5 - 1.8;
      sidewalkSpots.push(
        { x: cx + edge, z: cz },
        { x: cx - edge, z: cz },
        { x: cx, z: cz + edge },
        { x: cx, z: cz - edge },
      );

      if (isPark) {
        const inner = blockSize - 6.5;
        const grassSlab = new THREE.Mesh(new THREE.BoxGeometry(inner, 0.28, inner), grassMat);
        grassSlab.position.set(cx, 0.14, cz);
        grassSlab.receiveShadow = true;
        group.add(grassSlab);

        parks.push({
          minX: cx - inner / 2,
          maxX: cx + inner / 2,
          minZ: cz - inner / 2,
          maxZ: cz + inner / 2,
          cx,
          cz,
        });

        // Central fountain plaza
        const plaza = new THREE.Mesh(
          new THREE.CylinderGeometry(7.2, 7.6, 0.32, 20),
          sidewalkMat,
        );
        plaza.position.set(cx, 0.16, cz);
        group.add(plaza);

        const rim = new THREE.Mesh(
          new THREE.TorusGeometry(4.2, 0.45, 8, 22),
          new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.5 }),
        );
        rim.rotation.x = Math.PI / 2;
        rim.position.set(cx, 0.7, cz);
        group.add(rim);

        const water = new THREE.Mesh(
          new THREE.CylinderGeometry(3.9, 3.9, 0.36, 18),
          new THREE.MeshPhysicalMaterial({
            color: 0x0ea5e9,
            roughness: 0.08,
            metalness: 0.1,
            clearcoat: 1,
          }),
        );
        water.position.set(cx, 0.62, cz);
        group.add(water);

        // Trees around park perimeter
        const treeCoords: Array<[number, number]> = [
          [-13, -13],
          [13, -13],
          [-13, 13],
          [13, 13],
          [0, -14],
          [0, 14],
          [-14, 0],
          [14, 0],
        ];
        for (const [tx, tz] of treeCoords) {
          const tint = rand() < 0.5 ? 0x3b7a40 : 0x4d8b46;
          const tree = createTreeGroup(0.9 + rand() * 0.35, tint);
          tree.position.set(cx + tx, 0.25, cz + tz);
          group.add(tree);
        }
      } else {
        // City block with 2–4 varied architectural buildings
        const inner = blockSize - sidewalkWidth * 2;
        const subDivs = rand() < 0.55 ? 2 : 1;

        if (subDivs === 1) {
          const bw = inner * (0.86 + rand() * 0.12);
          const bd = inner * (0.86 + rand() * 0.12);
          const bh = 18 + rand() * 34;
          const matIdx = Math.floor(rand() * facadeMats.length);

          addBuilding(group, colliders, cx, cz, bw, bh, bd, facadeMats[matIdx], roofMat, roofUnitMat, castShadow, rand);
        } else {
          const gap = 4.5;
          const subW = (inner - gap) / 2;
          const offsets: Array<[number, number]> = [
            [-subW / 2 - gap / 2, -subW / 2 - gap / 2],
            [subW / 2 + gap / 2, -subW / 2 - gap / 2],
            [-subW / 2 - gap / 2, subW / 2 + gap / 2],
            [subW / 2 + gap / 2, subW / 2 + gap / 2],
          ];
          for (const [ox, oz] of offsets) {
            if (rand() < 0.16) continue; // open courtyard alley
            const bw = subW * (0.88 + rand() * 0.1);
            const bd = subW * (0.88 + rand() * 0.1);
            const bh = 10 + rand() * 24;
            const matIdx = Math.floor(rand() * facadeMats.length);
            addBuilding(
              group,
              colliders,
              cx + ox,
              cz + oz,
              bw,
              bh,
              bd,
              facadeMats[matIdx],
              roofMat,
              roofUnitMat,
              castShadow,
              rand,
            );
          }
        }
      }

      // Corner streetlamps for rich urban silhouette & warm dusk pools
      const lampCorners: Array<[number, number, number]> = [
        [-blockSize / 2 + 1.1, -blockSize / 2 + 1.1, Math.PI * 0.75],
        [blockSize / 2 - 1.1, blockSize / 2 - 1.1, -Math.PI * 0.25],
      ];
      for (const [lx, lz, rot] of lampCorners) {
        const lamp = createStreetLamp();
        lamp.position.set(cx + lx, 0.22, cz + lz);
        lamp.rotation.y = rot;
        group.add(lamp);
      }
    }
  }

  // Distant perimeter skyline + rolling hills so horizon feels massive & grounded
  const skylineMat = new THREE.MeshStandardMaterial({
    color: 0x384457,
    roughness: 0.75,
    metalness: 0.25,
  });
  for (let i = 0; i < 48; i++) {
    const angle = (i / 48) * Math.PI * 2;
    const dist = halfSize + 95 + rand() * 140;
    const w = 18 + rand() * 28;
    const d = 18 + rand() * 28;
    const h = 25 + rand() * 68;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), skylineMat);
    tower.position.set(Math.cos(angle) * dist, h / 2 - 0.2, Math.sin(angle) * dist);
    group.add(tower);
  }

  const hillMat = new THREE.MeshStandardMaterial({
    color: 0x2f4338,
    roughness: 0.96,
    metalness: 0.0,
  });
  for (let i = 0; i < 18; i++) {
    const angle = (i / 18) * Math.PI * 2 + 0.1;
    const dist = halfSize + 240 + rand() * 90;
    const r = 65 + rand() * 75;
    const hill = new THREE.Mesh(new THREE.ConeGeometry(r, 42 + rand() * 35, 7), hillMat);
    hill.position.set(Math.cos(angle) * dist, 12, Math.sin(angle) * dist);
    hill.rotation.y = rand() * Math.PI;
    group.add(hill);
  }

  return {
    group,
    layout: {
      halfSize,
      roadCenters,
      roadWidth,
      sidewalkWidth,
      blockSize,
      blocks,
      colliders,
      parks,
      sidewalkSpots,
    },
  };
}

function addBuilding(
  parent: THREE.Group,
  colliders: BuildingCollider[],
  x: number,
  z: number,
  w: number,
  h: number,
  d: number,
  facadeMat: THREE.Material,
  roofMat: THREE.Material,
  roofUnitMat: THREE.Material,
  castShadow: boolean,
  rand: () => number,
): void {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mats = [facadeMat, facadeMat, roofMat, roofMat, facadeMat, facadeMat];
  const mesh = new THREE.Mesh(geo, mats);
  mesh.position.set(x, h / 2 + 0.22, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);

  // Rooftop parapet trim
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.7, d + 0.6), roofMat);
  parapet.position.set(x, h + 0.55, z);
  parent.add(parapet);

  // Secondary rooftop HVAC / water tower detail
  if (rand() < 0.75) {
    const rw = Math.min(w * 0.36, 6);
    const rd = Math.min(d * 0.36, 6);
    const rh = 1.8 + rand() * 2.8;
    const hvac = new THREE.Mesh(new THREE.BoxGeometry(rw, rh, rd), roofUnitMat);
    hvac.position.set(x + (rand() - 0.5) * w * 0.3, h + 0.22 + rh / 2, z + (rand() - 0.5) * d * 0.3);
    parent.add(hvac);
  }

  colliders.push({
    minX: x - w / 2,
    maxX: x + w / 2,
    minZ: z - d / 2,
    maxZ: z + d / 2,
  });
}
