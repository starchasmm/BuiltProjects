import * as THREE from 'three';

/** Sun + sky fill + hemisphere. Shadow frustum follows the player and snaps to texels to avoid shimmer. */
export class Lighting {
  constructor(scene, cfg, quality) {
    this.scene = scene; this.cfg = cfg; this.q = quality;
    const c = this.cfg = Object.assign({ sunDir: [-0.5, 0.62, 0.42], sunColor: 0xffe9c4, sunIntensity: 3.0, skyColor: 0xbcd8f0, groundColor: 0x5e6a40, hemiIntensity: 0.9, fillColor: 0x9db8d8, fillIntensity: 0.35, envIntensity: 0.55, shadowRange: 46, shadowDepth: 160, fog: 0xc6d8da, fogDensity: 0.0042, ambient: 0 }, cfg);
    this.hemi = new THREE.HemisphereLight(c.skyColor, c.groundColor, c.hemiIntensity); scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(c.sunColor, c.sunIntensity); this.dir = new THREE.Vector3(...c.sunDir).normalize(); scene.add(this.sun, this.sun.target);
    this.sun.castShadow = quality.shadows; const sh = this.sun.shadow; sh.mapSize.set(quality.shadowSize, quality.shadowSize); const R = c.shadowRange; Object.assign(sh.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: c.shadowDepth * 2.2 });
    sh.bias = -0.0004; sh.normalBias = 0.06; sh.radius = 2.2; sh.blurSamples = 8;
    this.fill = new THREE.DirectionalLight(c.fillColor, c.fillIntensity); this.fill.position.set(-this.dir.x * 60, 25, -this.dir.z * 60); scene.add(this.fill);
    if (c.ambient) scene.add(new THREE.AmbientLight(0xffffff, c.ambient));
    scene.fog = new THREE.FogExp2(c.fog, c.fogDensity); scene.environmentIntensity = c.envIntensity;
    this._step = (2 * R) / quality.shadowSize; this._tmp = new THREE.Vector3();
  }
  update(target) {
    if (!this.sun.castShadow) { this.sun.position.copy(target).addScaledVector(this.dir, 100); this.sun.target.position.copy(target); return; }
    const s = this._step * 2, x = Math.round(target.x / s) * s, y = Math.round(target.y / s) * s, z = Math.round(target.z / s) * s;
    this.sun.target.position.set(x, y, z); this.sun.position.set(x, y, z).addScaledVector(this.dir, this.cfg.shadowDepth); this.sun.target.updateMatrixWorld();
  }
  setShadows(on, size) { this.sun.castShadow = on; if (this.sun.shadow.mapSize.x !== size) { this.sun.shadow.mapSize.set(size, size); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; } }
}
