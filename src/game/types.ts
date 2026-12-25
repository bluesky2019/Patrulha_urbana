export type GamePhase = 'menu' | 'playing' | 'paused' | 'gameover' | 'shift_clear';

export type CameraMode = 'chase' | 'hood' | 'tactical';

export type BanditKind = 'foot' | 'car';

export interface RadarBlip {
  x: number;
  z: number;
  kind: 'foot' | 'car' | 'traffic';
  hpRatio: number;
}

export interface RadarCityBlock {
  x: number;
  z: number;
  w: number;
  d: number;
  isPark: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  highScore: number;
  arrests: number;
  shift: number;
  shiftArrests: number;
  shiftTarget: number;
  timeLeft: number;
  speedKmh: number;
  turbo: number;
  sirenOn: boolean;
  inVehicle: boolean;
  muted: boolean;
  cameraMode: CameraMode;
  nearestDistance: number | null;
  nearestKind: BanditKind | null;
  nearestAngleDeg: number | null;
  captureProgress: number;
  captureTargetKind: BanditKind | null;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  blips: RadarBlip[];
  toastText: string | null;
  toastTone: 'arrest' | 'alert' | 'info';
  toastKey: number;
  combo: number;
  canToggleVehicle: boolean;
  carDistance: number;
}

export interface VirtualInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  turbo: boolean;
  action: boolean;
}

export interface BuildingCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CityLayout {
  halfSize: number;
  roadCenters: number[];
  roadWidth: number;
  sidewalkWidth: number;
  blockSize: number;
  blocks: RadarCityBlock[];
  colliders: BuildingCollider[];
  parks: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; cx: number; cz: number }>;
  sidewalkSpots: Array<{ x: number; z: number }>;
}
