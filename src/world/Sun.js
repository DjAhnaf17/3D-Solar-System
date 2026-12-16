import * as THREE from 'three';
import { SUN_DATA } from '../data/planets.js';
import { createBodyMesh, createLabel, createPicker } from './bodyFactory.js';

export class Sun {
  constructor(textures) {
    this.id = 'sun';
    this.data = SUN_DATA;
    this.radius = SUN_DATA.radius;

    this.group = new THREE.Group();
    this.group.name = 'Sun';

    // Unlit, un-tonemapped surface, so it stays bright.
    this.mesh = createBodyMesh(
      this.radius,
      new THREE.MeshBasicMaterial({ map: textures.sun, toneMapped: false }),
    );

    // Two additive sprites form the glow and the outer corona.
    this.innerGlowScale = this.radius * 4.2;
    this.innerGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.glow,
        color: 0xffcc66,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.innerGlow.scale.setScalar(this.innerGlowScale);

    this.outerGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.glow,
        color: 0xff7722,
        opacity: 0.45,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.outerGlow.scale.setScalar(this.radius * 9);

    // A single point light, with no distance falloff, lights the whole system.
    this.light = new THREE.PointLight(0xfff1dc, 3.2, 0, 0);

    this.picker = createPicker(this.radius * 1.02, this.id);
    this.label = createLabel(this.data.name, this.id, this.data.color, this.radius + 1.5);

    this.group.add(this.mesh, this.innerGlow, this.outerGlow, this.light, this.picker, this.label);
  }

  update(simDt, elapsed) {
    this.mesh.rotation.y += simDt * 0.04;
    const pulse = 1 + Math.sin(elapsed * 1.7) * 0.025;
    this.innerGlow.scale.setScalar(this.innerGlowScale * pulse);
  }

  setSelected(on) {
    this.label.element.classList.toggle('selected', on);
  }

  dispose() {
    this.mesh.material.dispose();
    this.innerGlow.material.dispose();
    this.outerGlow.material.dispose();
    this.light.dispose();
    this.label.element.remove();
  }
}
