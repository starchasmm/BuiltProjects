import * as THREE from 'three';
import { Disposer } from '../utils/DisposalUtils.js';

const GLSL_NOISE = `
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,9.2); a*=.5; } return s; }
float h31(vec3 p){ p = fract(p*vec3(443.897,441.423,437.195)); p += dot(p,p.yzx+19.19); return fract((p.x+p.y)*p.z); }
`;

/** Procedural sky dome: gradient, sun, moon, stars, milky way and drifting clouds. */
export class Sky {
  constructor(cfg = {}) {
    this.cfg = Object.assign({ top: 0x4d8fd0, mid: 0x8fc0e6, horizon: 0xdce8e4, ground: 0x9db4a4, sunDir: [-0.5, 0.6, 0.45], sunColor: 0xfff0d0, sunSize: 1, cloud: 0.5, cloudColor: 0xffffff, cloudShade: 0x93a8be, cloudSpeed: 0.004, stars: 0, moonDir: [0.4, 0.5, -0.7], moon: 0, haze: 0.5 }, cfg);
    const c = this.cfg, V = a => new THREE.Vector3(...a).normalize(), C = x => new THREE.Color(x);
    this.uniforms = { uTop: { value: C(c.top) }, uMid: { value: C(c.mid) }, uHor: { value: C(c.horizon) }, uGround: { value: C(c.ground) }, uSun: { value: V(c.sunDir) }, uSunCol: { value: C(c.sunColor) }, uSunSize: { value: c.sunSize },
      uCloud: { value: c.cloud }, uCloudCol: { value: C(c.cloudColor) }, uCloudShade: { value: C(c.cloudShade) }, uCloudSpeed: { value: c.cloudSpeed }, uStars: { value: c.stars }, uMoon: { value: V(c.moonDir) }, uMoonI: { value: c.moon }, uTime: { value: 0 }, uHaze: { value: c.haze } };
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p.xyww; }`,
      fragmentShader: `${GLSL_NOISE}
      varying vec3 vDir; uniform vec3 uTop,uMid,uHor,uGround,uSun,uSunCol,uCloudCol,uCloudShade,uMoon; uniform float uSunSize,uCloud,uCloudSpeed,uStars,uMoonI,uTime,uHaze;
      void main(){
        vec3 d = normalize(vDir); float e = d.y;
        vec3 col = mix(uHor, uMid, smoothstep(0.0, 0.22, e)); col = mix(col, uTop, smoothstep(0.18, 0.85, e));
        col = mix(col, uGround, smoothstep(0.0, -0.18, e));
        float s = max(dot(d, uSun), 0.);
        col += uSunCol * (pow(s, 6.)*0.22*uHaze + pow(s, 48.)*0.35 + pow(s, 600.)*1.4);
        col += uSunCol * smoothstep(0.99955, 0.99985, s) * 14. * uSunSize;
        if (uCloud > 0.001 && e > -0.02) {
          vec2 p = d.xz/(e+0.22)*0.9 + vec2(uTime*uCloudSpeed, uTime*uCloudSpeed*0.35);
          float f = fbm(p*1.15), f2 = fbm(p*1.15 + normalize(uSun.xz+0.001)*0.09);
          float cov = smoothstep(1.0-uCloud*0.75, 1.0-uCloud*0.75+0.3, f);
          float lit = clamp(0.55 + (f - f2)*5.0, 0., 1.);
          vec3 cc = mix(uCloudShade, uCloudCol, lit); cc += uSunCol*pow(s,8.)*0.25*lit;
          col = mix(col, cc, cov * smoothstep(-0.02, 0.2, e) * 0.95);
        }
        if (uStars > 0.001) {
          vec3 q = d*260.; vec3 id = floor(q); float r = h31(id); float tw = 0.65+0.35*sin(uTime*(1.5+r*3.)+r*40.);
          vec3 cell = fract(q)-0.5; float dist = length(cell + (vec3(h31(id+1.),h31(id+2.),h31(id+3.))-0.5)*0.55);
          float star = step(0.9935, r) * smoothstep(0.34, 0.0, dist) * tw * (0.35 + r*1.6);
          vec3 q2 = d*90.; vec3 id2 = floor(q2); float r2 = h31(id2+7.); vec3 cell2 = fract(q2)-0.5;
          float big = step(0.985, r2) * smoothstep(0.3, 0.0, length(cell2)) * (0.8+0.2*sin(uTime*2.+r2*60.));
          vec3 axis = normalize(vec3(0.35,0.55,0.75)); float band = exp(-pow(dot(d,axis)*3.2, 2.));
          float mw = band * (0.25 + 0.75*fbm(d.xz*9.+d.y*5.)) * (0.6 + 0.6*fbm(d.xy*20.));
          float lane = smoothstep(0.35,0.75,fbm(d.zy*14.+3.))*band;
          vec3 sc = vec3(0.8,0.88,1.0)*(star+big*1.4) + vec3(0.42,0.5,0.75)*mw*0.55*(1.-lane*0.7) + vec3(0.9,0.75,0.6)*pow(band,6.)*0.06;
          col += sc * uStars * smoothstep(-0.02, 0.15, e);
        }
        if (uMoonI > 0.001) {
          float m = dot(d, uMoon); float disc = smoothstep(0.9993, 0.99955, m);
          vec3 mc = vec3(0.92,0.94,1.0) * (0.85 + 0.15*fbm(d.xz*60.+d.y*40.)) ;
          col += mc * disc * 2.2 * uMoonI + vec3(0.55,0.65,0.95) * (pow(max(m,0.), 90.)*0.45 + pow(max(m,0.), 12.)*0.07) * uMoonI;
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 40, 24), this.material); this.mesh.frustumCulled = false; this.mesh.renderOrder = -10; this.mesh.name = 'sky'; this.mesh.userData.noOcclude = true;
    this.sunDir = this.uniforms.uSun.value; this.horizonColor = new THREE.Color(c.horizon);
  }
  update(dt, camPos) { this.uniforms.uTime.value += dt; this.mesh.position.copy(camPos); }
  /** Render the sky into a cube map used by water reflections and image-based ambient light. */
  bake(renderer, size = 128) {
    const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const sc = new THREE.Scene(), m = this.mesh.clone(); m.material = this.material; sc.add(m); m.position.set(0, 0, 0);
    const cam = new THREE.CubeCamera(0.1, 2000, rt); cam.update(renderer, sc);
    const pm = new THREE.PMREMGenerator(renderer); const env = pm.fromCubemap(rt.texture).texture; pm.dispose();
    return { cube: rt.texture, env, dispose: () => { rt.dispose(); env.dispose(); } };
  }
}

/** Camera-centred wrapping particle volume: fireflies, pollen, dust, petals, mist. All motion is in the vertex shader. */
export class ParticleField {
  constructor({ count = 300, box = [40, 12, 40], size = 12, color = 0xfff2b0, color2 = null, drift = [0.6, 0.4, 0.6], speed = 0.4, fall = 0, flicker = 0.0, opacity = 1, additive = true, minY = 0.2, texture, centre = new THREE.Vector3(), seed = 1, shape = 'soft' }) {
    const pos = new Float32Array(count * 3), sd = new Float32Array(count * 4); let s = seed >>> 0; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < count; i++) { pos.set([(r() - .5) * box[0], minY + r() * box[1], (r() - .5) * box[2]], i * 3); sd.set([r() * 6.283, 0.5 + r() * 1.0, r(), 0.6 + r() * 0.8], i * 4); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 4));
    this.uniforms = { uTime: { value: 0 }, uCenter: { value: centre }, uBox: { value: new THREE.Vector3(...box) }, uSize: { value: size }, uColor: { value: new THREE.Color(color) }, uColor2: { value: new THREE.Color(color2 ?? color) }, uDrift: { value: new THREE.Vector3(...drift) }, uSpeed: { value: speed }, uFall: { value: fall }, uFlicker: { value: flicker }, uOpacity: { value: opacity }, uScale: { value: 600 }, uMinY: { value: minY }, uShape: { value: shape === 'petal' ? 1 : 0 } };
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute vec4 aSeed; uniform float uTime,uSize,uSpeed,uFall,uFlicker,uOpacity,uScale,uMinY; uniform vec3 uCenter,uBox,uDrift; varying float vA; varying float vMix; varying float vRot;
        void main(){ float t = uTime*uSpeed; vec3 p = position; p.x += sin(t*aSeed.y + aSeed.x)*uDrift.x + sin(t*.37+aSeed.x*2.)*uDrift.x*.6; p.z += cos(t*.8*aSeed.y + aSeed.x*1.3)*uDrift.z; p.y += sin(t*.7*aSeed.w + aSeed.x*1.7)*uDrift.y;
          p.y -= uFall*uTime*aSeed.w; vec3 q = p - uCenter + 0.5*uBox; q = mod(q, uBox) - 0.5*uBox; vec3 w = q + uCenter; if (uFall==0.) w.y = max(w.y, uMinY);
          vec4 mv = viewMatrix*vec4(w,1.); gl_Position = projectionMatrix*mv; float fl = 1.0 - uFlicker*(0.5+0.5*sin(uTime*(1.2+aSeed.z*3.)+aSeed.x*9.));
          float edge = smoothstep(0.5,0.38,abs(q.x/uBox.x))*smoothstep(0.5,0.38,abs(q.z/uBox.z))*smoothstep(0.5,0.38,abs(q.y/uBox.y)); vA = fl*edge*uOpacity; vMix = aSeed.z; vRot = aSeed.x + uTime*aSeed.y;
          gl_PointSize = clamp(uSize*aSeed.w*uScale/max(0.5,-mv.z), 0., 64.); }`,
      fragmentShader: `uniform vec3 uColor,uColor2; uniform float uShape; varying float vA; varying float vMix; varying float vRot;
        void main(){ vec2 c = gl_PointCoord-0.5; float a;
          if (uShape > 0.5) { float cs=cos(vRot), sn=sin(vRot); c = mat2(cs,-sn,sn,cs)*c; a = smoothstep(0.5,0.3,length(c*vec2(1.0,2.2))); }
          else { float d = length(c)*2.; a = smoothstep(1.,0.0,d); a = a*a; }
          gl_FragColor = vec4(mix(uColor,uColor2,vMix), a*vA); if (gl_FragColor.a < .003) discard; }` });
    this.points = new THREE.Points(g, this.material); this.points.frustumCulled = false; this.points.renderOrder = 5; this.points.userData.noOcclude = true;
  }
  update(dt, camPos, viewportH = 720) { this.uniforms.uTime.value += dt; this.uniforms.uCenter.value.copy(camPos); this.uniforms.uScale.value = viewportH * 0.9; }
}

/** Additive volumetric-looking light shafts (crossed quads that fade near the camera). */
export class LightShafts {
  constructor() { this.group = new THREE.Group(); this.group.name = 'shafts'; this.mats = []; }
  add({ from, to, width = 3, color = 0xffe7b0, intensity = 0.18, seed = 0 }) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), len = a.distanceTo(b), dir = b.clone().sub(a).normalize();
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uI: { value: intensity }, uSeed: { value: seed } },
      vertexShader: `varying vec2 vUv; varying float vD; void main(){ vUv = uv; vec4 mv = modelViewMatrix*vec4(position,1.); vD = -mv.z; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `${GLSL_NOISE} varying vec2 vUv; varying float vD; uniform vec3 uColor; uniform float uI,uTime,uSeed;
        void main(){ float across = 1. - abs(vUv.x*2.-1.); across = smoothstep(0.,0.7,across); float along = smoothstep(0.,0.12,vUv.y)*smoothstep(1.,0.45,vUv.y);
          float streak = 0.55 + 0.45*vn(vec2(vUv.x*7.+uSeed, uTime*0.05 + vUv.y*0.6)); float near = smoothstep(1.5, 7., vD);
          gl_FragColor = vec4(uColor, across*along*streak*uI*near); }` });
    this.mats.push(mat);
    for (let k = 0; k < 2; k++) { const g = new THREE.PlaneGeometry(width, len, 1, 1); g.translate(0, len / 2, 0); const m = new THREE.Mesh(g, mat); m.position.copy(a); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); m.rotateY(k * Math.PI / 2 + seed); m.frustumCulled = false; m.renderOrder = 4; m.userData.noOcclude = true; this.group.add(m); }
    return this;
  }
  update(dt) { for (const m of this.mats) m.uniforms.uTime.value += dt; }
}
export { GLSL_NOISE };
