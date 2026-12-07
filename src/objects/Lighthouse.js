import * as THREE from 'three';
import { solarState } from '../environment/Atmosphere.js';

function smoothstep(a, b, x) {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export class Lighthouse {
  constructor({ x = 86, z = -72 } = {}) {
    this.group = new THREE.Group();
    this.group.name = 'Lighthouse';
    this.group.position.set(x, 0, z);

    this.params = {
      enabled: true,
      rotateSpeed: 0.55,
      baseHeight: 7.5,
    };

    this._beamAngle = 0;
    this._tmpColor = new THREE.Color();

    // --- Rock / offshore platform base ---
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x5b646d,
      roughness: 0.95,
      metalness: 0.02,
    });

    const rock = new THREE.Mesh(
      new THREE.CylinderGeometry(10.5, 14.5, 5.8, 10),
      rockMat
    );
    rock.position.y = -2.2;
    this.group.add(rock);

    const platform = new THREE.Mesh(
      new THREE.CylinderGeometry(7.8, 8.8, 2.4, 24),
      new THREE.MeshStandardMaterial({
        color: 0x7e878f,
        roughness: 0.85,
        metalness: 0.08,
      })
    );
    platform.position.y = 1.2;
    this.group.add(platform);

    // --- Main tower ---
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0xf2f0ea,
      roughness: 0.82,
      metalness: 0.02,
    });

    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xc23939,
      roughness: 0.72,
      metalness: 0.02,
    });

    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(2.9, 4.4, 22, 28),
      towerMat
    );
    tower.position.y = 13.2;
    this.group.add(tower);

    const stripe1 = new THREE.Mesh(
      new THREE.CylinderGeometry(3.05, 3.55, 2.1, 28),
      stripeMat
    );
    stripe1.position.y = 8.6;
    this.group.add(stripe1);

    const stripe2 = new THREE.Mesh(
      new THREE.CylinderGeometry(2.75, 3.15, 2.1, 28),
      stripeMat
    );
    stripe2.position.y = 17.7;
    this.group.add(stripe2);

    // --- Balcony ---
    const balcony = new THREE.Mesh(
      new THREE.CylinderGeometry(4.8, 5.2, 0.75, 28),
      new THREE.MeshStandardMaterial({
        color: 0x2a3138,
        roughness: 0.6,
        metalness: 0.35,
      })
    );
    balcony.position.y = 24.5;
    this.group.add(balcony);

    const railMat = new THREE.MeshStandardMaterial({
      color: 0xb9c4cc,
      roughness: 0.35,
      metalness: 0.78,
    });

    for (let i = 0; i < 16; i++) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 1.35, 8),
        railMat
      );
      const a = (i / 16) * Math.PI * 2;
      post.position.set(Math.cos(a) * 4.75, 25.15, Math.sin(a) * 4.75);
      this.group.add(post);
    }

    const railRing = new THREE.Mesh(
      new THREE.TorusGeometry(4.75, 0.06, 8, 40),
      railMat
    );
    railRing.rotation.x = Math.PI / 2;
    railRing.position.y = 25.75;
    this.group.add(railRing);

    // --- Lantern room ---
    const lanternBase = new THREE.Mesh(
      new THREE.CylinderGeometry(2.5, 2.9, 1.5, 8),
      new THREE.MeshStandardMaterial({
        color: 0x21262d,
        roughness: 0.58,
        metalness: 0.55,
      })
    );
    lanternBase.position.y = 26.3;
    this.group.add(lanternBase);

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdaf7ff,
      emissive: 0x1e444f,
      emissiveIntensity: 0.35,
      transmission: 0.75,
      transparent: true,
      opacity: 0.55,
      roughness: 0.08,
      metalness: 0.0,
    });

    const lantern = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 2.1, 2.5, 8),
      glassMat
    );
    lantern.position.y = 27.9;
    this.group.add(lantern);

    const lanternRoof = new THREE.Mesh(
      new THREE.ConeGeometry(2.45, 1.6, 8),
      new THREE.MeshStandardMaterial({
        color: 0x1a1f26,
        roughness: 0.55,
        metalness: 0.5,
      })
    );
    lanternRoof.position.y = 29.95;
    this.group.add(lanternRoof);

    // --- Door + small windows ---
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 2.0, 0.12),
      new THREE.MeshStandardMaterial({
        color: 0x24313e,
        roughness: 0.65,
        metalness: 0.1,
      })
    );
    door.position.set(0, 5.0, 4.25);
    this.group.add(door);

    for (let i = 0; i < 4; i++) {
      const ang = i * (Math.PI * 0.5);
      const win = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 1.1, 0.08),
        glassMat.clone()
      );
      win.position.set(Math.sin(ang) * 3.95, 11.0, Math.cos(ang) * 3.95);
      win.lookAt(0, 11.0, 0);
      this.group.add(win);
    }

    // --- Rotating beacon ---
    this.beaconPivot = new THREE.Group();
    this.beaconPivot.position.y = 27.9;
    this.group.add(this.beaconPivot);

    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff5c8 })
    );
    this.beaconPivot.add(bulb);

    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff3bd,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.beam = new THREE.Mesh(
      new THREE.ConeGeometry(3.6, 26, 22, 1, true),
      beamMat
    );
    this.beam.rotation.z = -Math.PI * 0.5;
    this.beam.position.x = 12.5;
    this.beam.renderOrder = 5;
    this.beaconPivot.add(this.beam);

    this.glow = new THREE.PointLight(0xfff0b3, 0, 75, 2);
    this.glow.position.set(0, 27.9, 0);
    this.group.add(this.glow);

    this.spot = new THREE.SpotLight(0xfff2b8, 0, 120, THREE.MathUtils.degToRad(14), 0.25, 1.3);
    this.spot.position.set(0, 27.9, 0);
    this.spot.target.position.set(24, 27.9, 0);
    this.group.add(this.spot);
    this.group.add(this.spot.target);

    // --- Small red warning light on top ---
    this.topBlink = new THREE.PointLight(0xff3d3d, 0.0, 10, 2);
    this.topBlink.position.set(0, 31.2, 0);
    this.group.add(this.topBlink);
  }

  update(dt, atmosphere, weather) {
    if (!this.params.enabled || dt <= 0) return;

    const storm = weather?.params?.stormIntensity ?? 0.0;

    let nightFactor = 0.0;
    if (atmosphere) {
      if (atmosphere.mode === 'manual') {
        nightFactor = atmosphere.sceneManager.sunLight.intensity < 0.3 ? 1.0 : 0.0;
      } else {
        nightFactor = solarState(atmosphere.hour).night;
      }
    }

    const beamStrength = Math.max(nightFactor * 0.95, storm > 0.65 ? 0.22 : 0.0);

    this._beamAngle += dt * (this.params.rotateSpeed + storm * 0.45);
    this.beaconPivot.rotation.y = this._beamAngle;

    this.beam.material.opacity = THREE.MathUtils.lerp(
      this.beam.material.opacity,
      0.16 + beamStrength * 0.30,
      1 - Math.exp(-6 * dt)
    );

    this.glow.intensity = 0.18 + beamStrength * 3.2;
    this.spot.intensity = beamStrength * 7.2;
    this.topBlink.intensity = (Math.sin(performance.now() * 0.004) > 0 ? 0.9 : 0.1) * (0.35 + 0.65 * beamStrength);

    // Slight warm/cool shift through time
    this._tmpColor.set(0xfff2b8).lerp(new THREE.Color(0xdce9ff), storm * 0.35);
    this.glow.color.copy(this._tmpColor);
    this.spot.color.copy(this._tmpColor);
  }

  dispose() {
    this.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose?.();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose?.());
        else obj.material.dispose?.();
      }
    });
  }
}