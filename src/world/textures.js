import * as THREE from 'three';
import { createNoise3D } from './noise.js';
import { PLANET_TEXTURE_SIZE } from '../config.js';

/*
 * Procedural texture factory.
 * Every texture is painted once at start-up onto a small canvas (512×256 for planets),
 * so the app needs no image downloads and works offline. To use photographic maps
 * instead, swap the CanvasTexture for a TextureLoader in generateTextures().
 */

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const contrast = (v, k) => clamp01((v - 0.5) * k + 0.5);
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const makePalette = (hexes) => hexes.map(hexToRgb);

function samplePalette(pal, t, out) {
  const x = clamp01(t) * (pal.length - 1);
  const i = Math.min(Math.floor(x), pal.length - 2);
  const f = x - i;
  const a = pal[i];
  const b = pal[i + 1];
  out[0] = a[0] + (b[0] - a[0]) * f;
  out[1] = a[1] + (b[1] - a[1]) * f;
  out[2] = a[2] + (b[2] - a[2]) * f;
  return out;
}

function mixInto(out, rgb, f) {
  out[0] += (rgb[0] - out[0]) * f;
  out[1] += (rgb[1] - out[1]) * f;
  out[2] += (rgb[2] - out[2]) * f;
}

function setRgb(out, rgb) {
  out[0] = rgb[0];
  out[1] = rgb[1];
  out[2] = rgb[2];
}

function createCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function toTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Paints an equirectangular map by evaluating shade() at each pixel's point on the unit sphere. */
function paintSphere(width, height, shade) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(width, height);
  const d = img.data;
  const out = [0, 0, 0];
  for (let j = 0; j < height; j++) {
    const v = (j + 0.5) / height;
    const lat = (0.5 - v) * Math.PI;
    const y = Math.sin(lat);
    const cl = Math.cos(lat);
    for (let i = 0; i < width; i++) {
      const u = (i + 0.5) / width;
      const lon = u * Math.PI * 2;
      shade(cl * Math.cos(lon), y, cl * Math.sin(lon), u, v, out);
      const k = (j * width + i) * 4;
      d[k] = out[0];
      d[k + 1] = out[1];
      d[k + 2] = out[2];
      d[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// ---------------------------------------------------------------- shaders

function rockyShader({ seed, palette, craters = 0.6, polar = 0, scale = 2.4 }) {
  const n1 = createNoise3D(seed);
  const n2 = createNoise3D(seed + 101);
  const pal = makePalette(palette);
  const light = [236, 236, 240];
  const dark = [0, 0, 0];
  return (x, y, z, u, v, out) => {
    const h = contrast(n1.fbm(x * scale, y * scale, z * scale, 5), 2.4);
    samplePalette(pal, h, out);
    if (craters > 0) {
      const c = n2.fbm(x * 7 + 4, y * 7, z * 7, 3);
      const pit = smoothstep(0.58, 0.68, c);
      const rim = smoothstep(0.52, 0.58, c) * (1 - pit);
      mixInto(out, dark, pit * 0.35 * craters);
      mixInto(out, light, rim * 0.12 * craters);
    }
    if (polar > 0) {
      const cap = smoothstep(polar, polar + 0.04, Math.abs(y) + (h - 0.5) * 0.08);
      mixInto(out, light, cap * 0.9);
    }
  };
}

function earthShader({ seed }) {
  const land = createNoise3D(seed);
  const moist = createNoise3D(seed + 7);
  const clouds = createNoise3D(seed + 13);
  const deep = [8, 30, 82];
  const shallow = [30, 104, 172];
  const beach = [194, 178, 128];
  const green = [62, 116, 52];
  const forest = [30, 78, 38];
  const desert = [198, 166, 106];
  const mountain = [116, 102, 88];
  const ice = [238, 244, 250];
  const cloud = [255, 255, 255];
  return (x, y, z, u, v, out) => {
    const h = contrast(land.fbm(x * 1.6 + 3, y * 1.6, z * 1.6, 6), 2.2);
    const lat = Math.abs(y);
    if (h < 0.53) {
      const t = h / 0.53;
      setRgb(out, deep);
      mixInto(out, shallow, t * t * t);
    } else {
      const e = (h - 0.53) / 0.47;
      const m = moist.fbm(x * 4, y * 4, z * 4, 4);
      setRgb(out, green);
      mixInto(out, desert, smoothstep(0.5, 0.38, m) * (1 - smoothstep(0.35, 0.65, lat)));
      mixInto(out, forest, smoothstep(0.55, 0.68, m));
      mixInto(out, mountain, smoothstep(0.35, 0.85, e));
      if (e < 0.04) mixInto(out, beach, 1 - e / 0.04);
    }
    mixInto(out, ice, smoothstep(0.8, 0.86, lat + (h - 0.5) * 0.12));
    const c = clouds.fbm(x * 2.5 + 11, y * 4, z * 2.5, 5);
    mixInto(out, cloud, smoothstep(0.5, 0.68, c) * 0.85);
  };
}

function venusShader({ seed, palette }) {
  const n = createNoise3D(seed);
  const w = createNoise3D(seed + 3);
  const pal = makePalette(palette);
  return (x, y, z, u, v, out) => {
    const q = w.fbm(x * 2, y * 2, z * 2, 3);
    const t = contrast(n.fbm(x * 1.5 + q * 2, y * 4 + q * 1.5, z * 1.5, 5), 2.0);
    samplePalette(pal, t, out);
  };
}

function gasShader({ seed, palette, bands = 16, turbulence = 1, spot }) {
  const n = createNoise3D(seed);
  const m = createNoise3D(seed + 5);
  const pal = makePalette(palette);
  const spotRgb = spot ? hexToRgb(spot.color) : null;
  return (x, y, z, u, v, out) => {
    const warp = n.fbm(x * 2.2, y * 2.2, z * 2.2, 4) - 0.5;
    const fine = m.fbm(x * 6, y * 14, z * 6, 3) - 0.5;
    let t = 0.5 + 0.5 * Math.sin(y * bands + warp * turbulence * 8);
    t = clamp01(t * 0.8 + 0.1 + fine * 0.35);
    samplePalette(pal, t, out);
    if (spot) {
      let du = u - spot.u;
      du -= Math.round(du);
      const dv = v - spot.v;
      const d = (du * du) / (spot.rx * spot.rx) + (dv * dv) / (spot.ry * spot.ry);
      if (d < 1) mixInto(out, spotRgb, smoothstep(1, 0.3, d) * 0.9);
    }
  };
}

function sunShader() {
  const n = createNoise3D(1);
  const pal = makePalette(['#b8360a', '#f97316', '#fbbf24', '#fde68a', '#fffbe6']);
  return (x, y, z, u, v, out) => {
    const t = contrast(n.fbm(x * 5, y * 5, z * 5, 5), 2.6);
    samplePalette(pal, t * 0.85 + 0.1, out);
  };
}

function shaderFor(spec) {
  switch (spec.type) {
    case 'earth':
      return earthShader(spec);
    case 'venus':
      return venusShader(spec);
    case 'gas':
      return gasShader(spec);
    case 'rocky':
    default:
      return rockyShader(spec);
  }
}

// ---------------------------------------------------------------- 2D textures

/** Radial glow used for the Sun corona, rocket engine and beacon. */
export function createGlowTexture(size = 256) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,240,1)');
  g.addColorStop(0.18, 'rgba(255,230,160,0.85)');
  g.addColorStop(0.42, 'rgba(255,150,50,0.28)');
  g.addColorStop(1, 'rgba(255,100,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return toTexture(canvas);
}

/** Small soft dot for stars and exhaust particles. */
export function createStarTexture(size = 64) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return toTexture(canvas);
}

/** 1D radial strip for planetary rings (u = inner→outer edge). */
export function createRingTexture({ palette, opacity = 1, cassini = false, seed = 1 }) {
  const w = 512;
  const h = 4;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const n = createNoise3D(seed);
  const pal = makePalette(palette);
  const out = [0, 0, 0];
  for (let i = 0; i < w; i++) {
    const t = i / (w - 1);
    samplePalette(pal, contrast(n.fbm(t * 12, 1.3, 0.2, 3), 2.2), out);
    const fine = n.fbm(t * 60, 4.1, 2.7, 3);
    let alpha = (0.45 + 0.55 * contrast(fine, 2)) * opacity;
    alpha *= smoothstep(0, 0.06, t) * smoothstep(1, 0.94, t);
    if (cassini) {
      alpha *= 1 - 0.92 * smoothstep(0.56, 0.59, t) * (1 - smoothstep(0.62, 0.65, t));
      if (t < 0.18) alpha *= 0.4;
    }
    for (let j = 0; j < h; j++) {
      const k = (j * w + i) * 4;
      img.data[k] = out[0];
      img.data[k + 1] = out[1];
      img.data[k + 2] = out[2];
      img.data[k + 3] = alpha * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(canvas);
}

// ---------------------------------------------------------------- orchestration

const yieldToBrowser = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Generates every texture the scene needs, yielding between jobs so the
 * loading bar can repaint. Returns a flat { id: Texture } dictionary.
 */
export async function generateTextures(planets, onProgress = () => {}) {
  const { width, height } = PLANET_TEXTURE_SIZE;
  const jobs = [
    ['sun', 'the Sun', () => paintSphere(width, height, sunShader())],
    ...planets.map((p) => [p.id, p.name, () => paintSphere(width, height, shaderFor(p.texture))]),
    [
      'moon',
      'the Moon',
      () =>
        paintSphere(width / 2, height / 2, rockyShader({ seed: 77, palette: ['#5d5d60', '#8d8c8a', '#b9b7b2'], craters: 1 })),
    ],
  ];

  const textures = {};
  for (let i = 0; i < jobs.length; i++) {
    const [id, label, paint] = jobs[i];
    onProgress(i / jobs.length, label);
    await yieldToBrowser();
    textures[id] = toTexture(paint());
  }

  for (const p of planets) {
    if (p.rings) textures[`${p.id}-ring`] = createRingTexture(p.rings);
  }
  textures.glow = createGlowTexture();
  textures.star = createStarTexture();
  onProgress(1, 'complete');
  return textures;
}
