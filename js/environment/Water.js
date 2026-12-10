import * as THREE from 'three';
import { GLSL_NOISE } from './Atmosphere.js';

/**
 * Water surface drawn over a baked depth texture: shorelines, foam, colour and transparency all follow the real terrain.
 * Reflections sample the baked sky cube (so night pools mirror the stars).
 */
export class WaterSurface {
  constructor({ field, textures, skyCube, sunDir, sunColor = 0xfff0d0, shallow = 0x6fc3b6, deep = 0x1f5d6e, level = field.cfg.waterLevel, extent = 140, center = [0, 0], res = 256, maxDepth = 2.4, strength = 1, opacity = 1 }) {
    const data = new Uint8Array(res * res), minX = center[0] - extent, minZ = center[1] - extent, size = extent * 2; let any = false;
    for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) { const x = minX + (i + 0.5) / res * size, z = minZ + (j + 0.5) / res * size, d = Math.max(0, level - field.height(x, z)); data[j * res + i] = Math.min(255, Math.round(d / maxDepth * 255) + (d > 0.002 ? 2 : 0)); if (d > 0.01) any = true; }
    this.hasWater = any;
    this.depthTex = new THREE.DataTexture(data, res, res, THREE.RedFormat, THREE.UnsignedByteType); this.depthTex.magFilter = this.depthTex.minFilter = THREE.LinearFilter; this.depthTex.needsUpdate = true;
    this.uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uNormal: { value: textures.waterNormal }, uDepth: { value: this.depthTex }, uEnv: { value: null }, uSunDir: { value: sunDir.clone() }, uSunCol: { value: new THREE.Color(sunColor) },
      uShallow: { value: new THREE.Color(shallow) }, uDeep: { value: new THREE.Color(deep) }, uBounds: { value: new THREE.Vector4(minX, minZ, size, maxDepth) }, uStrength: { value: strength }, uOpacity: { value: opacity } }]);
    this.uniforms.uEnv.value = skyCube;
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, fog: true, transparent: true, depthWrite: false,
      vertexShader: `varying vec3 vW;\n#include <common>\n#include <fog_pars_vertex>\nvoid main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vec4 mvPosition = viewMatrix*w; gl_Position = projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
      fragmentShader: `${GLSL_NOISE} varying vec3 vW; uniform float uTime,uStrength,uOpacity; uniform sampler2D uNormal,uDepth; uniform samplerCube uEnv; uniform vec3 uSunDir,uSunCol,uShallow,uDeep; uniform vec4 uBounds;
        #include <common>\n#include <fog_pars_fragment>
        void main(){
          vec2 uv = (vW.xz - uBounds.xy)/uBounds.z; float dn = texture2D(uDepth, uv).r; if (dn < 0.004) discard;
          float depth = dn*uBounds.w; vec2 p = vW.xz;
          vec3 n1 = texture2D(uNormal, p*0.09 + vec2(uTime*0.018, uTime*0.011)).xyz*2.-1.; vec3 n2 = texture2D(uNormal, p*0.23 + vec2(-uTime*0.014, uTime*0.02)).xyz*2.-1.; vec3 n3 = texture2D(uNormal, p*0.61 + vec2(uTime*0.03, -uTime*0.02)).xyz*2.-1.;
          float st = uStrength*(0.5 + 0.5*smoothstep(0.0,0.5,depth));
          vec3 n = normalize(vec3((n1.x+n2.x*0.7+n3.x*0.4)*st*0.55, 1.0, (n1.y+n2.y*0.7+n3.y*0.4)*st*0.55));
          vec3 V = normalize(cameraPosition - vW); float cosT = max(dot(n,V), 0.0); float fres = 0.03 + 0.97*pow(1.0-cosT, 4.5);
          vec3 R = reflect(-V, n); R.y = abs(R.y); vec3 sky = textureCube(uEnv, R).rgb;
          vec3 body = mix(uShallow, uDeep, smoothstep(0.0, 1.0, depth/1.3));
          body *= 0.75 + 0.25*vn(p*0.8 + uTime*0.05);
          vec3 col = mix(body, sky, clamp(fres*1.1, 0., 1.));
          float spec = pow(max(dot(reflect(-uSunDir, n), V), 0.0), 220.0); col += uSunCol*spec*3.0;
          float sparkle = pow(vn(p*5.0 + vec2(uTime*0.6, -uTime*0.4)), 14.0) * smoothstep(0.2, 0.6, dot(R, uSunDir)+0.4); col += uSunCol*sparkle*0.5;
          float foam = smoothstep(0.22, 0.0, depth) * (0.45 + 0.55*vn(p*3.0 + uTime*0.25)) * (0.6 + 0.4*sin(depth*38. - uTime*1.6)); col = mix(col, vec3(0.96,0.98,0.95), clamp(foam*0.65,0.,1.));
          float alpha = mix(0.5, 0.96, smoothstep(0.0, 0.7, depth)); alpha = max(alpha, fres) * smoothstep(0.0, 0.14, depth) * uOpacity; alpha = max(alpha, foam*0.5);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>
        }` });
    const g = new THREE.PlaneGeometry(size, size, 1, 1); g.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(g, this.material); this.mesh.position.set(center[0], level, center[1]); this.mesh.renderOrder = 2; this.mesh.frustumCulled = false; this.mesh.name = 'water'; this.mesh.userData.noOcclude = true;
  }
  update(dt) { this.uniforms.uTime.value += dt; }
  dispose() { this.depthTex.dispose(); this.material.dispose(); this.mesh.geometry.dispose(); }
}
