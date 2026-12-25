import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphalt: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  facades: THREE.CanvasTexture[];
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(42);

  ctx.fillStyle = '#2d333d';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = 34 + Math.floor(rand() * 26);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle tire wear bands
  ctx.fillStyle = 'rgba(15, 20, 28, 0.22)';
  ctx.fillRect(42, 0, 28, size);
  ctx.fillRect(186, 0, 28, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createSidewalkTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(101);

  ctx.fillStyle = '#9aa1a8';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1600; i++) {
    const v = 138 + Math.floor(rand() * 34);
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 4},0.45)`;
    ctx.fillRect(rand() * size, rand() * size, 3, 3);
  }

  ctx.strokeStyle = 'rgba(65, 72, 82, 0.45)';
  ctx.lineWidth = 3;
  const step = 64;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createGrassTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(777);

  ctx.fillStyle = '#477a45';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 3600; i++) {
    const g = 102 + Math.floor(rand() * 48);
    const r = 56 + Math.floor(rand() * 30);
    const b = 46 + Math.floor(rand() * 24);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(rand() * size, rand() * size, 3, 5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

interface FacadePalette {
  wall: string;
  trim: string;
  glassDark: string;
  glassLit: string;
  awning: string;
  seed: number;
  cols: number;
  rows: number;
}

function createFacadeTexture(palette: FacadePalette, maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(palette.seed);

  // Wall base
  ctx.fillStyle = palette.wall;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal concrete bands
  ctx.fillStyle = palette.trim;
  const rowH = (h - 56) / palette.rows;
  const colW = w / palette.cols;

  for (let r = 0; r < palette.rows; r++) {
    const y = Math.floor(r * rowH);
    ctx.fillRect(0, y, w, 4);

    for (let c = 0; c < palette.cols; c++) {
      const x = Math.floor(c * colW + 8);
      const wy = Math.floor(y + 9);
      const ww = Math.floor(colW - 16);
      const wh = Math.floor(rowH - 16);
      const isLit = rand() < 0.38;

      // Window recess
      ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.fillRect(x - 2, wy - 2, ww + 4, wh + 4);

      // Window pane
      ctx.fillStyle = isLit ? palette.glassLit : palette.glassDark;
      ctx.fillRect(x, wy, ww, wh);

      // Subtle sky reflection diagonal
      ctx.fillStyle = isLit ? 'rgba(255, 248, 220, 0.28)' : 'rgba(186, 214, 245, 0.16)';
      ctx.beginPath();
      ctx.moveTo(x, wy);
      ctx.lineTo(x + ww * 0.65, wy);
      ctx.lineTo(x, wy + wh * 0.75);
      ctx.closePath();
      ctx.fill();

      // Mullion divider
      ctx.fillStyle = palette.trim;
      ctx.fillRect(x + ww * 0.5 - 1, wy, 2, wh);
    }
  }

  // Ground storefront awning + darker lobby
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, h - 52, w, 52);
  ctx.fillStyle = palette.awning;
  ctx.fillRect(0, h - 58, w, 12);

  for (let c = 0; c < 3; c++) {
    ctx.fillStyle = rand() < 0.75 ? '#fde68a' : '#334155';
    ctx.fillRect(14 + c * 82, h - 38, 60, 30);
  }

  // Subtle grime gradient at base
  const grad = ctx.createLinearGradient(0, h - 120, 0, h);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(15,23,42,0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, h - 120, w, 120);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const asphalt = createAsphaltTexture(maxAnisotropy);
  const sidewalk = createSidewalkTexture(maxAnisotropy);
  const grass = createGrassTexture(maxAnisotropy);

  const palettes: FacadePalette[] = [
    {
      wall: '#d8cfc2',
      trim: '#b6a997',
      glassDark: '#26384d',
      glassLit: '#f7c97e',
      awning: '#2f5d62',
      seed: 12,
      cols: 4,
      rows: 8,
    },
    {
      wall: '#4d6073',
      trim: '#354555',
      glassDark: '#1c2d42',
      glassLit: '#93c5fd',
      awning: '#1e293b',
      seed: 88,
      cols: 5,
      rows: 10,
    },
    {
      wall: '#c9886b',
      trim: '#9d6247',
      glassDark: '#2b3342',
      glassLit: '#ffd89b',
      awning: '#3b4a5e',
      seed: 204,
      cols: 4,
      rows: 7,
    },
    {
      wall: '#6e7c85',
      trim: '#525f68',
      glassDark: '#1f2937',
      glassLit: '#fcd34d',
      awning: '#7c2d12',
      seed: 333,
      cols: 3,
      rows: 6,
    },
  ];

  const facades = palettes.map((p) => createFacadeTexture(p, maxAnisotropy));

  return {
    asphalt,
    sidewalk,
    grass,
    facades,
    dispose: () => {
      asphalt.dispose();
      sidewalk.dispose();
      grass.dispose();
      facades.forEach((f) => f.dispose());
    },
  };
}
