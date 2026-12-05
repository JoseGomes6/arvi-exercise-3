// Headsets draw the scene twice, so hundreds of separate objects are too many.
// "merge-static" joins the meshes below an entity that never change on their own into a few big
// ones. The HTML stays as it is: the originals are only hidden once their copies exist.
//
// Left alone: anything animated, clickable or switched by the power button, anything inside the
// camera rig or the teleport aim, and anything below another "merge-static" (it merges itself,
// so it can still move or be hidden as a whole).
AFRAME.registerComponent('merge-static', {
  init() {
    this.waited = 0;
    this.done = false;
    this.pulsing = [];
  },

  // true if the mesh of this entity can be merged into this one
  accepts(el) {
    for (let node = el; node && node !== this.el; node = node.parentEl) {
      if (node.components['merge-static']) return false;
      if (['rig', 'dots', 'marker', 'aim-label', 'view-pad'].includes(node.id)) return false;
      if (['clickable', 'on-power'].some((c) => node.classList.contains(c))) return false;
      if (node.components['ui-button']) return false;
      if (Object.keys(node.components).some((n) => n.startsWith('animation'))) return false;
      if (!node.object3D.visible) return false;
    }
    return true;
  },

  candidates() {
    const list = [];
    for (const el of this.el.querySelectorAll('*')) {
      if (!el.isEntity || el.tagName === 'A-SKY' || !el.object3D) continue;
      const mesh = el.getObject3D('mesh');
      if (!mesh || !mesh.isMesh || !this.accepts(el)) continue;
      const m = mesh.material;
      if (!m.visible || Array.isArray(m) || !(m.isMeshStandardMaterial || m.isMeshBasicMaterial)) continue;
      const rim = el.getAttribute('mixin') === 'rim';
      if (!rim && m.transparent && m.blending !== AFRAME.THREE.AdditiveBlending) continue;
      if (m.map && m.map.isVideoTexture) continue;
      list.push({ el, mesh, rim });
    }
    return list;
  },

  // textures are applied asynchronously: merging before that would lose them
  ready(list) {
    return list.every(({ el, mesh }) => {
      const material = el.getAttribute('material');
      if (!material) return true;
      return (!material.src || !!mesh.material.map) && (!material.normalMap || !!mesh.material.normalMap);
    });
  },

  merge(list) {
    const THREE = AFRAME.THREE;
    const groups = new Map();
    this.el.object3D.updateWorldMatrix(true, true);
    const toLocal = new THREE.Matrix4().copy(this.el.object3D.matrixWorld).invert();

    for (const { mesh, rim } of list) {
      const m = mesh.material;
      const lit = m.isMeshStandardMaterial;
      const key = [
        rim, lit, !!m.envMap, m.map ? m.map.source.uuid : '', m.normalMap ? m.normalMap.source.uuid : '',
        m.side, !!m.flatShading, m.blending, m.alphaTest, m.transparent, m.opacity.toFixed(2), m.fog, m.depthWrite,
        lit ? [m.emissive.getHex(), m.roughness, m.metalness].join() : '',
      ].join('|');
      if (!groups.has(key)) groups.set(key, { rim, source: m, parts: [] });

      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toLocal, mesh.matrixWorld));
      const count = geometry.attributes.position.count;
      const uv = new Float32Array(count * 2);
      const color = new Float32Array(count * 3);
      const old = geometry.attributes.uv;
      // photographs with a size in metres (data-tile) are laid out by position: never stretched
      const tile = m.map && m.map.image && m.map.image.dataset && +m.map.image.dataset.tile;
      if (tile) this.project(geometry.attributes.position, uv, tile);
      for (let i = 0; i < count; i++) {
        if (old && !tile) {
          // the texture repetition of each object is written into its coordinates
          uv[i * 2] = old.getX(i) * (m.map ? m.map.repeat.x : 1) + (m.map ? m.map.offset.x : 0);
          uv[i * 2 + 1] = old.getY(i) * (m.map ? m.map.repeat.y : 1) + (m.map ? m.map.offset.y : 0);
        }
        color.set([m.color.r, m.color.g, m.color.b], i * 3);
      }
      groups.get(key).parts.push({ position: geometry.attributes.position.array, normal: geometry.attributes.normal.array, uv, color });
      mesh.visible = false;
    }

    for (const { rim, source, parts } of groups.values()) {
      const geometry = new THREE.BufferGeometry();
      for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) {
        const array = new Float32Array(parts.reduce((n, p) => n + p[name].length, 0));
        let at = 0;
        for (const p of parts) {
          array.set(p[name], at);
          at += p[name].length;
        }
        geometry.setAttribute(name, new THREE.BufferAttribute(array, size));
      }

      const copy = (texture) => {
        if (!texture) return null;
        const t = texture.clone();
        t.repeat.set(1, 1);
        t.offset.set(0, 0);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 4;
        t.needsUpdate = true;
        return t;
      };
      const material = source.clone();
      material.map = copy(source.map);
      if (source.isMeshStandardMaterial) material.normalMap = copy(source.normalMap);
      material.vertexColors = true;
      material.color.set(0xffffff);
      if (rim) {
        material.transparent = true;
        this.pulsing.push(material);
      }
      const merged = new THREE.Mesh(geometry, material);
      merged.name = 'merged';
      merged.castShadow = merged.receiveShadow = !!source.isMeshStandardMaterial;
      this.el.object3D.add(merged);
    }
  },

  // texture coordinates from the position of each triangle, on the plane it faces most
  project(position, uv, tile) {
    const THREE = AFRAME.THREE;
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const normal = new THREE.Vector3();
    const edge = new THREE.Vector3();
    for (let i = 0; i < position.count; i += 3) {
      v.forEach((p, k) => p.fromBufferAttribute(position, i + k));
      normal.subVectors(v[2], v[1]).cross(edge.subVectors(v[0], v[1]));
      const x = Math.abs(normal.x);
      const y = Math.abs(normal.y);
      const z = Math.abs(normal.z);
      v.forEach((p, k) => {
        let s = p.x * Math.sign(normal.z || 1);
        let t = p.y;
        if (y >= x && y >= z) {
          s = p.x;
          t = -p.z * Math.sign(normal.y);
        } else if (x >= z) s = -p.z * Math.sign(normal.x);
        uv[(i + k) * 2] = s / tile;
        uv[(i + k) * 2 + 1] = t / tile;
      });
    }
  },

  tick(time) {
    // the green edges of the landing surfaces keep pulsing
    for (const material of this.pulsing) material.opacity = 0.725 + 0.275 * Math.sin(time / 290);
    if (this.done || !this.el.sceneEl.hasLoaded) return;
    // wait for the teleport rules to have read the boxes, and for the textures
    const locomotion = this.el.sceneEl.components.locomotion;
    if (!locomotion || !locomotion.ready) return;
    const list = this.candidates();
    if (!this.ready(list) && ++this.waited < 600) return;
    this.merge(list);
    this.done = true;
  },
});
