import * as THREE from 'three';

function applyMaterialDispose(root) {
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose?.();
    if (obj.material) {
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose?.());
      else obj.material.dispose?.();
    }
  });
}

export class FloatingObjects {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'FloatingObjects';

    this.params = {
      enabled: true,
      driftAmount: 2.2,
      spinRate: 0.18,
    };

    this.items = [];
    this._up = new THREE.Vector3(0, 1, 0);
    this._sample = { position: new THREE.Vector3(), normal: new THREE.Vector3() };

    const placements = [
      { type: 'buoyRed',   x: 24,  z: -18 },
      { type: 'buoyGreen', x: -22, z: -8  },
      { type: 'buoyYellow',x: 42,  z: 10  },
      { type: 'barrel',    x: -32, z: 26  },
      { type: 'crate',     x: 18,  z: 34  },
      { type: 'barrel',    x: 55,  z: -28 },
      { type: 'buoyRed',   x: 72,  z: -48 },
      { type: 'buoyGreen', x: 90,  z: -58 },
      { type: 'crate',     x: 66,  z: -68 },
      { type: 'drift',     x: 8,   z: 54  },
      { type: 'drift',     x: -46, z: 44  },
      { type: 'buoyYellow',x: -62, z: -40 },
    ];

    placements.forEach((p, i) => {
      const mesh = this._createObject(p.type);
      this.group.add(mesh);

      this.items.push({
        mesh,
        type: p.type,
        baseX: p.x,
        baseZ: p.z,
        yaw: Math.random() * Math.PI * 2,
        floatOffset: this._floatOffsetForType(p.type),
        driftRadius: 0.7 + Math.random() * 1.8,
        driftSpeed: 0.08 + Math.random() * 0.12,
        phaseX: Math.random() * Math.PI * 2,
        phaseZ: Math.random() * Math.PI * 2,
        bobTilt: 0.3 + Math.random() * 0.5,
      });
    });
  }

  _floatOffsetForType(type) {
    switch (type) {
      case 'barrel': return 0.18;
      case 'crate': return 0.16;
      case 'drift': return 0.10;
      default: return 0.55;
    }
  }

  _createBuoy(colorHex) {
    const g = new THREE.Group();

    const mastMat = new THREE.MeshStandardMaterial({
      color: 0xd7dee6,
      roughness: 0.45,
      metalness: 0.7,
    });

    const bodyMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.6,
      metalness: 0.08,
    });

    const floatBody = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 18, 16),
      bodyMat
    );
    floatBody.scale.y = 0.72;
    g.add(floatBody);

    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.10, 10, 24),
      new THREE.MeshStandardMaterial({
        color: 0xf4f7fb,
        roughness: 0.48,
        metalness: 0.12,
      })
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.03;
    g.add(collar);

    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 1.7, 8),
      mastMat
    );
    mast.position.y = 1.1;
    g.add(mast);

    const top = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xfff1b6 })
    );
    top.position.y = 1.95;
    g.add(top);

    return g;
  }

  _createBarrel() {
    const g = new THREE.Group();

    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 1.0, 18),
      new THREE.MeshStandardMaterial({
        color: 0x7c5939,
        roughness: 0.82,
        metalness: 0.05,
      })
    );
    body.rotation.z = Math.PI * 0.5;
    g.add(body);

    const bandMat = new THREE.MeshStandardMaterial({
      color: 0x444c53,
      roughness: 0.48,
      metalness: 0.65,
    });

    const band1 = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.03, 8, 20), bandMat);
    band1.rotation.y = Math.PI * 0.5;
    band1.position.x = -0.22;
    g.add(band1);

    const band2 = band1.clone();
    band2.position.x = 0.22;
    g.add(band2);

    return g;
  }

  _createCrate() {
    const g = new THREE.Group();

    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.65, 0.9),
      new THREE.MeshStandardMaterial({
        color: 0x8a6843,
        roughness: 0.88,
        metalness: 0.02,
      })
    );
    g.add(crate);

    const strapMat = new THREE.MeshStandardMaterial({
      color: 0x40464d,
      roughness: 0.42,
      metalness: 0.52,
    });

    const strap1 = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.08, 0.08), strapMat);
    strap1.position.y = 0.2;
    g.add(strap1);

    const strap2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.94), strapMat);
    strap2.position.y = -0.08;
    g.add(strap2);

    return g;
  }

  _createDriftwood() {
    const g = new THREE.Group();

    const wood = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.21, 2.2, 10),
      new THREE.MeshStandardMaterial({
        color: 0x74563a,
        roughness: 0.95,
        metalness: 0.0,
      })
    );
    wood.rotation.z = Math.PI * 0.5;
    g.add(wood);

    const branch = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.10, 0.9, 8),
      wood.material
    );
    branch.position.set(0.25, 0.08, 0.22);
    branch.rotation.z = Math.PI * 0.22;
    branch.rotation.x = Math.PI * 0.3;
    g.add(branch);

    return g;
  }

  _createObject(type) {
    switch (type) {
      case 'buoyRed': return this._createBuoy(0xd84a4a);
      case 'buoyGreen': return this._createBuoy(0x4eb26d);
      case 'buoyYellow': return this._createBuoy(0xd6b84a);
      case 'barrel': return this._createBarrel();
      case 'crate': return this._createCrate();
      default: return this._createDriftwood();
    }
  }

  update(dt, water, time) {
    if (!this.params.enabled || dt <= 0) return;

    for (const item of this.items) {
      const driftX = Math.sin(time * item.driftSpeed + item.phaseX) * item.driftRadius;
      const driftZ = Math.cos(time * (item.driftSpeed * 0.9) + item.phaseZ) * item.driftRadius * 0.8;

      const x = item.baseX + driftX;
      const z = item.baseZ + driftZ;

      water.evaluateAt(x, z, time, this._sample);

      item.mesh.position.set(
        x,
        this._sample.position.y + item.floatOffset,
        z
      );

      item.mesh.quaternion.setFromUnitVectors(this._up, this._sample.normal);
      item.mesh.rotateY(item.yaw + time * this.params.spinRate * item.bobTilt);

      // Extra type-specific tilt / movement feel
      if (item.type === 'barrel' || item.type === 'drift') {
        item.mesh.rotateZ(Math.sin(time * 1.6 + item.phaseX) * 0.08);
      }
      if (item.type === 'crate') {
        item.mesh.rotateX(Math.cos(time * 1.2 + item.phaseZ) * 0.04);
      }
    }
  }

  dispose() {
    applyMaterialDispose(this.group);
  }
}