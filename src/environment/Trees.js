import { WORLD_SETTINGS } from '../config/settings.js';
import {
  createFirTreeVariant,
  createSideSilhouetteGeometry,
  createSimplifiedOuterTreeVariant,
  FIR_ARCHETYPES,
  OUTER_FIR_ARCHETYPES
} from './FirBuilder.js';
import { getTerrainHeight } from './Terrain.js';
import { getTrailCenterX } from './Trails.js';

const THREE = window.THREE;

export class Trees {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;
    this.chunkLength = WORLD_SETTINGS.chunkLength;
    this.treesPerChunk = WORLD_SETTINGS.treesPerChunk;
    this.outerTreesPerChunk = WORLD_SETTINGS.outerTreesPerChunk;
    this.sideSilhouettesPerSide = WORLD_SETTINGS.sideSilhouettesPerSide;
    this.logsPerChunk = WORLD_SETTINGS.logsPerChunk;

    this.variantPools = [];
    this.outerVariantPools = [];
    this.leftSilhouetteMesh = null;
    this.rightSilhouetteMesh = null;
    this.canopyRibbons = [];
    this.lastCanopySnappedZ = null;
    this.windUniforms = [];
    this.logInstanced = null;
    this.treeItems = [];
    this.outerTreeItems = [];
    this.leftSilhouettes = [];
    this.rightSilhouettes = [];
    this.logItems = [];
    this._dummy = new THREE.Object3D();
  }

  injectCanopyWind(material) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      shader.uniforms.uWindDir = { value: new THREE.Vector2(0.7, 0.3) };
      this.windUniforms.push(shader.uniforms);

      shader.vertexShader = `
        uniform float uTime;
        uniform vec2 uWindDir;
      ` + shader.vertexShader;

      shader.vertexShader = shader.vertexShader.replace(
        `#include <begin_vertex>`,
        `
        #include <begin_vertex>
        float tipMask = clamp((length(position.xz) - 0.35) / 2.8, 0.0, 1.0);
        float hMask = clamp(position.y / 22.0, 0.15, 1.0);
        #ifdef USE_INSTANCING
          vec2 worldXZ = (instanceMatrix * vec4(position, 1.0)).xz;
        #else
          vec2 worldXZ = position.xz;
        #endif
        float wt = uTime * 0.65;
        float sway = sin(dot(worldXZ, uWindDir) * 0.45 + wt) * 0.65
                   + sin(dot(worldXZ, uWindDir * 1.9) + wt * 1.6) * 0.25;
        float amp = tipMask * tipMask * hMask * 0.12;
        transformed.x += uWindDir.x * sway * amp;
        transformed.z += uWindDir.y * sway * amp;
        transformed.y -= abs(sway) * amp * 0.14;
        `
      );
    };
  }

  build() {
    const g = this.textures;
    g['bark-map'].repeat.set(1.5, 4);
    g['bark-nor'].repeat.set(1.5, 4);
    g['bark-rough'].repeat.set(1.5, 4);

    const barkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      normalMap: g['bark-nor'],
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: g['bark-rough'],
      roughness: 0.95,
      metalness: 0.0,
      color: 0xe6ddd4
    });

    const foliageMat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.02,
      vertexColors: true,
      color: 0xdbe6dc
    });
    this.injectCanopyWind(foliageMat);

    const foliageDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      alphaMap: g['fir-alpha'],
      alphaTest: 0.36
    });
    this.injectCanopyWind(foliageDepthMat);

    const variantCount = FIR_ARCHETYPES.length;
    const maxPerVariant = Math.ceil(this.treesPerChunk / variantCount) + 4;
    this.variantPools = [];

    for (let v = 0; v < variantCount; v++) {
      const { woodGeo, foliageGeo } = createFirTreeVariant(FIR_ARCHETYPES[v]);
      woodGeo.computeBoundingSphere();
      foliageGeo.computeBoundingSphere();

      const woodMesh = new THREE.InstancedMesh(woodGeo, barkMat, maxPerVariant);
      woodMesh.castShadow = true;
      woodMesh.receiveShadow = true;
      woodMesh.count = 0;

      const foliageMesh = new THREE.InstancedMesh(foliageGeo, foliageMat, maxPerVariant);
      foliageMesh.castShadow = true;
      foliageMesh.receiveShadow = true;
      foliageMesh.customDepthMaterial = foliageDepthMat;
      foliageMesh.count = 0;

      this.scene.add(woodMesh, foliageMesh);
      this.variantPools.push({
        woodMesh,
        foliageMesh,
        max: maxPerVariant,
        activeCount: 0
      });
    }

    const outerBarkMat = new THREE.MeshStandardMaterial({
      map: g['bark-map'],
      roughness: 0.98,
      metalness: 0.0,
      color: 0x9c968e
    });

    const outerFoliageMat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.0,
      vertexColors: true,
      color: 0x9aaea0
    });

    const outerVariantCount = OUTER_FIR_ARCHETYPES.length;
    const maxPerOuter = Math.ceil(this.outerTreesPerChunk / outerVariantCount) + 4;
    this.outerVariantPools = [];

    for (let v = 0; v < outerVariantCount; v++) {
      const { woodGeo, foliageGeo } = createSimplifiedOuterTreeVariant(OUTER_FIR_ARCHETYPES[v]);
      woodGeo.computeBoundingSphere();
      foliageGeo.computeBoundingSphere();

      const woodMesh = new THREE.InstancedMesh(woodGeo, outerBarkMat, maxPerOuter);
      woodMesh.castShadow = false;
      woodMesh.receiveShadow = false;
      woodMesh.count = 0;

      const foliageMesh = new THREE.InstancedMesh(foliageGeo, outerFoliageMat, maxPerOuter);
      foliageMesh.castShadow = false;
      foliageMesh.receiveShadow = false;
      foliageMesh.count = 0;

      this.scene.add(woodMesh, foliageMesh);
      this.outerVariantPools.push({
        woodMesh,
        foliageMesh,
        max: maxPerOuter,
        activeCount: 0
      });
    }

    const silhouetteMat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.94,
      metalness: 0.0,
      vertexColors: true,
      color: 0x6b7c74
    });

    const leftSilGeo = createSideSilhouetteGeometry();
    const rightSilGeo = leftSilGeo.clone();
    leftSilGeo.computeBoundingSphere();
    rightSilGeo.computeBoundingSphere();

    this.leftSilhouetteMesh = new THREE.InstancedMesh(leftSilGeo, silhouetteMat, this.sideSilhouettesPerSide);
    this.leftSilhouetteMesh.castShadow = false;
    this.leftSilhouetteMesh.receiveShadow = false;
    this.leftSilhouetteMesh.count = 0;

    this.rightSilhouetteMesh = new THREE.InstancedMesh(rightSilGeo, silhouetteMat, this.sideSilhouettesPerSide);
    this.rightSilhouetteMesh.castShadow = false;
    this.rightSilhouetteMesh.receiveShadow = false;
    this.rightSilhouetteMesh.count = 0;

    this.scene.add(this.leftSilhouetteMesh, this.rightSilhouetteMesh);

    const logGeo = new THREE.CylinderGeometry(0.18, 0.26, 4.6, 8);
    logGeo.rotateZ(Math.PI / 2);
    logGeo.computeBoundingSphere();
    this.logInstanced = new THREE.InstancedMesh(logGeo, barkMat, this.logsPerChunk);
    this.logInstanced.castShadow = true;
    this.logInstanced.receiveShadow = true;
    this.scene.add(this.logInstanced);

    this.treeItems = [];
    const color = new THREE.Color();
    for (let i = 0; i < this.treesPerChunk; i++) {
      const z = -WORLD_SETTINGS.frontExtent + (i / this.treesPerChunk) * this.chunkLength;
      const trailX = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      const offset = 2.0 + Math.pow(Math.random(), 0.85) * 22;
      color.setHSL(
        0.28 + Math.random() * 0.08,
        0.16 + Math.random() * 0.14,
        0.72 + Math.random() * 0.24
      );
      this.treeItems.push({
        x: trailX + side * offset,
        z,
        scale: 0.78 + Math.random() * 0.52,
        scaleYFactor: 0.94 + Math.random() * 0.14,
        rotY: Math.random() * Math.PI * 2,
        variantIndex: i % variantCount,
        color: color.clone()
      });
    }

    this.outerTreeItems = [];
    for (let i = 0; i < this.outerTreesPerChunk; i++) {
      const z = -WORLD_SETTINGS.outerFrontExtent + (i / this.outerTreesPerChunk) * WORLD_SETTINGS.outerChunkLength;
      const trailX = getTrailCenterX(z);
      const side = i % 2 === 0 ? 1 : -1;
      const offset = 23.5 + Math.random() * 19.5;
      color.setHSL(
        0.3 + Math.random() * 0.08,
        0.14 + Math.random() * 0.12,
        0.52 + Math.random() * 0.2
      );
      this.outerTreeItems.push({
        x: trailX + side * offset,
        z,
        side,
        offset,
        scale: 0.85 + Math.random() * 0.55,
        scaleYFactor: 0.9 + Math.random() * 0.22,
        rotY: Math.random() * Math.PI * 2,
        variantIndex: i % outerVariantCount,
        color: color.clone()
      });
    }

    const createSilhouetteList = (sideSign) => {
      const list = [];
      for (let i = 0; i < this.sideSilhouettesPerSide; i++) {
        const z = -WORLD_SETTINGS.silhouetteFrontExtent
                + (i / this.sideSilhouettesPerSide) * WORLD_SETTINGS.silhouetteChunkLength
                + (Math.random() - 0.5) * 1.6;
        const depthBand = i % 2 === 0 ? (40.5 + Math.random() * 7.5) : (48.0 + Math.random() * 10.5);
        color.setHSL(
          0.32 + Math.random() * 0.08,
          0.12 + Math.random() * 0.1,
          0.42 + Math.random() * 0.18
        );
        list.push({
          x: getTrailCenterX(z) + sideSign * depthBand,
          z,
          side: sideSign,
          offset: depthBand,
          scaleXZ: 0.85 + Math.random() * 0.6,
          scaleY: 0.85 + Math.random() * 0.55,
          rotY: Math.random() * Math.PI * 2,
          color: color.clone()
        });
      }
      return list;
    };
    this.leftSilhouettes = createSilhouetteList(-1);
    this.rightSilhouettes = createSilhouetteList(1);

    this.logItems = [];
    for (let i = 0; i < this.logsPerChunk; i++) {
      const z = -WORLD_SETTINGS.frontExtent + Math.random() * this.chunkLength;
      const tx = getTrailCenterX(z);
      const side = Math.random() > 0.5 ? 1 : -1;
      this.logItems.push({
        x: tx + side * (1.8 + Math.random() * 18),
        z,
        scale: 0.65 + Math.random() * 0.7,
        rotY: Math.random() * Math.PI
      });
    }

    this.buildOverheadCanopy();
  }

  buildOverheadCanopy() {
    const g = this.textures;
    const canopyMat = new THREE.MeshStandardMaterial({
      map: g['fir-map'],
      alphaMap: g['fir-alpha'],
      alphaTest: 0.40,
      side: THREE.DoubleSide,
      roughness: 0.90,
      metalness: 0.0,
      vertexColors: true,
      color: 0x8ea396
    });

    const length = 112;
    const segsZ = 56;
    const configs = [
      {
        name: 'leftFlank',
        mode: 'flank',
        side: -1,
        yBase: 24.0,
        segsX: 8,
        uvOffX: 0.13,
        uvOffZ: 0.37,
        highOnly: false
      },
      {
        name: 'rightFlank',
        mode: 'flank',
        side: 1,
        yBase: 24.8,
        segsX: 8,
        uvOffX: 0.61,
        uvOffZ: 0.19,
        highOnly: false
      },
      {
        name: 'highBridge',
        mode: 'bridge',
        side: 0,
        yBase: 27.3,
        segsX: 6,
        uvOffX: 0.41,
        uvOffZ: 0.73,
        highOnly: true
      }
    ];

    this.canopyRibbons = [];
    for (const cfg of configs) {
      const geo = new THREE.PlaneGeometry(1, length, cfg.segsX, segsZ);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      const col = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
      geo.setAttribute('color', col);
      geo.computeBoundingSphere();

      const mesh = new THREE.Mesh(geo, canopyMat);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.scene.add(mesh);
      this.canopyRibbons.push({ cfg, mesh, length, segsZ });
    }

    this.lastCanopySnappedZ = null;
    this.updateOverheadCanopy(0, true, getTrailCenterX(0));
  }

  updateOverheadCanopy(playerZ, highDetail, centerTrailX) {
    if (!this.canopyRibbons.length) return;

    const snapped = Math.floor(playerZ / 2) * 2;
    const needsRebuild = this.lastCanopySnappedZ !== snapped;
    this.lastCanopySnappedZ = snapped;

    const meshZ = snapped - 8;
    const uvScale = 0.22;

    for (const ribbon of this.canopyRibbons) {
      const { cfg, mesh } = ribbon;
      mesh.visible = cfg.highOnly ? Boolean(highDetail) : true;

      if (needsRebuild) {
        mesh.position.set(0, 0, meshZ);
        const geo = mesh.geometry;
        const pos = geo.attributes.position;
        const uv = geo.attributes.uv;
        const col = geo.attributes.color;
        const colsPerRow = cfg.segsX + 1;

        for (let i = 0; i < pos.count; i++) {
          const ix = i % colsPerRow;
          const uFrac = ix / cfg.segsX;
          const lz = Math.round(pos.getZ(i));
          const wz = meshZ + lz;
          const trailX = getTrailCenterX(wz);

          let wx;
          let wy;
          let shade;

          if (cfg.mode === 'flank') {
            const innerWave = cfg.side < 0
              ? (Math.sin(wz * 0.11 + 0.7) * 3.1 + Math.cos(wz * 0.23 + 1.4) * 1.6)
              : (Math.sin(wz * 0.13 + 2.5) * 3.2 + Math.cos(wz * 0.21 + 0.3) * 1.7);
            const outerWave = cfg.side < 0
              ? Math.sin(wz * 0.07 + 0.5) * 3.5
              : Math.cos(wz * 0.08 + 1.8) * 3.5;

            if (cfg.side < 0) {
              const innerX = -4.2 + innerWave * 0.85;
              const outerX = -35.0 - outerWave;
              wx = trailX + THREE.MathUtils.lerp(outerX, innerX, uFrac);
              const dome = Math.sin(uFrac * Math.PI * 0.78) * 1.6;
              wy = cfg.yBase + dome - uFrac * 0.9 + Math.sin(wz * 0.17 + uFrac * 3.1) * 0.8;
              shade = THREE.MathUtils.lerp(0.46, 0.82, Math.pow(uFrac, 1.4));
            } else {
              const innerX = 3.8 + innerWave * 0.85;
              const outerX = 35.0 + outerWave;
              wx = trailX + THREE.MathUtils.lerp(innerX, outerX, uFrac);
              const dome = Math.sin((1 - uFrac) * Math.PI * 0.78) * 1.6;
              wy = cfg.yBase + dome - (1 - uFrac) * 0.9 + Math.cos(wz * 0.16 + uFrac * 2.9) * 0.8;
              shade = THREE.MathUtils.lerp(0.82, 0.46, Math.pow(uFrac, 0.7));
            }
          } else {
            const centerOff = Math.sin(wz * 0.085 + 1.1) * 10.5 + Math.cos(wz * 0.19 + 2.7) * 4.2;
            const halfSpan = 5.4 + Math.sin(wz * 0.14 + 0.4) * 2.1;
            const spanT = (uFrac - 0.5) * 2.0;
            wx = trailX + centerOff + spanT * halfSpan;
            const arch = 1.0 - spanT * spanT;
            wy = cfg.yBase + arch * 1.25 + Math.sin(wz * 0.15 + uFrac * 2.4) * 0.75;
            shade = 0.54 + (1.0 - arch) * 0.24 + Math.sin(wz * 0.12) * 0.05;
          }

          pos.setXYZ(i, wx, wy, lz);
          uv.setXY(
            i,
            wx * uvScale + wz * 0.04 + cfg.uvOffX,
            wz * uvScale - wx * 0.03 + cfg.uvOffZ
          );
          col.setXYZ(i, shade * 0.90, shade * 1.0, shade * 0.94);
        }

        pos.needsUpdate = true;
        uv.needsUpdate = true;
        col.needsUpdate = true;
        geo.computeVertexNormals();
      }

      this.updateBounds(mesh, centerTrailX, 25.5, playerZ, 76);
    }
  }

  updateBounds(mesh, x, y, z, radius) {
    const bs = mesh.geometry.boundingSphere;
    if (bs) {
      bs.center.set(x, y, z);
      bs.radius = radius;
    }
  }

  updateWind(elapsed) {
    for (const u of this.windUniforms) {
      u.uTime.value = elapsed;
    }
  }

  updateTrees(playerZ, highDetail) {
    const d = this._dummy;
    const front = playerZ - WORLD_SETTINGS.frontExtent;
    const back = playerZ + WORLD_SETTINGS.backExtent;
    const tLimit = highDetail ? this.treesPerChunk : Math.floor(this.treesPerChunk * 0.7);

    for (const pool of this.variantPools) {
      pool.activeCount = 0;
    }

    const centerTrailX = getTrailCenterX(playerZ);

    for (let i = 0; i < tLimit; i++) {
      const it = this.treeItems[i];
      if (it.z > back || it.z < front) {
        const prevTrailX = getTrailCenterX(it.z);
        while (it.z > back) it.z -= this.chunkLength;
        while (it.z < front) it.z += this.chunkLength;
        const tx = getTrailCenterX(it.z);
        const side = it.x >= prevTrailX ? 1 : -1;
        it.x = tx + side * (2.0 + Math.pow(Math.random(), 0.85) * 22);
      }

      const pool = this.variantPools[it.variantIndex];
      if (!pool || pool.activeCount >= pool.max) continue;

      const y = getTerrainHeight(it.x, it.z) - 0.18;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.set(it.scale, it.scale * it.scaleYFactor, it.scale);
      d.updateMatrix();

      const slot = pool.activeCount++;
      pool.woodMesh.setMatrixAt(slot, d.matrix);
      pool.foliageMesh.setMatrixAt(slot, d.matrix);
      pool.foliageMesh.setColorAt(slot, it.color);
    }

    for (const pool of this.variantPools) {
      pool.woodMesh.count = pool.activeCount;
      pool.foliageMesh.count = pool.activeCount;
      pool.woodMesh.instanceMatrix.needsUpdate = true;
      pool.foliageMesh.instanceMatrix.needsUpdate = true;
      if (pool.foliageMesh.instanceColor) {
        pool.foliageMesh.instanceColor.needsUpdate = true;
      }
      this.updateBounds(pool.woodMesh, centerTrailX, 13, playerZ, 70);
      this.updateBounds(pool.foliageMesh, centerTrailX, 14, playerZ, 72);
    }

    this.updateOuterTrees(playerZ, highDetail, centerTrailX);
    this.updateSideSilhouettes(playerZ, highDetail, centerTrailX);
    this.updateOverheadCanopy(playerZ, highDetail, centerTrailX);

    return tLimit;
  }

  updateOuterTrees(playerZ, highDetail, centerTrailX) {
    const d = this._dummy;
    const front = playerZ - WORLD_SETTINGS.outerFrontExtent;
    const back = playerZ + WORLD_SETTINGS.outerBackExtent;
    const span = WORLD_SETTINGS.outerChunkLength;
    const limit = highDetail ? this.outerTreesPerChunk : Math.floor(this.outerTreesPerChunk * 0.65);

    for (const pool of this.outerVariantPools) {
      pool.activeCount = 0;
    }

    for (let i = 0; i < limit; i++) {
      const it = this.outerTreeItems[i];
      if (it.z > back || it.z < front) {
        while (it.z > back) it.z -= span;
        while (it.z < front) it.z += span;
        it.offset = 23.5 + Math.random() * 19.5;
        it.x = getTrailCenterX(it.z) + it.side * it.offset;
      }

      const pool = this.outerVariantPools[it.variantIndex];
      if (!pool || pool.activeCount >= pool.max) continue;

      const y = getTerrainHeight(it.x, it.z) - 0.25;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0, it.rotY, 0);
      d.scale.set(it.scale, it.scale * it.scaleYFactor, it.scale);
      d.updateMatrix();

      const slot = pool.activeCount++;
      pool.woodMesh.setMatrixAt(slot, d.matrix);
      pool.foliageMesh.setMatrixAt(slot, d.matrix);
      pool.foliageMesh.setColorAt(slot, it.color);
    }

    for (const pool of this.outerVariantPools) {
      pool.woodMesh.count = pool.activeCount;
      pool.foliageMesh.count = pool.activeCount;
      pool.woodMesh.instanceMatrix.needsUpdate = true;
      pool.foliageMesh.instanceMatrix.needsUpdate = true;
      if (pool.foliageMesh.instanceColor) {
        pool.foliageMesh.instanceColor.needsUpdate = true;
      }
      this.updateBounds(pool.woodMesh, centerTrailX, 13, playerZ, 84);
      this.updateBounds(pool.foliageMesh, centerTrailX, 14, playerZ, 86);
    }
  }

  updateSideSilhouettes(playerZ, highDetail, centerTrailX) {
    const d = this._dummy;
    const front = playerZ - WORLD_SETTINGS.silhouetteFrontExtent;
    const back = playerZ + WORLD_SETTINGS.silhouetteBackExtent;
    const span = WORLD_SETTINGS.silhouetteChunkLength;
    const limit = highDetail ? this.sideSilhouettesPerSide : Math.floor(this.sideSilhouettesPerSide * 0.65);

    const updateSide = (items, mesh, sideSign) => {
      mesh.count = limit;
      for (let i = 0; i < limit; i++) {
        const it = items[i];
        if (it.z > back || it.z < front) {
          while (it.z > back) it.z -= span;
          while (it.z < front) it.z += span;
          it.offset = i % 2 === 0 ? (40.5 + Math.random() * 7.5) : (48.0 + Math.random() * 10.5);
          it.x = getTrailCenterX(it.z) + it.side * it.offset;
        }
        const y = getTerrainHeight(it.x, it.z) - 0.8;
        d.position.set(it.x, y, it.z);
        d.rotation.set(0, it.rotY, 0);
        d.scale.set(it.scaleXZ, it.scaleY, it.scaleXZ);
        d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
        mesh.setColorAt(i, it.color);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.updateBounds(mesh, centerTrailX + sideSign * 49, 13, playerZ, 78);
    };

    updateSide(this.leftSilhouettes, this.leftSilhouetteMesh, -1);
    updateSide(this.rightSilhouettes, this.rightSilhouetteMesh, 1);
  }

  updateLogs(playerZ) {
    const d = this._dummy;
    const front = playerZ - WORLD_SETTINGS.frontExtent;
    const back = playerZ + WORLD_SETTINGS.backExtent;

    this.logInstanced.count = this.logsPerChunk;

    for (let i = 0; i < this.logsPerChunk; i++) {
      const it = this.logItems[i];
      if (it.z > back || it.z < front) {
        while (it.z > back) it.z -= this.chunkLength;
        while (it.z < front) it.z += this.chunkLength;
        const tx = getTrailCenterX(it.z);
        const side = Math.random() > 0.5 ? 1 : -1;
        it.x = tx + side * (1.8 + Math.random() * 18);
      }
      const y = getTerrainHeight(it.x, it.z) + 0.1;
      d.position.set(it.x, y, it.z);
      d.rotation.set(0.05, it.rotY, 0.04);
      d.scale.setScalar(it.scale);
      d.updateMatrix();
      this.logInstanced.setMatrixAt(i, d.matrix);
    }

    this.updateBounds(this.logInstanced, getTrailCenterX(playerZ), 1, playerZ, 58);
    this.logInstanced.instanceMatrix.needsUpdate = true;
  }
}
