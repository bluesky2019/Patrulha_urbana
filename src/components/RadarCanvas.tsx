import React, { useEffect, useRef } from 'react';
import { CityLayout, RadarBlip } from '../game/types';

interface RadarCanvasProps {
  layout: CityLayout | null;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  blips: RadarBlip[];
  sirenOn: boolean;
}

export const RadarCanvas: React.FC<RadarCanvasProps> = ({
  layout,
  playerX,
  playerZ,
  playerYaw,
  blips,
  sirenOn,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !layout) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 148;
    const half = size / 2;
    const scale = 0.62; // px per meter

    ctx.clearRect(0, 0, size, size);

    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    // Base road tone
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, size, size);

    // Rotate map relative to player heading so "up" is forward
    ctx.translate(half, half);
    ctx.rotate(playerYaw);

    // Draw blocks (buildings dark slate, parks green)
    for (const block of layout.blocks) {
      const bx = (block.x - playerX) * scale;
      const bz = (block.z - playerZ) * scale;
      const bw = block.w * scale;
      const bd = block.d * scale;
      ctx.fillStyle = block.isPark ? '#1f4d36' : '#263244';
      ctx.fillRect(bx - bw / 2, bz - bd / 2, bw, bd);
    }

    // Draw blips (traffic, fleeing foot bandits, getaway cars)
    for (const blip of blips) {
      let rx = (blip.x - playerX) * scale;
      let rz = (blip.z - playerZ) * scale;
      const dist = Math.hypot(rx, rz);
      const maxR = half - 10;

      if (blip.kind === 'traffic') {
        if (dist > maxR) continue;
        ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
        ctx.beginPath();
        ctx.arc(rx, rz, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Clamp outlaw blips to rim so officer always has bearing
        if (dist > maxR) {
          rx = (rx / dist) * maxR;
          rz = (rz / dist) * maxR;
        }
        ctx.fillStyle = blip.kind === 'car' ? '#f97316' : '#ef4444';
        ctx.beginPath();
        ctx.moveTo(rx, rz - 5);
        ctx.lineTo(rx + 4.5, rz);
        ctx.lineTo(rx, rz + 5);
        ctx.lineTo(rx - 4.5, rz);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }

    ctx.restore();

    // Subtle siren ring rim
    ctx.strokeStyle = sirenOn ? '#38bdf8' : 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.stroke();

    // Player chevron centered pointing UP
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(half, half - 7);
    ctx.lineTo(half + 5.5, half + 5);
    ctx.lineTo(half, half + 2);
    ctx.lineTo(half - 5.5, half + 5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }, [layout, playerX, playerZ, playerYaw, blips, sirenOn]);

  return (
    <canvas
      ref={canvasRef}
      width={148}
      height={148}
      className="rounded-full shadow-lg border border-slate-700/80"
      aria-label="Radar da cidade mostrando a posição dos bandidos"
    />
  );
};
