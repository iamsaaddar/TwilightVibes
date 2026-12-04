import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ForestAudioEngine } from '../audio/ForestAudioEngine';
import {
  LoadingStatus,
  MOOD_PRESETS,
  MoodKey,
  POLY_HAVEN_ASSETS,
} from '../types/forest';
import {
  createFallbackTexture,
  createGrassTextures,
  createMistTexture,
  createTrailTexture,
} from './proceduralFallbacks';
import {
  FilmGrainShader,
  GodRaysShader,
  WindUniformSet,
  injectWindShader,
} from './shaders';

interface InstanceItem {
  x: number;
  z: number;
  scale: number;
  rotY: number;
}

interface TrailFork {
  zStart: number;
  zEnd: number;
  side: number;
  amplitude: number;
  width: number;
  phase: number;
}

export interface SimulationCallbacks {
  onLoadProgress?: (status: LoadingStatus) => void;
  onContextLost?: (lost: boolean) => void;
}

// Reusable math helpers outside the animation loop (zero per-frame GC)
const _dummy = new THREE.Object3D();
const _sunWorld = new THREE.Vector3();
const _fwdVec = new THREE.Vector3();
const _rightVec = new THREE.Vector3();
const _camEuler = new THREE.Euler(0, 0, 0, 'YXZ');

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class ForestSimulation {
  private container: HTMLElement;
  public audio: ForestAudioEngine;
  private callbacks: SimulationCallbacks;
  public readonly isSoftwareGl: boolean;

  public ready = false;
  public disposed = false;

  public isWalking = true;
  public isAutoWalk = true;
  public walkSpeed = 1.0;
  public highDetail = true;
  public currentMood: MoodKey = 'twilight';

  private playerPos = new THREE.Vector3(0, 1.72, 0);
  private lookYaw = 0;
  private lookPitch = -0.02;
  private targetYaw = 0;
  private targetPitch = -0.02;
  private isDragging = false;
  private prevMouse = { x: 0, y: 0 };
  private keys: Record<string, boolean> = {};

  private walkCycle = 0;
  private lastStepHalfCycle = 0;

  private readonly chunkLength = 56;
  private readonly treesPerChunk = 180;
  private readonly saplingsPerChunk = 120;
  private readonly grassPerChunk = 2200;
  private readonly fernsPerChunk = 800;
  private readonly logsPerChunk = 32;

  private textures: Record<string, THREE.Texture> = {};
  private windUniforms: WindUniformSet[] = [];
  private disposableResources: Array<{ dispose: () => void }> = [];

  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private renderer!: THREE.WebGLRenderer;
  private hemiLight!: THREE.HemisphereLight;
  private dirLight!: THREE.DirectionalLight;

  private composer: EffectComposer | null = null;
  private godRaysPass: ShaderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private grainPass: ShaderPass | null = null;

  private groundMat!: THREE.MeshStandardMaterial;
  private groundMesh!: THREE.Mesh;

  private trailTexture!: THREE.CanvasTexture;
  private trailMat!: THREE.MeshStandardMaterial;
  private trailGeo!: THREE.BufferGeometry;
  private trailMesh!: THREE.Mesh;
  private lastTrailBuildZ: number | null = null;

  private trunkInstanced!: THREE.InstancedMesh;
  private logInstanced!: THREE.InstancedMesh;
  private foliageInstanced!: THREE.InstancedMesh;
  private saplingTrunks!: THREE.InstancedMesh;
  private saplingFoliage!: THREE.InstancedMesh;
  private fernInstanced!: THREE.InstancedMesh;
  private grassInstanced!: THREE.InstancedMesh;

  private treeItems: InstanceItem[] = [];
  private logItems: InstanceItem[] = [];
  private saplingItems: InstanceItem[] = [];
  private fernItems: InstanceItem[] = [];
  private grassItems: InstanceItem[] = [];

  private mistMat!: THREE.MeshBasicMaterial;
  private mistPlanes: THREE.Mesh[] = [];
  private drizzlePoints!: THREE.Points;
  private motePoints!: THREE.Points;

  private clock = new THREE.Clock();
  private frameId = 0;
  private isContextLost = false;

  private cleanupListeners: Array<() => void> = [];

  constructor(
    container: HTMLElement,
    audio: ForestAudioEngine,
    callbacks: SimulationCallbacks = {}
  ) {
    this.container = container;
    this.audio = audio;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.initThree();
    this.initLighting();
    void this.bootstrap();
  }

  private async bootstrap(): Promise<void> {
    const usedFallback = await this.loadAssets();
    if (this.disposed) return;

    this.buildEnvironment();
    if (!this.isSoftwareGl) {
      this.initPostProcessing();
      this.renderer.compile(this.scene, this.camera);
    }
    this.bindEvents();
    this.ready = true;
    this.updateInstances(0);
    this.updateTrailRibbon(0);

    this.callbacks.onLoadProgress?.({
      percent: 100,
      label: usedFallback
        ? 'Ready · Procedural forest materials active'
        : 'Ready · CC0 Poly Haven assets loaded',
      ready: true,
      usedFallback,
    });

    this.startLoop();
  }

  private initThree(): void {
    this.scene = new THREE.Scene();
    const mood = MOOD_PRESETS[this.currentMood];
    this.scene.background = new THREE.Color(mood.sky);
    this.scene.fog = new THREE.FogExp2(mood.fog, mood.fogDensity);

    this.camera = new THREE.PerspectiveCamera(
      54,
      window.innerWidth / window.innerHeight,
      0.08,
      56
    );
    this.camera.position.copy(this.playerPos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    // Subtle procedural environment reflection for damp bark and forest floor PBR
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = envRT.texture;
    this.scene.environmentIntensity = 0.24;
    roomEnv.dispose();
    pmremGenerator.dispose();
    this.disposableResources.push(envRT);

    this.container.appendChild(this.renderer.domElement);

    const onLost = (e: Event) => {
      e.preventDefault();
      this.isContextLost = true;
      this.callbacks.onContextLost?.(true);
    };
    const onRestored = () => {
      this.isContextLost = false;
      this.callbacks.onContextLost?.(false);
    };
    this.renderer.domElement.addEventListener('webglcontextlost', onLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', onRestored);
    this.cleanupListeners.push(() => {
      this.renderer.domElement.removeEventListener('webglcontextlost', onLost);
      this.renderer.domElement.removeEventListener(
        'webglcontextrestored',
        onRestored
      );
    });
  }

  private initLighting(): void {
    const m = MOOD_PRESETS[this.currentMood];
    this.hemiLight = new THREE.HemisphereLight(
      m.hemiSky,
      m.hemiGround,
      m.hemiIntensity
    );
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(m.dirColor, m.dirIntensity);
    this.dirLight.position.set(10, 26, -14);
    this.dirLight.castShadow = !this.isSoftwareGl;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 52;
    const d = 12;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0008;
    this.dirLight.shadow.radius = 2.0;
    this.scene.add(this.dirLight, this.dirLight.target);
  }

  private async loadAssets(): Promise<boolean> {
    const tl = new THREE.TextureLoader();
    tl.setCrossOrigin('anonymous');
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    let usedFallback = false;

    const loadWithFallback = (
      key: string,
      url: string,
      srgb: boolean
    ): Promise<THREE.Texture> =>
      new Promise((resolve) => {
        let settled = false;
        const timer = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          usedFallback = true;
          resolve(createFallbackTexture(key, maxAniso));
        }, 5000);

        tl.load(
          url,
          (tex) => {
            if (settled) {
              tex.dispose();
              return;
            }
            settled = true;
            window.clearTimeout(timer);
            if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
            tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
            tex.anisotropy = maxAniso;
            resolve(tex);
          },
          undefined,
          () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            usedFallback = true;
            resolve(createFallbackTexture(key, maxAniso));
          }
        );
      });

    const steps: Array<[string, string, boolean]> = [
      ['bark-map', POLY_HAVEN_ASSETS.bark.map, true],
      ['bark-nor', POLY_HAVEN_ASSETS.bark.normalMap, false],
      ['bark-rough', POLY_HAVEN_ASSETS.bark.roughnessMap, false],
      ['ground-map', POLY_HAVEN_ASSETS.ground.map, true],
      ['ground-nor', POLY_HAVEN_ASSETS.ground.normalMap, false],
      ['ground-rough', POLY_HAVEN_ASSETS.ground.roughnessMap, false],
      ['ground-height', POLY_HAVEN_ASSETS.ground.heightMap, false],
      ['fir-map', POLY_HAVEN_ASSETS.firTwig.map, true],
      ['fir-alpha', POLY_HAVEN_ASSETS.firTwig.alpha, false],
      ['fern-map', POLY_HAVEN_ASSETS.fern.map, true],
      ['fern-alpha', POLY_HAVEN_ASSETS.fern.alpha, false],
    ];

    for (let i = 0; i < steps.length; i++) {
      if (this.disposed) return usedFallback;
      const [key, url, srgb] = steps[i];
      this.callbacks.onLoadProgress?.({
        percent: Math.round((i / steps.length) * 100),
        label: `Loading ${key}… (${i + 1}/${steps.length})`,
        ready: false,
        usedFallback,
      });
      const tex = await loadWithFallback(key, url, srgb);
      this.textures[key] = tex;
      this.disposableResources.push(tex);
      this.callbacks.onLoadProgress?.({
        percent: Math.round(((i + 1) / steps.length) * 100),
        label: `Loaded ${key} (${i + 1}/${steps.length})`,
        ready: false,
        usedFallback,
      });
    }

    return usedFallback;
  }

  public getTrailCenterX(z: number): number {
    const PI2 = Math.PI * 2;
    return (
      Math.sin(z * (PI2 / 600)) * 6.5 +
      Math.cos(z * (PI2 / 400)) * 4.2 +
      Math.sin(z * (PI2 / 200)) * 2.6
    );
  }

  public getTerrainHeight(x: number, z: number): number {
    const tx = this.getTrailCenterX(z);
    const d = Math.abs(x - tx);
    const blend = THREE.MathUtils.smoothstep(d, 1.1, 4.8);
    const u =
      Math.sin(x * 0.14) * Math.cos(z * 0.11) * 0.65 +
      Math.sin(x * 0.35 + z * 0.25) * 0.22;
    const groove = (1.0 - THREE.MathUtils.smoothstep(d, 0.0, 1.5)) * -0.08;
    return u * blend + groove;
  }

  private buildEnvironment(): void {
    this.buildGround();
    this.buildTrunksAndLogs();
    this.buildFoliage();
    this.buildSaplings();
    this.buildFernsAndGrass();
    this.buildMistAndParticles();
    this.buildTrail();
  }

  private buildGround(): void {
    const g = this.textures;
    g['ground-map'].repeat.set(7, 9);
    g['ground-nor'].repeat.set(7, 9);
    g['ground-rough'].repeat.set(7, 9);
    g['ground-height'].repeat.set(7, 9);

    this.groundMat = new THREE.MeshStandardMaterial({
      map: g['ground-map'],
      normalMap: g['ground-nor'],
      roughnessMap: g['ground-rough'],
      roughness: 0.88,
      metalness: 0.02,
      vertexColors: true,
      color: 0xffffff,
    });
    this.groundMat.normalScale.set(0.9, 0.9);

    const geo = new THREE.PlaneGeometry(70, 90, 80, 100);
    geo.rotateX(-Math.PI / 2);
    this.groundMesh = new THREE.Mesh(geo, this.groundMat);
    this.groundMesh.receiveShadow = true;
    this.scene.add(this.groundMesh);
    this.disposableResources.push(geo, this.groundMat);

    this.updateGroundGeometry(0);
  }

  private buildTrail(): void {
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.trailTexture = createTrailTexture(this.textures['ground-map'], maxAniso);

    this.trailMat = new THREE.MeshStandardMaterial({
      map: this.trailTexture,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      roughness: 0.95,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    this.trailGeo = new THREE.BufferGeometry();
    this.trailMesh = new THREE.Mesh(this.trailGeo, this.trailMat);
    this.trailMesh.frustumCulled = false;
    this.scene.add(this.trailMesh);
    this.disposableResources.push(
      this.trailTexture,
      this.trailMat,
      this.trailGeo
    );

    this.lastTrailBuildZ = null;
  }

  private updateTrailRibbon(centerZ: number): void {
    if (
      this.lastTrailBuildZ !== null &&
      Math.abs(centerZ - this.lastTrailBuildZ) < 4
    ) {
      return;
    }
    this.lastTrailBuildZ = centerZ;

    const halfLen = 90;
    const segs = 180;
    const mainWidth = 3.1;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let offset = 0;

    this.addTrailSegment(
      positions,
      uvs,
      indices,
      offset,
      centerZ + halfLen,
      centerZ - halfLen,
      (z) => this.getTrailCenterX(z),
      () => mainWidth,
      segs
    );
    offset += (segs + 1) * 2;

    const forks = this.getForksInRange(centerZ - halfLen, centerZ + halfLen);
    for (const f of forks) {
      const fSegs = Math.max(
        18,
        Math.floor((segs * (f.zEnd - f.zStart)) / (halfLen * 2))
      );
      const len = f.zEnd - f.zStart;
      this.addTrailSegment(
        positions,
        uvs,
        indices,
        offset,
        f.zStart,
        f.zEnd,
        (z) =>
          this.getTrailCenterX(z) +
          f.side *
            (Math.sin((Math.PI * (z - f.zStart)) / len) * f.amplitude +
              Math.sin(z * 0.12 + f.phase) * 1.5),
        (_z, t) => f.width * (0.62 + 0.38 * Math.sin(Math.PI * t)),
        fSegs
      );
      offset += (fSegs + 1) * 2;
    }

    this.trailGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(positions, 3)
    );
    this.trailGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    this.trailGeo.setIndex(indices);
    this.trailGeo.computeVertexNormals();
  }

  private addTrailSegment(
    positions: number[],
    uvs: number[],
    indices: number[],
    vertexOffset: number,
    zStart: number,
    zEnd: number,
    xFn: (z: number) => number,
    widthFn: (z: number, t: number) => number,
    segments: number
  ): void {
    const dZ = 0.1;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const z = zStart + (zEnd - zStart) * t;
      const x = xFn(z);
      const width = widthFn(z, t);
      const halfW = width * 0.5;

      const xNext = xFn(z + dZ);
      const dxdz = (xNext - x) / dZ;
      const len = Math.hypot(1, dxdz);
      const nx = 1 / len;
      const nz = -dxdz / len;

      const lx = x + nx * halfW;
      const lz = z + nz * halfW;
      const ly = this.getTerrainHeight(lx, lz) + 0.06;

      const rx = x - nx * halfW;
      const rz = z - nz * halfW;
      const ry = this.getTerrainHeight(rx, rz) + 0.06;

      positions.push(lx, ly, lz, rx, ry, rz);

      const v = z / 2.5;
      uvs.push(0, v, 1, v);

      if (i > 0) {
        const a = vertexOffset + (i - 1) * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }

  private getForksInRange(zMin: number, zMax: number): TrailFork[] {
    const forks: TrailFork[] = [];
    const spacing = 34;
    const kStart = Math.floor(zMin / spacing) - 1;
    const kEnd = Math.ceil(zMax / spacing) + 1;

    for (let k = kStart; k <= kEnd; k++) {
      const zPos = k * spacing;
      const r1 = (Math.sin(k * 12.9898) * 43758.5453) % 1;
      const r2 = (Math.sin(k * 78.233) * 43758.5453) % 1;
      const r3 = (Math.sin(k * 43.332) * 43758.5453) % 1;
      const rand1 = (r1 + 1) % 1;
      const rand2 = (r2 + 1) % 1;
      const rand3 = (r3 + 1) % 1;

      if (rand1 < 0.3) continue;

      const length = 22 + rand2 * 18;
      const amplitude = 5.0 + rand3 * 5.5;
      const side = rand1 > 0.7 ? 1 : -1;
      const width = 2.2 + rand3 * 1.1;

      forks.push({
        zStart: zPos - length / 2,
        zEnd: zPos + length / 2,
        side,
        amplitude,
        width,
        phase: k * 0.9,
      });
    }
    return forks;
  }

  private buildTrunksAndLogs(): void {
    const g = this.textures;
    g['bark-map'].repeat.set(1, 3);
    g['bark-nor'].repeat.set(1, 3);
    g['bark-rough'].repeat.set(1, 3);

    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.52, 26, 10);
    trunkGeo.translate(0, 13, 0);
    const barkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: g['bark-rough'],
      roughness: 0.95,
      metalness: 0.0,
      color: 0xffffff,
    });

    this.trunkInstanced = new THREE.InstancedMesh(
      trunkGeo,
      barkMat,
      this.treesPerChunk
    );
    this.trunkInstanced.castShadow = true;
    this.trunkInstanced.receiveShadow = true;
    this.trunkInstanced.frustumCulled = false;
    this.scene.add(this.trunkInstanced);

    const logGeo = new THREE.CylinderGeometry(0.18, 0.26, 4.6, 8);
    logGeo.rotateZ(Math.PI / 2);
    this.logInstanced = new THREE.InstancedMesh(
      logGeo,
      barkMat,
      this.logsPerChunk
    );
    this.logInstanced.castShadow = true;
    this.logInstanced.receiveShadow = true;
    this.logInstanced.frustumCulled = false;
    this.scene.add(this.logInstanced);

    this.disposableResources.push(trunkGeo, logGeo, barkMat);

    this.treeItems = [];
    for (let i = 0; i < this.treesPerChunk; i++) {
      const z = -46 + (i / this.treesPerChunk) * this.chunkLength;
      const trailX = this.getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      const offset = 1.6 + Math.pow(Math.random(), 0.85) * 22;
      this.treeItems.push({
        x: trailX + side * offset,
        z,
        scale: 0.7 + Math.random() * 0.9,
        rotY: Math.random() * Math.PI * 2,
      });
    }

    this.logItems = [];
    for (let i = 0; i < this.logsPerChunk; i++) {
      const z = -46 + Math.random() * this.chunkLength;
      const tx = this.getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      this.logItems.push({
        x: tx + side * (1.8 + Math.random() * 18),
        z,
        scale: 0.65 + Math.random() * 0.7,
        rotY: Math.random() * Math.PI,
      });
    }
  }

  private buildFoliage(): void {
    const g = this.textures;
    const mat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.7,
      metalness: 0.04,
      color: 0xdfe8e0,
    });

    const geo = this.createCrossCardGeometry(3.5, 4.5, 6);
    this.foliageInstanced = new THREE.InstancedMesh(
      geo,
      mat,
      this.treesPerChunk
    );
    this.foliageInstanced.castShadow = true;
    this.foliageInstanced.receiveShadow = false;
    this.foliageInstanced.frustumCulled = false;

    const color = new THREE.Color();
    for (let i = 0; i < this.treesPerChunk; i++) {
      color.setHSL(
        0.28 + Math.random() * 0.08,
        0.18 + Math.random() * 0.15,
        0.58 + Math.random() * 0.15
      );
      this.foliageInstanced.setColorAt(i, color);
    }
    if (this.foliageInstanced.instanceColor) {
      this.foliageInstanced.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.foliageInstanced);
    this.disposableResources.push(geo, mat);
  }

  private createCrossCardGeometry(
    w: number,
    h: number,
    layers: number,
    yMin = 6,
    yMax = 23
  ): THREE.BufferGeometry {
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const baseQuads = 6;

    for (let l = 0; l < layers; l++) {
      const t = l / Math.max(1, layers - 1);
      const yBase = yMin + t * (yMax - yMin);
      const layerScale = 1.0 - t * 0.65;
      const quadsPerLayer = Math.max(3, Math.round(baseQuads - t * 3));
      const layerYJitter = (Math.random() - 0.5) * 0.8;

      for (let q = 0; q < quadsPerLayer; q++) {
        const ang =
          (q / quadsPerLayer) * Math.PI * 2 +
          l * 0.7 +
          (Math.random() - 0.5) * 0.3;
        const cardScale = layerScale * (0.7 + Math.random() * 0.6);

        const plane = new THREE.PlaneGeometry(
          w * cardScale,
          h * cardScale,
          1,
          1
        );
        const p = plane.attributes.position;
        const u = plane.attributes.uv;

        const tiltX = (Math.random() - 0.5) * 0.5;
        const halfH = h * cardScale * 0.5;

        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const y = p.getY(i);
          const ty = y * Math.cos(tiltX);
          const tz = y * Math.sin(tiltX);
          const rx = x * Math.cos(ang) - tz * Math.sin(ang);
          const rz = x * Math.sin(ang) + tz * Math.cos(ang);
          const ry = ty + yBase + layerYJitter + halfH;
          p.setXYZ(i, rx, ry, rz);
        }

        const flipU = Math.random() < 0.5;
        const flipV = Math.random() < 0.5;
        const uArr = u.array as Float32Array;
        for (let i = 0; i < uArr.length; i += 2) {
          if (flipU) uArr[i] = 1 - uArr[i];
          if (flipV) uArr[i + 1] = 1 - uArr[i + 1];
        }

        plane.computeVertexNormals();
        const np = plane.toNonIndexed();
        pos.push(...(np.attributes.position.array as Float32Array));
        nor.push(...(np.attributes.normal.array as Float32Array));
        uv.push(...(np.attributes.uv.array as Float32Array));
        np.dispose();
        plane.dispose();
      }
    }

    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return out;
  }

  private buildSaplings(): void {
    const g = this.textures;
    const trunkGeo = new THREE.CylinderGeometry(0.05, 0.14, 8, 6);
    trunkGeo.translate(0, 4, 0);
    const barkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: g['bark-rough'],
      roughness: 0.95,
      metalness: 0.0,
    });

    const foliageGeo = this.createCrossCardGeometry(1.8, 2.5, 4, 2, 7);
    const foliageMat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.04,
      color: 0xdfe8e0,
    });

    this.saplingTrunks = new THREE.InstancedMesh(
      trunkGeo,
      barkMat,
      this.saplingsPerChunk
    );
    this.saplingFoliage = new THREE.InstancedMesh(
      foliageGeo,
      foliageMat,
      this.saplingsPerChunk
    );
    this.saplingTrunks.castShadow = true;
    this.saplingFoliage.castShadow = true;
    this.saplingTrunks.frustumCulled = false;
    this.saplingFoliage.frustumCulled = false;
    this.scene.add(this.saplingTrunks, this.saplingFoliage);

    this.saplingItems = [];
    for (let i = 0; i < this.saplingsPerChunk; i++) {
      const z = -46 + Math.random() * this.chunkLength;
      const tx = this.getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      this.saplingItems.push({
        x: tx + side * (1.2 + Math.random() * 18),
        z,
        scale: 0.55 + Math.random() * 0.6,
        rotY: Math.random() * Math.PI * 2,
      });
    }

    const color = new THREE.Color();
    for (let i = 0; i < this.saplingsPerChunk; i++) {
      color.setHSL(
        0.28 + Math.random() * 0.08,
        0.2 + Math.random() * 0.15,
        0.55 + Math.random() * 0.15
      );
      this.saplingFoliage.setColorAt(i, color);
    }
    if (this.saplingFoliage.instanceColor) {
      this.saplingFoliage.instanceColor.needsUpdate = true;
    }
    this.disposableResources.push(trunkGeo, barkMat, foliageGeo, foliageMat);
  }

  private buildFernsAndGrass(): void {
    const g = this.textures;
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    const fernMat = new THREE.MeshStandardMaterial({
      map: g['fern-map'],
      alphaMap: g['fern-alpha'],
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      roughness: 0.75,
      metalness: 0.03,
      color: 0xd8e6d8,
    });

    const grassTex = createGrassTextures(maxAniso);
    const grassMat = new THREE.MeshStandardMaterial({
      map: grassTex.map,
      alphaMap: grassTex.alpha,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.7,
      metalness: 0.02,
      color: 0xc8dcc8,
    });

    injectWindShader(fernMat, this.windUniforms, 'forest-fern-wind');
    injectWindShader(grassMat, this.windUniforms, 'forest-grass-wind');

    const fernGeo = this.createFernCrossGeometry();
    this.fernInstanced = new THREE.InstancedMesh(
      fernGeo,
      fernMat,
      this.fernsPerChunk
    );
    this.fernInstanced.receiveShadow = true;
    this.fernInstanced.frustumCulled = false;
    this.scene.add(this.fernInstanced);

    const grassGeo = this.createGrassCrossGeometry();
    this.grassInstanced = new THREE.InstancedMesh(
      grassGeo,
      grassMat,
      this.grassPerChunk
    );
    this.grassInstanced.receiveShadow = true;
    this.grassInstanced.frustumCulled = false;
    this.scene.add(this.grassInstanced);

    this.disposableResources.push(
      fernMat,
      fernGeo,
      grassTex.map,
      grassTex.alpha,
      grassMat,
      grassGeo
    );

    this.fernItems = [];
    for (let i = 0; i < this.fernsPerChunk; i++) {
      const z = -46 + Math.random() * this.chunkLength;
      const tx = this.getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      this.fernItems.push({
        x: tx + side * (1.0 + Math.random() * 20),
        z,
        scale: 0.55 + Math.random() * 0.8,
        rotY: Math.random() * Math.PI * 2,
      });
    }

    this.grassItems = [];
    for (let i = 0; i < this.grassPerChunk; i++) {
      const z = -46 + Math.random() * this.chunkLength;
      const tx = this.getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      const encroach =
        Math.random() < 0.08
          ? Math.random() * 0.6
          : 0.7 + Math.random() * 20;
      this.grassItems.push({
        x: tx + side * encroach,
        z,
        scale: 0.6 + Math.random() * 0.85,
        rotY: Math.random() * Math.PI * 2,
      });
    }
  }

  private createFernCrossGeometry(): THREE.BufferGeometry {
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const quads = 3;
    const size = 1.3;
    for (let q = 0; q < quads; q++) {
      const ang = (q / quads) * Math.PI * 2;
      const p = new THREE.PlaneGeometry(size, size, 1, 1);
      p.translate(0, size / 2, 0);
      const arr = p.attributes.position;
      for (let i = 0; i < arr.count; i++) {
        const x = arr.getX(i);
        const z = arr.getZ(i);
        const rx = x * Math.cos(ang) - z * Math.sin(ang);
        const rz = x * Math.sin(ang) + z * Math.cos(ang);
        arr.setX(i, rx);
        arr.setZ(i, rz);
      }
      p.computeVertexNormals();
      const n = p.toNonIndexed();
      pos.push(...(n.attributes.position.array as Float32Array));
      nor.push(...(n.attributes.normal.array as Float32Array));
      uv.push(...(n.attributes.uv.array as Float32Array));
      n.dispose();
      p.dispose();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return g;
  }

  private createGrassCrossGeometry(): THREE.BufferGeometry {
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const quads = 3;
    const w = 0.8;
    const h = 0.65;
    for (let q = 0; q < quads; q++) {
      const ang = (q / quads) * Math.PI;
      const p = new THREE.PlaneGeometry(w, h, 1, 1);
      p.translate(0, h / 2, 0);
      const arr = p.attributes.position;
      for (let i = 0; i < arr.count; i++) {
        const x = arr.getX(i);
        const z = arr.getZ(i);
        const rx = x * Math.cos(ang) - z * Math.sin(ang);
        const rz = x * Math.sin(ang) + z * Math.cos(ang);
        arr.setX(i, rx);
        arr.setZ(i, rz);
      }
      p.computeVertexNormals();
      const n = p.toNonIndexed();
      pos.push(...(n.attributes.position.array as Float32Array));
      nor.push(...(n.attributes.normal.array as Float32Array));
      uv.push(...(n.attributes.uv.array as Float32Array));
      n.dispose();
      p.dispose();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return g;
  }

  private buildMistAndParticles(): void {
    const mistTex = createMistTexture();
    this.mistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      transparent: true,
      opacity: MOOD_PRESETS[this.currentMood].mistOpacity,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.mistPlanes = [];
    const mg = new THREE.PlaneGeometry(20, 9);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(mg, this.mistMat);
      const z = -50 + Math.random() * 58;
      const x = this.getTrailCenterX(z) + (Math.random() - 0.5) * 20;
      m.position.set(x, 1.2 + Math.random() * 2.4, z);
      m.userData = { baseX: x, phase: Math.random() * Math.PI * 2 };
      this.scene.add(m);
      this.mistPlanes.push(m);
    }

    const pCount = 450;
    const pGeo = new THREE.BufferGeometry();
    const pPos = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      pPos[i * 3] = (Math.random() - 0.5) * 30;
      pPos[i * 3 + 1] = Math.random() * 12;
      pPos[i * 3 + 2] = (Math.random() - 0.5) * 46;
    }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xa8c7d8,
      size: 0.05,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    });
    this.drizzlePoints = new THREE.Points(pGeo, pMat);
    this.scene.add(this.drizzlePoints);

    const mCount = 180;
    const mGeo = new THREE.BufferGeometry();
    const mPos = new Float32Array(mCount * 3);
    for (let i = 0; i < mCount; i++) {
      mPos[i * 3] = (Math.random() - 0.5) * 26;
      mPos[i * 3 + 1] = 0.5 + Math.random() * 7;
      mPos[i * 3 + 2] = (Math.random() - 0.5) * 40;
    }
    mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    const mMat = new THREE.PointsMaterial({
      color: 0xffe8c0,
      size: 0.07,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.motePoints = new THREE.Points(mGeo, mMat);
    this.scene.add(this.motePoints);

    this.disposableResources.push(
      mistTex,
      this.mistMat,
      mg,
      pGeo,
      pMat,
      mGeo,
      mMat
    );
  }

  private updateGroundGeometry(centerZ: number): void {
    const snapped = Math.floor(centerZ / 2) * 2;
    const snappedX = this.getTrailCenterX(snapped);
    this.groundMesh.position.z = snapped;
    this.groundMesh.position.x = snappedX;

    const off = -snapped * 0.165;
    ['ground-map', 'ground-nor', 'ground-rough', 'ground-height'].forEach(
      (k) => {
        const t = this.textures[k];
        if (t) t.offset.y = off;
      }
    );

    const pos = this.groundMesh.geometry.attributes.position;
    let col = this.groundMesh.geometry.attributes.color as
      | THREE.BufferAttribute
      | undefined;
    if (!col) {
      col = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
      this.groundMesh.geometry.setAttribute('color', col);
    }

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wz = lz + snapped;
      const wx = lx + snappedX;
      pos.setY(i, this.getTerrainHeight(wx, wz));

      const trailX = this.getTrailCenterX(wz);
      const d = Math.abs(wx - trailX);
      const trail = 1.0 - THREE.MathUtils.smoothstep(d, 0.5, 2.2);
      const r = THREE.MathUtils.lerp(0.52, 0.34, trail);
      const gg = THREE.MathUtils.lerp(0.64, 0.32, trail);
      const b = THREE.MathUtils.lerp(0.56, 0.28, trail);
      col.setXYZ(i, r, gg, b);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    this.groundMesh.geometry.computeVertexNormals();
  }

  private updateInstances(playerZ: number): void {
    if (!this.ready) return;
    const front = playerZ - 50;
    const back = playerZ + 6;

    const tLimit = this.highDetail
      ? this.treesPerChunk
      : Math.floor(this.treesPerChunk * 0.7);
    const sLimit = this.highDetail
      ? this.saplingsPerChunk
      : Math.floor(this.saplingsPerChunk * 0.7);
    const fLimit = this.highDetail
      ? this.fernsPerChunk
      : Math.floor(this.fernsPerChunk * 0.55);
    const grLimit = this.highDetail
      ? this.grassPerChunk
      : Math.floor(this.grassPerChunk * 0.5);

    this.trunkInstanced.count = tLimit;
    this.foliageInstanced.count = tLimit;
    this.saplingTrunks.count = sLimit;
    this.saplingFoliage.count = sLimit;
    this.fernInstanced.count = fLimit;
    this.grassInstanced.count = grLimit;
    this.logInstanced.count = this.logsPerChunk;

    for (let i = 0; i < tLimit; i++) {
      const it = this.treeItems[i];
      if (it.z > back) {
        it.z -= this.chunkLength;
        const tx = this.getTrailCenterX(it.z);
        const side = it.x >= this.getTrailCenterX(it.z + this.chunkLength) ? 1 : -1;
        it.x = tx + side * (1.6 + Math.pow(Math.random(), 0.85) * 22);
      } else if (it.z < front) {
        it.z += this.chunkLength;
      }
      const y = this.getTerrainHeight(it.x, it.z) - 0.2;
      _dummy.position.set(it.x, y, it.z);
      _dummy.rotation.set(0, it.rotY, 0);
      _dummy.scale.set(
        it.scale,
        it.scale * (0.9 + (i % 4) * 0.1),
        it.scale
      );
      _dummy.updateMatrix();
      this.trunkInstanced.setMatrixAt(i, _dummy.matrix);
      this.foliageInstanced.setMatrixAt(i, _dummy.matrix);
    }

    for (let i = 0; i < sLimit; i++) {
      const it = this.saplingItems[i];
      if (it.z > back) {
        it.z -= this.chunkLength;
        const tx = this.getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        it.x = tx + side * (1.2 + Math.random() * 18);
      } else if (it.z < front) {
        it.z += this.chunkLength;
      }
      const dist = Math.abs(it.z - playerZ);
      if (dist > 40) {
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.saplingTrunks.setMatrixAt(i, _dummy.matrix);
        this.saplingFoliage.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const y = this.getTerrainHeight(it.x, it.z) - 0.05;
      _dummy.position.set(it.x, y, it.z);
      _dummy.rotation.set(0, it.rotY, 0);
      _dummy.scale.setScalar(it.scale);
      _dummy.updateMatrix();
      this.saplingTrunks.setMatrixAt(i, _dummy.matrix);
      this.saplingFoliage.setMatrixAt(i, _dummy.matrix);
    }

    for (let i = 0; i < fLimit; i++) {
      const it = this.fernItems[i];
      if (it.z > back) {
        it.z -= this.chunkLength;
        const tx = this.getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        it.x = tx + side * (1.0 + Math.random() * 20);
      } else if (it.z < front) {
        it.z += this.chunkLength;
      }
      const dist = Math.abs(it.z - playerZ);
      if (dist > 32) {
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.fernInstanced.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const y = this.getTerrainHeight(it.x, it.z) - 0.02;
      _dummy.position.set(it.x, y, it.z);
      _dummy.rotation.set(0, it.rotY, 0);
      _dummy.scale.setScalar(it.scale);
      _dummy.updateMatrix();
      this.fernInstanced.setMatrixAt(i, _dummy.matrix);
    }

    for (let i = 0; i < grLimit; i++) {
      const it = this.grassItems[i];
      if (it.z > back) {
        it.z -= this.chunkLength;
        const tx = this.getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        const enc =
          Math.random() < 0.08
            ? Math.random() * 0.6
            : 0.7 + Math.random() * 20;
        it.x = tx + side * enc;
      } else if (it.z < front) {
        it.z += this.chunkLength;
      }
      const dist = Math.abs(it.z - playerZ);
      if (dist > 26) {
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.grassInstanced.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const y = this.getTerrainHeight(it.x, it.z) - 0.03;
      _dummy.position.set(it.x, y, it.z);
      _dummy.rotation.set(0, it.rotY, 0);
      _dummy.scale.setScalar(it.scale);
      _dummy.updateMatrix();
      this.grassInstanced.setMatrixAt(i, _dummy.matrix);
    }

    for (let i = 0; i < this.logsPerChunk; i++) {
      const it = this.logItems[i];
      if (it.z > back) {
        it.z -= this.chunkLength;
        const tx = this.getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        it.x = tx + side * (1.8 + Math.random() * 18);
      } else if (it.z < front) {
        it.z += this.chunkLength;
      }
      const y = this.getTerrainHeight(it.x, it.z) + 0.1;
      _dummy.position.set(it.x, y, it.z);
      _dummy.rotation.set(0.05, it.rotY, 0.04);
      _dummy.scale.setScalar(it.scale);
      _dummy.updateMatrix();
      this.logInstanced.setMatrixAt(i, _dummy.matrix);
    }

    this.trunkInstanced.instanceMatrix.needsUpdate = true;
    this.foliageInstanced.instanceMatrix.needsUpdate = true;
    this.saplingTrunks.instanceMatrix.needsUpdate = true;
    this.saplingFoliage.instanceMatrix.needsUpdate = true;
    this.fernInstanced.instanceMatrix.needsUpdate = true;
    this.grassInstanced.instanceMatrix.needsUpdate = true;
    this.logInstanced.instanceMatrix.needsUpdate = true;
  }

  private initPostProcessing(): void {
    const dpr = this.renderer.getPixelRatio();
    const rtWidth = Math.floor(window.innerWidth * dpr);
    const rtHeight = Math.floor(window.innerHeight * dpr);

    const renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
    });
    const depthTexture = new THREE.DepthTexture(rtWidth, rtHeight);
    depthTexture.type = THREE.UnsignedIntType;
    renderTarget.depthTexture = depthTexture;

    this.composer = new EffectComposer(this.renderer, renderTarget);
    this.composer.renderTarget1.depthTexture = null;
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.godRaysPass = new ShaderPass(GodRaysShader);
    this.godRaysPass.uniforms.tDepth.value = depthTexture;
    this.godRaysPass.uniforms.uCameraNear.value = this.camera.near;
    this.godRaysPass.uniforms.uCameraFar.value = this.camera.far;
    this.godRaysPass.enabled = this.highDetail;
    this.composer.addPass(this.godRaysPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(rtWidth, rtHeight),
      0.24,
      0.8,
      0.82
    );
    this.bloomPass.enabled = this.highDetail;
    this.composer.addPass(this.bloomPass);

    this.grainPass = new ShaderPass(FilmGrainShader);
    this.composer.addPass(this.grainPass);
  }

  private rebuildPostProcessing(): void {
    if (this.isSoftwareGl) return;

    const dpr = this.renderer.getPixelRatio();
    const w = Math.floor(window.innerWidth * dpr);
    const h = Math.floor(window.innerHeight * dpr);

    if (this.composer) {
      this.composer.renderTarget1.dispose();
      this.composer.renderTarget2.dispose();
      this.composer.dispose();
    }

    const newRT = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
    });
    const depthTexture = new THREE.DepthTexture(w, h);
    depthTexture.type = THREE.UnsignedIntType;
    newRT.depthTexture = depthTexture;

    this.composer = new EffectComposer(this.renderer, newRT);
    this.composer.renderTarget1.depthTexture = null;
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.godRaysPass = new ShaderPass(GodRaysShader);
    this.godRaysPass.uniforms.tDepth.value = depthTexture;
    this.godRaysPass.uniforms.uCameraNear.value = this.camera.near;
    this.godRaysPass.uniforms.uCameraFar.value = this.camera.far;
    this.godRaysPass.enabled = this.highDetail;
    this.composer.addPass(this.godRaysPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      0.24,
      0.8,
      0.82
    );
    this.bloomPass.enabled = this.highDetail;
    this.composer.addPass(this.bloomPass);

    this.grainPass = new ShaderPass(FilmGrainShader);
    this.composer.addPass(this.grainPass);
  }

  public setMood(key: MoodKey): void {
    const m = MOOD_PRESETS[key];
    if (!m) return;
    this.currentMood = key;
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(m.sky);
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(m.fog);
      this.scene.fog.density = m.fogDensity;
    }
    this.dirLight.color.setHex(m.dirColor);
    this.dirLight.intensity = m.dirIntensity;
    this.hemiLight.color.setHex(m.hemiSky);
    this.hemiLight.groundColor.setHex(m.hemiGround);
    this.hemiLight.intensity = m.hemiIntensity;
    if (this.mistMat) {
      this.mistMat.opacity = m.mistOpacity;
    }
  }

  public setWalking(walking: boolean): void {
    this.isWalking = walking;
  }

  public setAutoWalk(autoWalk: boolean): void {
    this.isAutoWalk = autoWalk;
  }

  public setWalkSpeed(speed: number): void {
    this.walkSpeed = speed;
  }

  public setFov(fov: number): void {
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  public toggleQuality(): boolean {
    this.highDetail = !this.highDetail;
    if (!this.isSoftwareGl) {
      this.dirLight.castShadow = this.highDetail;
      if (this.bloomPass) this.bloomPass.enabled = this.highDetail;
      if (this.godRaysPass) this.godRaysPass.enabled = this.highDetail;
      this.renderer.setPixelRatio(
        this.highDetail ? Math.min(window.devicePixelRatio, 1.5) : 0.9
      );
      this.rebuildPostProcessing();
    }
    return this.highDetail;
  }

  private bindEvents(): void {
    const onResize = () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.rebuildPostProcessing();
    };

    const down = (x: number, y: number) => {
      this.isDragging = true;
      this.prevMouse = { x, y };
    };

    const move = (x: number, y: number) => {
      if (!this.isDragging) return;
      const dx = x - this.prevMouse.x;
      const dy = y - this.prevMouse.y;
      this.prevMouse = { x, y };
      this.targetYaw -= dx * 0.0032;
      this.targetPitch = THREE.MathUtils.clamp(
        this.targetPitch - dy * 0.0025,
        -0.55,
        0.65
      );
    };

    const up = () => {
      this.isDragging = false;
    };

    const dom = this.renderer.domElement;
    const onMouseDown = (e: MouseEvent) => down(e.clientX, e.clientY);
    const onMouseMove = (e: MouseEvent) => move(e.clientX, e.clientY);
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        down(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        move(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      this.keys[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keys[e.code] = false;
    };

    window.addEventListener('resize', onResize);
    dom.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', up);
    dom.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', up);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    this.cleanupListeners.push(() => {
      window.removeEventListener('resize', onResize);
      dom.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', up);
      dom.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', up);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    });
  }

  private startLoop(): void {
    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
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
      } else {
        this.frameId = window.setTimeout(cb, 80);
      }
    };

    const tick = () => {
      if (this.disposed) return;
      const dt = Math.min(this.clock.getDelta(), 0.1);
      const elapsed = this.clock.getElapsedTime();
      this.update(dt, elapsed);
      if (this.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = window.requestAnimationFrame(tick);
      }
    };

    tick();
  }

  private update(dt: number, elapsed: number): void {
    if (!this.ready || this.isContextLost) return;

    for (const u of this.windUniforms) {
      u.uTime.value = elapsed;
    }

    let fwd = 0;
    let str = 0;
    if (this.isAutoWalk) {
      if (this.isWalking) fwd = 1.95 * this.walkSpeed;
      const tx = this.getTrailCenterX(this.playerPos.z);
      this.playerPos.x = THREE.MathUtils.lerp(
        this.playerPos.x,
        tx,
        Math.min(1, dt * 2.5)
      );
      if (!this.isDragging) {
        const ah = this.getTrailCenterX(this.playerPos.z - 8);
        const cy = Math.atan2(-(ah - this.playerPos.x), 8) * 0.65;
        this.targetYaw = THREE.MathUtils.lerp(
          this.targetYaw,
          cy,
          Math.min(1, dt * 1.4)
        );
        this.targetPitch = THREE.MathUtils.lerp(
          this.targetPitch,
          0.01,
          Math.min(1, dt * 1.2)
        );
      }
    } else {
      const sp = 2.4 * this.walkSpeed;
      if (this.keys['KeyW'] || this.keys['ArrowUp']) fwd += sp;
      if (this.keys['KeyS'] || this.keys['ArrowDown']) fwd -= sp * 0.7;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) str -= sp * 0.8;
      if (this.keys['KeyD'] || this.keys['ArrowRight']) str += sp * 0.8;
    }

    if (Math.abs(fwd) > 0.01 || Math.abs(str) > 0.01) {
      if (this.isAutoWalk) {
        this.playerPos.z -= fwd * dt;
      } else {
        _fwdVec.set(-Math.sin(this.lookYaw), 0, -Math.cos(this.lookYaw));
        _rightVec.set(Math.cos(this.lookYaw), 0, -Math.sin(this.lookYaw));
        this.playerPos.addScaledVector(_fwdVec, fwd * dt);
        this.playerPos.addScaledVector(_rightVec, str * dt);
      }
    }

    const gy = this.getTerrainHeight(this.playerPos.x, this.playerPos.z);
    const spd = Math.hypot(fwd, str);
    let by = 0;
    let bx = 0;
    let roll = 0;
    if (spd > 0.1) {
      const sf = 3.1 * (spd / 1.95);
      this.walkCycle += dt * sf * Math.PI;
      by = Math.abs(Math.sin(this.walkCycle)) * -0.052;
      bx = Math.cos(this.walkCycle) * 0.026;
      roll = Math.cos(this.walkCycle) * 0.008;
      const hc = Math.floor(this.walkCycle / Math.PI);
      if (hc !== this.lastStepHalfCycle) {
        this.lastStepHalfCycle = hc;
        this.audio.triggerFootstep();
      }
    } else {
      by = Math.sin(elapsed * 1.4) * 0.011;
      roll = Math.cos(elapsed * 0.9) * 0.003;
    }

    this.lookYaw = THREE.MathUtils.lerp(
      this.lookYaw,
      this.targetYaw,
      Math.min(1, dt * 8)
    );
    this.lookPitch = THREE.MathUtils.lerp(
      this.lookPitch,
      this.targetPitch,
      Math.min(1, dt * 8)
    );
    this.camera.position.set(
      this.playerPos.x + bx,
      gy + 1.72 + by,
      this.playerPos.z
    );
    _camEuler.set(this.lookPitch, this.lookYaw, roll, 'YXZ');
    this.camera.quaternion.setFromEuler(_camEuler);

    this.dirLight.position.set(
      this.playerPos.x + 10,
      26,
      this.playerPos.z - 14
    );
    this.dirLight.target.position.set(
      this.playerPos.x,
      0,
      this.playerPos.z - 10
    );
    this.dirLight.target.updateMatrixWorld();

    this.updateGroundGeometry(this.playerPos.z);
    this.updateInstances(this.playerPos.z);
    this.updateTrailRibbon(this.playerPos.z);

    for (const m of this.mistPlanes) {
      if (m.position.z > this.playerPos.z + 8) {
        m.position.z -= 58;
        m.userData.baseX =
          this.getTrailCenterX(m.position.z) + (Math.random() - 0.5) * 20;
      } else if (m.position.z < this.playerPos.z - 50) {
        m.position.z += 58;
      }
      m.position.x =
        (m.userData.baseX as number) +
        Math.sin(elapsed * 0.25 + (m.userData.phase as number)) * 2.0;
      m.lookAt(this.camera.position);
    }

    const pa = this.drizzlePoints.geometry.attributes
      .position as THREE.BufferAttribute;
    for (let i = 0; i < pa.count; i++) {
      let py = pa.getY(i) - dt * 2.6;
      let pz = pa.getZ(i);
      if (py < 0) py = 12;
      if (pz > this.playerPos.z + 8) pz -= 44;
      if (pz < this.playerPos.z - 36) pz += 44;
      pa.setY(i, py);
      pa.setZ(i, pz);
    }
    this.drizzlePoints.position.x = this.playerPos.x;
    pa.needsUpdate = true;

    const ma = this.motePoints.geometry.attributes
      .position as THREE.BufferAttribute;
    for (let i = 0; i < ma.count; i++) {
      let mx = ma.getX(i);
      let my = ma.getY(i);
      let mz = ma.getZ(i);
      mx += Math.sin(elapsed * 0.4 + i) * dt * 0.06;
      my += Math.cos(elapsed * 0.3 + i * 1.7) * dt * 0.04;
      mz += Math.cos(elapsed * 0.35 + i * 0.9) * dt * 0.05;
      if (my < 0.3) my = 7;
      if (my > 8) my = 0.5;
      ma.setXYZ(i, mx, my, mz);
    }
    this.motePoints.position.x = this.playerPos.x;
    ma.needsUpdate = true;

    if (this.godRaysPass) {
      _sunWorld.set(this.playerPos.x + 10, 26, this.playerPos.z - 14);
      _sunWorld.project(this.camera);
      const visibility = THREE.MathUtils.smoothstep(-_sunWorld.z, -1.1, -0.8);
      this.godRaysPass.uniforms.uExposure.value = 0.28 * visibility;
      (
        this.godRaysPass.uniforms.uSunScreenPos.value as THREE.Vector2
      ).set(_sunWorld.x * 0.5 + 0.5, _sunWorld.y * 0.5 + 0.5);
    }

    if (this.grainPass) {
      this.grainPass.uniforms.uTime.value = elapsed;
    }

    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    for (const unsub of this.cleanupListeners) {
      unsub();
    }
    this.cleanupListeners = [];

    for (const res of this.disposableResources) {
      res.dispose();
    }
    this.disposableResources = [];

    if (this.composer) {
      this.composer.renderTarget1.dispose();
      this.composer.renderTarget2.dispose();
      this.composer.dispose();
      this.composer = null;
    }

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
  }
}
