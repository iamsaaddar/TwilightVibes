import * as THREE from 'three';

function configureTexture(
  tex: THREE.Texture,
  srgb: boolean,
  anisotropy: number,
  repeat = true
): THREE.Texture {
  if (srgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createGrassTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  alpha: THREE.CanvasTexture;
} {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;

  const ac = document.createElement('canvas');
  ac.width = ac.height = 128;
  const actx = ac.getContext('2d')!;

  ctx.clearRect(0, 0, 128, 128);
  actx.fillStyle = '#000';
  actx.fillRect(0, 0, 128, 128);

  for (let i = 0; i < 30; i++) {
    const bx = 10 + Math.random() * 108;
    const bh = 40 + Math.random() * 80;
    const bend = (Math.random() - 0.5) * 60;
    const tx = Math.max(4, Math.min(124, bx + bend));
    const ty = 128 - bh;
    const cx = bx + bend * 0.35;
    const cy = 128 - bh * 0.55;
    const w = 2 + Math.random() * 2.5;
    const g = 40 + Math.floor(Math.random() * 40);

    ctx.fillStyle = `rgb(${18 + Math.floor(Math.random() * 14)}, ${g}, ${
      20 + Math.floor(Math.random() * 12)
    })`;
    ctx.beginPath();
    ctx.moveTo(bx - w, 128);
    ctx.quadraticCurveTo(cx - w * 0.4, cy, tx, ty);
    ctx.quadraticCurveTo(cx + w * 0.4, cy, bx + w, 128);
    ctx.closePath();
    ctx.fill();

    actx.fillStyle = '#fff';
    actx.beginPath();
    actx.moveTo(bx - w, 128);
    actx.quadraticCurveTo(cx - w * 0.4, cy, tx, ty);
    actx.quadraticCurveTo(cx + w * 0.4, cy, bx + w, 128);
    actx.closePath();
    actx.fill();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(4, anisotropy);

  const alpha = new THREE.CanvasTexture(ac);
  alpha.anisotropy = Math.min(4, anisotropy);

  return { map, alpha };
}

export function createMistTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const h = 128;
  const grad = ctx.createRadialGradient(h, h, 10, h, h, h);
  grad.addColorStop(0, 'rgba(190,212,225,0.22)');
  grad.addColorStop(0.45, 'rgba(160,188,205,0.10)');
  grad.addColorStop(1, 'rgba(130,160,180,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

export function createTrailTexture(
  groundMap: THREE.Texture | undefined,
  anisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const img = groundMap?.image as HTMLImageElement | HTMLCanvasElement | undefined;
  if (img && img.width > 0) {
    ctx.drawImage(img, 0, 0, size, size);
  } else {
    ctx.fillStyle = '#3a2e22';
    ctx.fillRect(0, 0, size, size);
  }

  for (let i = 0; i < 90; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 4 + Math.random() * 18;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(20,12,6,${0.12 + Math.random() * 0.2})`);
    g.addColorStop(1, 'rgba(20,12,6,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalCompositeOperation = 'destination-in';
  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0.0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.18, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.42, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.58, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.82, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, anisotropy);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural fallback textures for each Poly Haven asset key in case external
 * CDN access is blocked or slow in sandboxed/offline environments.
 */
export function createFallbackTexture(
  key: string,
  anisotropy: number
): THREE.Texture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;

  if (key === 'bark-map') {
    ctx.fillStyle = '#2d241e';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 420; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const w = 2 + Math.random() * 8;
      const h = 35 + Math.random() * 140;
      const shade = 24 + Math.floor(Math.random() * 38);
      ctx.fillStyle = `rgb(${shade + 8}, ${shade + 2}, ${shade - 4})`;
      ctx.fillRect(x, y, w, h);
    }
    for (let i = 0; i < 65; i++) {
      ctx.fillStyle = `rgba(42, 62, 34, ${0.15 + Math.random() * 0.25})`;
      ctx.beginPath();
      ctx.ellipse(
        Math.random() * size,
        Math.random() * size,
        6 + Math.random() * 18,
        12 + Math.random() * 35,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    return configureTexture(new THREE.CanvasTexture(c), true, anisotropy);
  }

  if (key === 'bark-nor' || key === 'ground-nor') {
    ctx.fillStyle = 'rgb(128,128,255)';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 450; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = key === 'bark-nor' ? 102 : 114;
      const g = key === 'bark-nor' ? 140 : 142;
      ctx.fillStyle = `rgba(${r},${g},245,0.45)`;
      ctx.fillRect(
        x,
        y,
        key === 'bark-nor' ? 3 + Math.random() * 6 : 6 + Math.random() * 18,
        key === 'bark-nor' ? 40 + Math.random() * 90 : 6 + Math.random() * 18
      );
    }
    return configureTexture(new THREE.CanvasTexture(c), false, anisotropy);
  }

  if (key === 'bark-rough' || key === 'ground-rough' || key === 'ground-height') {
    const base = key === 'ground-rough' ? 205 : 220;
    ctx.fillStyle = `rgb(${base},${base},${base})`;
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 500; i++) {
      const v = 130 + Math.floor(Math.random() * 110);
      ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
      ctx.fillRect(
        Math.random() * size,
        Math.random() * size,
        6 + Math.random() * 24,
        6 + Math.random() * 24
      );
    }
    return configureTexture(new THREE.CanvasTexture(c), false, anisotropy);
  }

  if (key === 'ground-map') {
    ctx.fillStyle = '#24291d';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 900; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const isMoss = Math.random() > 0.45;
      ctx.fillStyle = isMoss
        ? `rgba(${32 + Math.floor(Math.random() * 22)}, ${
            48 + Math.floor(Math.random() * 26)
          }, ${26 + Math.floor(Math.random() * 16)}, 0.45)`
        : `rgba(${48 + Math.floor(Math.random() * 24)}, ${
            36 + Math.floor(Math.random() * 18)
          }, ${24 + Math.floor(Math.random() * 12)}, 0.45)`;
      ctx.beginPath();
      ctx.arc(x, y, 3 + Math.random() * 14, 0, Math.PI * 2);
      ctx.fill();
    }
    // Pine needles scatter
    ctx.strokeStyle = 'rgba(66, 50, 32, 0.55)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 650; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const ang = Math.random() * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * 14, y + Math.sin(ang) * 14);
      ctx.stroke();
    }
    return configureTexture(new THREE.CanvasTexture(c), true, anisotropy);
  }

  if (key === 'fir-map' || key === 'fir-alpha') {
    const isAlpha = key === 'fir-alpha';
    ctx.fillStyle = isAlpha ? '#000000' : 'rgba(0,0,0,0)';
    ctx.fillRect(0, 0, size, size);
    // Main branch stem
    ctx.strokeStyle = isAlpha ? '#ffffff' : '#3a2b1f';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size);
    ctx.quadraticCurveTo(size * 0.48, size * 0.5, size * 0.5, 20);
    ctx.stroke();

    // Secondary twigs & dense fir needles
    for (let b = 0; b < 16; b++) {
      const y = size - 30 - b * 29;
      const side = b % 2 === 0 ? 1 : -1;
      const len = 60 + (1 - b / 17) * 165;
      const tipX = size * 0.5 + side * len;
      const tipY = y - 42;
      ctx.strokeStyle = isAlpha ? '#ffffff' : '#2d241b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(size * 0.5, y);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      for (let n = 0; n < 36; n++) {
        const t = n / 36;
        const nx = THREE.MathUtils.lerp(size * 0.5, tipX, t);
        const ny = THREE.MathUtils.lerp(y, tipY, t);
        for (const s of [-1, 1]) {
          const ang = (side > 0 ? -0.5 : Math.PI + 0.5) + s * 0.65;
          const nLen = 14 + Math.random() * 14;
          ctx.strokeStyle = isAlpha
            ? '#ffffff'
            : `rgb(${26 + Math.floor(Math.random() * 18)}, ${
                56 + Math.floor(Math.random() * 32)
              }, ${34 + Math.floor(Math.random() * 18)})`;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(nx, ny);
          ctx.lineTo(nx + Math.cos(ang) * nLen, ny + Math.sin(ang) * nLen);
          ctx.stroke();
        }
      }
    }
    return configureTexture(new THREE.CanvasTexture(c), !isAlpha, anisotropy);
  }

  // fern-map / fern-alpha
  const isAlpha = key === 'fern-alpha';
  ctx.fillStyle = isAlpha ? '#000000' : 'rgba(0,0,0,0)';
  ctx.fillRect(0, 0, size, size);
  for (let f = 0; f < 5; f++) {
    const spread = (f - 2) * 0.42;
    const len = 360 - Math.abs(f - 2) * 40;
    const ex = size * 0.5 + Math.sin(spread) * len * 0.7;
    const ey = size - Math.cos(spread) * len;
    ctx.strokeStyle = isAlpha ? '#ffffff' : '#2f4d28';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size);
    ctx.quadraticCurveTo(size * 0.5 + spread * 40, size - len * 0.55, ex, ey);
    ctx.stroke();

    for (let p = 2; p < 24; p++) {
      const t = p / 24;
      const px = THREE.MathUtils.lerp(size * 0.5, ex, t);
      const py = THREE.MathUtils.lerp(size, ey, t);
      const leafLen = (1 - t * 0.72) * 46;
      for (const s of [-1, 1]) {
        const ang = spread - Math.PI / 2 + s * 1.15;
        ctx.fillStyle = isAlpha
          ? '#ffffff'
          : `rgb(${34 + Math.floor(Math.random() * 20)}, ${
              74 + Math.floor(Math.random() * 34)
            }, ${34 + Math.floor(Math.random() * 18)})`;
        ctx.beginPath();
        ctx.ellipse(
          px + Math.cos(ang) * leafLen * 0.5,
          py + Math.sin(ang) * leafLen * 0.5,
          leafLen * 0.55,
          4.5,
          ang,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }
  }
  return configureTexture(new THREE.CanvasTexture(c), !isAlpha, anisotropy);
}
