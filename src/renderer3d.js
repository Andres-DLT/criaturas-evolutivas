/**
 * Visor 3D en Three.js (estética editorial / instrumento científico) para el Laboratorio 3D (Modo 6).
 * Consume `window.THREE` (local `vendor/three.min.js`, sin dependencias CDN).
 * Soporta órbita interactiva con ratón/táctil, zoom con rueda, seguimiento suave de cámara,
 * temas Claro/Oscuro sincronizados, estela 3D del centro de masa e indicador visual de empuje lateral Z.
 */

export class Scene3DViewer {
  constructor(containerEl) {
    this.container = containerEl;
    this.dark = false;
    this.yaw = -0.68;
    this.pitch = 0.42;
    this.dist = 6.2;
    this.autoFollow = true;
    this.targetX = 0;
    this.targetZ = 0;

    this.nodeMeshes = [];
    this.linkMeshes = [];
    this.trailLine = null;
    this.pushArrow = null;
    this._lastSig = '';

    const THREE = typeof window !== 'undefined' ? window.THREE : null;
    if (!THREE || !containerEl) {
      this.ready = false;
      return;
    }

    this.THREE = THREE;
    this.scene = new THREE.Scene();

    const w = Math.max(320, containerEl.clientWidth || 720);
    const h = Math.max(260, containerEl.clientHeight || 420);
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 140);

    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch {
      this.ready = false;
      return;
    }

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    containerEl.innerHTML = '';
    containerEl.appendChild(this.renderer.domElement);

    // Iluminación de estudio limpia
    this.hemiLight = new THREE.HemisphereLight(0xfffdf8, 0xc9c2b4, 0.85);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfffaf0, 0.95);
    this.dirLight.position.set(8, 15, 9);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.width = 1024;
    this.dirLight.shadow.mapSize.height = 1024;
    this.dirLight.shadow.camera.near = 1;
    this.dirLight.shadow.camera.far = 45;
    const d = 10;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    // Pista 3D con plano receptor de sombras, cuadrícula móvil y corredor lateral Z
    this.groundMat = new THREE.MeshStandardMaterial({ color: 0xe9e4d9, roughness: 0.92, metalness: 0.0 });
    this.groundPlane = new THREE.Mesh(new THREE.PlaneGeometry(160, 48), this.groundMat);
    this.groundPlane.rotation.x = -Math.PI / 2;
    this.groundPlane.receiveShadow = true;
    this.scene.add(this.groundPlane);

    this.gridGroup = new THREE.Group();
    this.scene.add(this.gridGroup);
    this._buildFloorMarkings();

    // Grupo dinámico de la criatura 3D
    this.creatureGroup = new THREE.Group();
    this.scene.add(this.creatureGroup);

    // Geometrías compartidas reutilizables
    this._sphereGeo = new THREE.SphereGeometry(1, 20, 16);
    this._cylGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1);
    this._upVec = new THREE.Vector3(0, 1, 0);
    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
    this._tmpDir = new THREE.Vector3();
    this._tmpMid = new THREE.Vector3();

    // Estela 3D del centro de masa
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(140 * 3), 3));
    this.trailMat = new THREE.LineBasicMaterial({ color: 0x1a7f76, transparent: true, opacity: 0.85 });
    this.trailLine = new THREE.Line(trailGeo, this.trailMat);
    this.trailLine.frustumCulled = false;
    this.scene.add(this.trailLine);

    // Flecha de perturbación lateral Z (visible al pulsar "Empuje lateral Z")
    this.pushArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 1.2, 0),
      1.6,
      0xc84b28,
      0.42,
      0.24,
    );
    this.pushArrow.visible = false;
    this.scene.add(this.pushArrow);

    this._bindPointerControls();
    this.setTheme(false);
    this.ready = true;
  }

  _makeFloorTexture(dark) {
    const THREE = this.THREE;
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = dark ? '#22201d' : '#ebe5d8';
    ctx.fillRect(0, 0, size, size);

    // Subdivisión fina cada 1 m (4×4 dentro de un bloque de 4 m)
    ctx.strokeStyle = dark ? 'rgba(236,231,220,0.10)' : 'rgba(23,21,17,0.09)';
    ctx.lineWidth = 2;
    const step = size / 4;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(i * step, 0);
      ctx.lineTo(i * step, size);
      ctx.moveTo(0, i * step);
      ctx.lineTo(size, i * step);
      ctx.stroke();
    }

    // Línea principal cada 4 m
    ctx.strokeStyle = dark ? 'rgba(236,231,220,0.22)' : 'rgba(23,21,17,0.19)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, size - 3, size - 3);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(40, 12); // 160m / 4m = 40, 48m / 4m = 12
    tex.anisotropy = Math.min(8, this.renderer?.capabilities?.getMaxAnisotropy?.() || 4);
    tex.needsUpdate = true;
    return tex;
  }

  _buildFloorMarkings() {
    const THREE = this.THREE;
    while (this.gridGroup.children.length) {
      const ch = this.gridGroup.children[0];
      this.gridGroup.remove(ch);
      ch.geometry?.dispose?.();
      if (Array.isArray(ch.material)) ch.material.forEach((m) => m.dispose?.());
      else ch.material?.dispose?.();
    }

    const accentCol = this.dark ? 0xe66e46 : 0xc84b28;
    const laneCol = this.dark ? 0x45b0a5 : 0x1a7f76;

    // Bandas planas reales sobre el suelo (línea central X + corredor lateral Z = ±1.6 m)
    const centerStrip = new THREE.Mesh(
      new THREE.BoxGeometry(140, 0.008, 0.055),
      new THREE.MeshBasicMaterial({ color: accentCol, transparent: true, opacity: 0.72 }),
    );
    centerStrip.position.set(50, 0.005, 0);
    this.gridGroup.add(centerStrip);

    const laneGeo = new THREE.BoxGeometry(140, 0.008, 0.075);
    const laneMat = new THREE.MeshBasicMaterial({ color: laneCol, transparent: true, opacity: 0.78 });
    for (const zPos of [-1.6, 1.6]) {
      const rail = new THREE.Mesh(laneGeo, laneMat);
      rail.position.set(50, 0.005, zPos);
      this.gridGroup.add(rail);
    }

    // Marcas transversales cada 5 metros + balizas verticales laterales
    const tickGeo = new THREE.BoxGeometry(0.06, 0.008, 3.2);
    const tickMat = new THREE.MeshBasicMaterial({
      color: this.dark ? 0x6b6459 : 0x99907f,
      transparent: true,
      opacity: 0.65,
    });
    const postGeo = new THREE.BoxGeometry(0.08, 0.55, 0.08);
    const postMat = new THREE.MeshStandardMaterial({ color: accentCol, roughness: 0.6 });
    for (let x = 0; x <= 60; x += 5) {
      const tick = new THREE.Mesh(tickGeo, tickMat);
      tick.position.set(x, 0.004, 0);
      const pL = new THREE.Mesh(postGeo, postMat);
      pL.position.set(x, 0.275, -2.0);
      pL.castShadow = true;
      const pR = new THREE.Mesh(postGeo, postMat);
      pR.position.set(x, 0.275, 2.0);
      pR.castShadow = true;
      this.gridGroup.add(tick, pL, pR);
    }
  }

  _bindPointerControls() {
    const dom = this.renderer.domElement;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    dom.addEventListener('pointerdown', (e) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      dom.setPointerCapture?.(e.pointerId);
    });
    dom.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      this.yaw -= dx * 0.007;
      this.pitch = Math.max(0.12, Math.min(1.38, this.pitch + dy * 0.006));
    });
    const endDrag = () => {
      dragging = false;
    };
    dom.addEventListener('pointerup', endDrag);
    dom.addEventListener('pointercancel', endDrag);

    dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.dist = Math.max(3.2, Math.min(15.0, this.dist + e.deltaY * 0.004));
      },
      { passive: false },
    );
  }

  setTheme(dark) {
    this.dark = Boolean(dark);
    if (!this.scene) return;
    const THREE = this.THREE;
    const bg = this.dark ? 0x181715 : 0xf4f0e8;
    this.scene.background = new THREE.Color(bg);
    this.scene.fog = new THREE.Fog(bg, 18, 56);
    if (this.groundMat.map) this.groundMat.map.dispose();
    this.groundMat.color.setHex(0xffffff);
    this.groundMat.map = this._makeFloorTexture(this.dark);
    this.groundMat.needsUpdate = true;
    this.hemiLight.color.setHex(this.dark ? 0xf2ebe0 : 0xfffdf8);
    this.hemiLight.groundColor.setHex(this.dark ? 0x2a2723 : 0xc7bfb0);
    this.trailMat.color.setHex(this.dark ? 0x4db6ac : 0x1a7f76);
    this._buildFloorMarkings();
  }

  resetCamera() {
    this.yaw = -0.68;
    this.pitch = 0.42;
    this.dist = 6.2;
  }

  resize() {
    if (!this.ready || !this.container) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w < 10 || h < 10) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  _syncStructure(body3d) {
    const sig = `${body3d.nodes.length}:${body3d.links.length}`;
    if (sig === this._lastSig) return;
    this._lastSig = sig;

    const THREE = this.THREE;
    while (this.creatureGroup.children.length) {
      const ch = this.creatureGroup.children.pop();
      ch.material?.dispose?.();
    }
    this.nodeMeshes = [];
    this.linkMeshes = [];

    for (let i = 0; i < body3d.nodes.length; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x2e2a25, roughness: 0.45, metalness: 0.12 });
      const mesh = new THREE.Mesh(this._sphereGeo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.creatureGroup.add(mesh);
      this.nodeMeshes.push(mesh);
    }

    for (let i = 0; i < body3d.links.length; i++) {
      const lk = body3d.links[i];
      const mat = new THREE.MeshStandardMaterial({
        color: lk.isMuscle ? 0xc84b28 : 0x5c5750,
        roughness: lk.isMuscle ? 0.38 : 0.65,
        metalness: lk.isMuscle ? 0.08 : 0.25,
      });
      const mesh = new THREE.Mesh(this._cylGeo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.creatureGroup.add(mesh);
      this.linkMeshes.push(mesh);
    }
  }

  render(body3d) {
    if (!this.ready || !body3d) return;
    this._syncStructure(body3d);

    const nodes = body3d.nodes;
    const links = body3d.links;

    // 1. Actualizar esferas de nodos (dorado al pisar el suelo)
    for (let i = 0; i < nodes.length; i++) {
      const pt = nodes[i];
      const mesh = this.nodeMeshes[i];
      mesh.position.set(pt.x, pt.y, pt.z);
      mesh.scale.setScalar(pt.radius);
      mesh.material.color.setHex(
        pt.grounded ? 0xd9961d : this.dark ? 0xdcd5c9 : 0x2a2723,
      );
    }

    // 2. Actualizar cilindros de huesos y músculos activos (terracota contrae / turquesa estira)
    for (let i = 0; i < links.length; i++) {
      const lk = links[i];
      const a = nodes[lk.a];
      const b = nodes[lk.b];
      const mesh = this.linkMeshes[i];
      this._tmpA.set(a.x, a.y, a.z);
      this._tmpB.set(b.x, b.y, b.z);
      this._tmpDir.subVectors(this._tmpB, this._tmpA);
      const len = Math.max(0.02, this._tmpDir.length());
      this._tmpMid.addVectors(this._tmpA, this._tmpB).multiplyScalar(0.5);
      mesh.position.copy(this._tmpMid);
      this._tmpDir.normalize();
      mesh.quaternion.setFromUnitVectors(this._upVec, this._tmpDir);

      if (lk.isMuscle) {
        const act = lk.activation || 0;
        const rad = 0.055 + Math.abs(act) * 0.032;
        mesh.scale.set(rad, len, rad);
        if (act < -0.04) mesh.material.color.setHex(this.dark ? 0xe66842 : 0xc84b28);
        else if (act > 0.04) mesh.material.color.setHex(this.dark ? 0x3db5a9 : 0x1a7f76);
        else mesh.material.color.setHex(this.dark ? 0x8e867c : 0x7c7469);
      } else {
        mesh.scale.set(0.036, len, 0.036);
        mesh.material.color.setHex(this.dark ? 0x7a746c : 0x56514b);
      }
    }

    // 3. Estela 3D del centro de masa
    const trail = body3d.comTrail || [];
    const posAttr = this.trailLine.geometry.getAttribute('position');
    const count = Math.min(140, trail.length);
    for (let i = 0; i < count; i++) {
      posAttr.setXYZ(i, trail[i].x, trail[i].y, trail[i].z);
    }
    this.trailLine.geometry.setDrawRange(0, count);
    posAttr.needsUpdate = true;

    // 4. Flecha visual de empuje lateral Z
    const com = body3d.centerOfMass();
    if (body3d.pushVisualTimer > 0) {
      const dirZ = body3d.lastPushDir >= 0 ? 1 : -1;
      this.pushArrow.visible = true;
      this.pushArrow.position.set(com.x, Math.max(0.7, com.y + 0.15), com.z - dirZ * 1.45);
      this.pushArrow.setDirection(new this.THREE.Vector3(0, 0, dirZ));
      this.pushArrow.setLength(1.1 + body3d.pushVisualTimer * 0.8, 0.38, 0.22);
    } else {
      this.pushArrow.visible = false;
    }

    // 5. Cámara orbital con seguimiento suave del centro de masa
    this.targetX += (com.x - this.targetX) * 0.1;
    this.targetZ += (com.z - this.targetZ) * 0.08;
    const cx = this.targetX + Math.sin(this.yaw) * Math.cos(this.pitch) * this.dist;
    const cy = Math.max(0.45, 0.8 + Math.sin(this.pitch) * this.dist);
    const cz = this.targetZ + Math.cos(this.yaw) * Math.cos(this.pitch) * this.dist;
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(this.targetX, 0.82, this.targetZ);

    // Mantener la sombra enfocada alrededor de la criatura
    this.dirLight.position.set(this.targetX + 7, 14, this.targetZ + 8);
    this.dirLight.target.position.set(this.targetX, 0, this.targetZ);
    this.groundPlane.position.x = Math.floor(this.targetX / 4) * 4;

    this.renderer.render(this.scene, this.camera);
  }
}
