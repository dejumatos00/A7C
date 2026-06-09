import * as THREE from 'three';

/* ==================================================================== *
 * A7C — "Massa de luz com alma" (motor validado 08/06, como fundo)
 * Pipeline: SIM 256² (imprint) → LIGHT 0.5× (corpo líquido) → Dual-Kawase
 * → COMPOSITE. A dissolução é por VALOR do imprint (turbulência + diluição
 * líquida) — fluida, sem anéis. Aqui o imprint é CUMULATIVO (decaimento
 * lento): o gesto transforma a luz e permanece, relaxando devagar.
 * Integração: intensidade/tema/cursor por seção (A7CLight) + scroll sutil.
 * ==================================================================== */

const canvas = document.getElementById('bg');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

const C = (h) => new THREE.Color(h);
const PAL = { deep: C('#07100b'), ember: C('#401c19'), gold: C('#b27a20'), orange: C('#e48a3e'), amber: C('#efc44b'), pale: C('#f1e97e'), red: C('#e1472d'), emerald: C('#306a4e'), olive: C('#738448') };
// rampa por tema (ember, gold, orange, amber, pale, olive)
const THEME = {
  amber: ['#401c19', '#b27a20', '#e48a3e', '#efc44b', '#f1e97e', '#738448'].map(C),
  brasa: ['#2a0a06', '#7a2412', '#d6451f', '#f08a2e', '#f6d35a', '#9c3a1a'].map(C),
};

function staticFallback() {
  if (canvas) canvas.style.display = 'none';
  const g = document.getElementById('grade');
  if (g) g.style.background = 'radial-gradient(115% 110% at 42% 32%, rgba(239,196,75,0.16), rgba(228,138,62,0.08) 38%, rgba(6,8,7,0.6) 72%, #050605 100%)';
}

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }); }
catch (e) { staticFallback(); }

if (renderer && !reduce) {
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1));
  renderer.setSize(innerWidth, innerHeight);
  renderer.autoClear = false;

  const triGeo = new THREE.BufferGeometry();
  triGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  triGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  const cam = new THREE.Camera();
  const quad = new THREE.Mesh(triGeo, null);
  const quadScene = new THREE.Scene(); quadScene.add(quad);
  function pass(mat, target) { quad.material = mat; renderer.setRenderTarget(target || null); renderer.render(quadScene, cam); }

  const RT_TYPE = THREE.UnsignedByteType;
  function makeRT(w, h) {
    return new THREE.WebGLRenderTarget(Math.max(2, w | 0), Math.max(2, h | 0), {
      type: RT_TYPE, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, depthBuffer: false, stencilBuffer: false,
    });
  }
  const SIM = 256;
  let simA = makeRT(SIM, SIM), simB = makeRT(SIM, SIM);
  let lightRT, downs = [], ups = [];
  const LIGHT_SCALE = 0.5, MAX_W = 1920;
  function allocSizedTargets() {
    [lightRT, ...downs, ...ups].forEach((rt) => rt && rt.dispose());
    const scale = Math.min(innerWidth, MAX_W) / innerWidth;
    const lw = Math.round(innerWidth * scale * LIGHT_SCALE), lh = Math.round(innerHeight * scale * LIGHT_SCALE);
    lightRT = makeRT(lw, lh);
    downs = [makeRT(lw / 2, lh / 2), makeRT(lw / 4, lh / 4), makeRT(lw / 8, lh / 8)];
    ups = [makeRT(lw / 4, lh / 4), makeRT(lw / 2, lh / 2)];
  }
  allocSizedTargets();

  const NOISE = /* glsl */`
  vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
  vec2 mod289(vec2 x){return x-floor(x*(1.0/289.0))*289.0;}
  vec3 permute(vec3 x){return mod289(((x*34.0)+1.0)*x);}
  float snoise(vec2 v){
    const vec4 Cc=vec4(0.211324865405187,0.366025403784439,-0.577350269189626,0.024390243902439);
    vec2 i=floor(v+dot(v,Cc.yy)); vec2 x0=v-i+dot(i,Cc.xx);
    vec2 i1=(x0.x>x0.y)?vec2(1.0,0.0):vec2(0.0,1.0);
    vec4 x12=x0.xyxy+Cc.xxzz; x12.xy-=i1; i=mod289(i);
    vec3 p=permute(permute(i.y+vec3(0.0,i1.y,1.0))+i.x+vec3(0.0,i1.x,1.0));
    vec3 m=max(0.5-vec3(dot(x0,x0),dot(x12.xy,x12.xy),dot(x12.zw,x12.zw)),0.0); m=m*m; m=m*m;
    vec3 x=2.0*fract(p*Cc.www)-1.0; vec3 h=abs(x)-0.5; vec3 ox=floor(x+0.5); vec3 a0=x-ox;
    m*=1.79284291400159-0.85373472095314*(a0*a0+h*h);
    vec3 g; g.x=a0.x*x0.x+h.x*x0.y; g.yz=a0.yz*x12.xz+h.yz*x12.yw;
    return 130.0*dot(m,g);
  }`;

  /* ---- 1. SIM (imprint CUMULATIVO) ---- */
  const simUniforms = {
    uPrev: { value: simA.texture }, uMouse: { value: new THREE.Vector2(0.5, 0.5) }, uPrev2: { value: new THREE.Vector2(0.5, 0.5) },
    uAspect: { value: innerWidth / innerHeight }, uPresence: { value: 0 }, uSpeed: { value: 0 }, uDt: { value: 1 / 30 }, uTime: { value: 0 },
  };
  const simMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: simUniforms,
    vertexShader: `out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader: /* glsl */`
      precision highp float; in vec2 vUv; out vec4 frag;
      uniform sampler2D uPrev; uniform vec2 uMouse, uPrev2; uniform float uAspect, uPresence, uSpeed, uDt, uTime;
      ${NOISE}
      float segDist(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-6),0.0,1.0); return length(pa-ba*h); }
      void main(){
        vec2 uv=vUv; float I = texture(uPrev, uv).r;
        // decaimento LENTO → cumulativo (transforma e permanece; relaxa devagar)
        I *= exp(-0.06 * uDt);
        // difusão forte (campo amplo e suave → dissolução fluida, sem ponto/anel)
        vec2 px=vec2(1.0/256.0);
        float lap = texture(uPrev,uv+vec2(px.x,0.)).r + texture(uPrev,uv-vec2(px.x,0.)).r
                  + texture(uPrev,uv+vec2(0.,px.y)).r + texture(uPrev,uv-vec2(0.,px.y)).r - 4.0*I;
        I += 2.4 * uDt * lap;
        // splat varrido entre posição anterior e atual — preciso (justo ao cursor), fluido
        vec2 asp=vec2(uAspect,1.0);
        float sd = segDist((uv-0.5)*asp, (uPrev2-0.5)*asp, (uMouse-0.5)*asp);
        float sigma = 0.14 + 0.07*clamp(uSpeed*2.0,0.0,1.0);
        float edge = 0.03*snoise((uv-0.5)*asp*3.0 + uTime*0.3);
        I += uPresence * exp(-pow(max(sd+edge,0.0)/sigma,2.0)) * (1.6*uDt);
        // soft-floor sutil: limpa resíduo muito fraco com o tempo (sem fantasma permanente)
        I = max(0.0, I - 0.015*uDt);
        frag = vec4(clamp(I,0.0,1.0), 0.0, 0.0, 1.0);
      }`,
  });

  /* ---- 2. LIGHT ---- */
  const lightUniforms = {
    uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uImprint: { value: simA.texture },
    uPresence: { value: 0 }, uBloom: { value: 0 }, uScroll: { value: 0 },
    cEmber: { value: PAL.ember.clone() }, cGold: { value: PAL.gold.clone() }, cOrange: { value: PAL.orange.clone() },
    cAmber: { value: PAL.amber.clone() }, cPale: { value: PAL.pale.clone() }, cOlive: { value: PAL.olive.clone() },
  };
  const lightMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: lightUniforms,
    vertexShader: `out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader: /* glsl */`
      precision highp float; in vec2 vUv; out vec4 frag;
      uniform float uTime, uPresence, uBloom, uScroll; uniform vec2 uRes;
      uniform vec3 cEmber,cGold,cOrange,cAmber,cPale,cOlive; uniform sampler2D uImprint;
      ${NOISE}
      float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<3;i++){ s+=a*snoise(p); p=p*2.03+vec2(5.1,-2.7); a*=0.5; } return s; }
      void main(){
        float aspect = uRes.x/uRes.y;
        vec2 p = (vUv-0.5)*vec2(aspect,1.0);
        float t = uTime;
        float I = texture(uImprint, vUv).r;
        float diss = clamp(I, 0.0, 1.0);

        float tf = t*0.028;   // fluxo mais lento → estado natural mais suave
        vec2 q  = vec2(fbm(p*0.5  + vec2(0.0,tf)),            fbm(p*0.5  + vec2(3.3,-tf)));
        vec2 q2 = vec2(fbm(p*0.95 + 1.5*q + vec2(tf*0.7,0.0)), fbm(p*0.95 + 1.5*q + vec2(0.0,-tf*0.6)));
        vec2 pw = p + q*0.34 + q2*0.10;   // menos turbulência em repouso
        // dissolução líquida CUMULATIVA: o gesto injeta turbulência (precisa, fluida, sem anel)
        pw += (q2 - q) * diss * 1.25;

        vec2 c = vec2(0.04*sin(t/22.0) + uScroll*0.05, -0.03 + 0.05*cos(t/26.0) - uScroll*0.14);
        float body = smoothstep(1.02, 0.04, length((pw - c) * vec2(0.82, 1.12)));
        float flow = fbm(pw*1.2 + vec2(-tf*1.1, tf*0.85)) * 0.5 + 0.5;
        float dens = body * mix(0.46, 1.06, flow);   // mais suave
        dens *= 1.0 + 0.025*sin(t/13.0);
        dens = mix(dens, dens*0.3 + 0.05, diss*0.9);   // dilui onde foi tocado (permanece)
        dens *= uBloom; dens = clamp(dens, 0.0, 1.2);

        float v = dens;
        vec3 col = mix(cEmber, cGold,  smoothstep(0.05,0.30,v));
        col = mix(col, cOrange,        smoothstep(0.24,0.48,v));
        col = mix(col, cAmber,         smoothstep(0.44,0.70,v));
        col = mix(col, cPale,          smoothstep(0.68,1.00,v));
        float green = smoothstep(0.10,0.34,v) * (1.0 - smoothstep(0.42,0.62,v));
        green *= 0.5 + 0.5*fbm(pw*0.7 - vec2(tf*0.8,0.0));
        col = mix(col, mix(col, cOlive, 0.6), green*0.16);
        col *= smoothstep(0.0, 0.10, v);
        col *= 0.42 + 0.82*v;
        frag = vec4(col, v);
      }`,
  });

  /* ---- 3. BLUR (Dual-Kawase) ---- */
  function blurMat(up) {
    return new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: { uTex: { value: null }, uHalf: { value: new THREE.Vector2() } },
      vertexShader: `out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader: up ? /* glsl */`
        precision highp float; in vec2 vUv; out vec4 frag; uniform sampler2D uTex; uniform vec2 uHalf;
        void main(){ vec2 h=uHalf; vec4 s=vec4(0.0);
          s+=texture(uTex,vUv+vec2(-h.x*2.0,0.0)); s+=texture(uTex,vUv+vec2(-h.x,h.y))*2.0;
          s+=texture(uTex,vUv+vec2(0.0,h.y*2.0)); s+=texture(uTex,vUv+vec2(h.x,h.y))*2.0;
          s+=texture(uTex,vUv+vec2(h.x*2.0,0.0)); s+=texture(uTex,vUv+vec2(h.x,-h.y))*2.0;
          s+=texture(uTex,vUv+vec2(0.0,-h.y*2.0)); s+=texture(uTex,vUv+vec2(-h.x,-h.y))*2.0; frag=s/12.0; }`
        : /* glsl */`
        precision highp float; in vec2 vUv; out vec4 frag; uniform sampler2D uTex; uniform vec2 uHalf;
        void main(){ vec2 h=uHalf; vec4 s=texture(uTex,vUv)*4.0;
          s+=texture(uTex,vUv+h); s+=texture(uTex,vUv-h);
          s+=texture(uTex,vUv+vec2(h.x,-h.y)); s+=texture(uTex,vUv-vec2(h.x,-h.y)); frag=s/8.0; }`,
    });
  }
  const downMat = blurMat(false), upMat = blurMat(true);

  /* ---- 4. COMPOSITE ---- */
  const compUniforms = { uBlur: { value: null }, uRes: { value: new THREE.Vector2(innerWidth, innerHeight) }, uIntensity: { value: 1 }, cDeep: { value: PAL.deep } };
  const compMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: compUniforms,
    vertexShader: `out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader: /* glsl */`
      precision highp float; in vec2 vUv; out vec4 frag;
      uniform sampler2D uBlur; uniform vec2 uRes; uniform float uIntensity; uniform vec3 cDeep;
      float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(0.06711056,0.00583715)))); }
      void main(){
        vec3 col = texture(uBlur, vUv).rgb * uIntensity;
        vec2 p = (vUv-0.5)*vec2(uRes.x/uRes.y,1.0);
        float vig = smoothstep(1.42, 0.18, length(p));
        col += cDeep * 0.04;
        col = col / (1.0 + col*0.26);
        col = pow(col, vec3(0.95));
        col *= 0.42 + 0.58*vig;
        col += (ign(gl_FragCoord.xy)/255.0) - (0.5/255.0);
        frag = vec4(col, 1.0);
      }`,
  });

  /* ---- entrada + estado ---- */
  const mouseTarget = new THREE.Vector2(0.5, 0.5), mouseEased = new THREE.Vector2(0.5, 0.5);
  let mousePrevFrame = new THREE.Vector2(0.5, 0.5), presenceTarget = 0, presence = 0, stamp = -10;
  const velVec = new THREE.Vector2(0, 0);
  const targets = { intensity: 1, theme: 0, mouse: 0.6 };
  let mouseStrength = 0.6, themeMix = 0;

  function onMove(cx, cy) { mouseTarget.set(cx / innerWidth, 1 - cy / innerHeight); presenceTarget = 1; stamp = clock.elapsedTime; }
  addEventListener('pointermove', (e) => onMove(e.clientX, e.clientY), { passive: true });
  addEventListener('pointerdown', (e) => onMove(e.clientX, e.clientY), { passive: true });
  addEventListener('pointerleave', () => { presenceTarget = 0; });
  addEventListener('touchend', () => { presenceTarget = 0; }, { passive: true });
  addEventListener('scroll', () => { const m = document.documentElement.scrollHeight - innerHeight; lightUniforms.uScroll.value = m > 0 ? scrollY / m : 0; }, { passive: true });

  window.A7CLight = { set(o) { if (o.intensity != null) targets.intensity = o.intensity; if (o.theme != null) targets.theme = o.theme; if (o.mouse != null) targets.mouse = o.mouse; } };

  const clock = new THREE.Clock();
  let simTime = 0, acc = 0; const STEP = 1 / 30;
  const simMousePrev = new THREE.Vector2(0.5, 0.5);
  let bloom = 0;

  function resizeUniforms() { lightUniforms.uRes.value.set(lightRT.width, lightRT.height); compUniforms.uRes.value.set(innerWidth, innerHeight); simUniforms.uAspect.value = innerWidth / innerHeight; }
  resizeUniforms();
  let rT; addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => { renderer.setSize(innerWidth, innerHeight); allocSizedTargets(); resizeUniforms(); }, 150); });

  function runSim(dt) {
    simUniforms.uPrev.value = simA.texture;
    simUniforms.uMouse.value.copy(mouseEased); simUniforms.uPrev2.value.copy(simMousePrev);
    simUniforms.uPresence.value = presence; simUniforms.uSpeed.value = velVec.length();
    simUniforms.uDt.value = dt; simUniforms.uTime.value = simTime;
    pass(simMat, simB); const tmp = simA; simA = simB; simB = tmp; simMousePrev.copy(mouseEased);
  }
  function renderVisual() {
    lightUniforms.uImprint.value = simA.texture; lightUniforms.uTime.value = simTime;
    lightUniforms.uPresence.value = presence; lightUniforms.uBloom.value = bloom;
    pass(lightMat, lightRT);
    let src = lightRT;
    for (let i = 0; i < downs.length; i++) { downMat.uniforms.uTex.value = src.texture; downMat.uniforms.uHalf.value.set(0.5 / src.width, 0.5 / src.height); pass(downMat, downs[i]); src = downs[i]; }
    for (let i = 0; i < ups.length; i++) { upMat.uniforms.uTex.value = src.texture; upMat.uniforms.uHalf.value.set(0.5 / src.width, 0.5 / src.height); pass(upMat, ups[i]); src = ups[i]; }
    compUniforms.uBlur.value = src.texture; pass(compMat, null);
  }

  function applyTheme(m) {
    const a = THEME.amber, b = THEME.brasa;
    lightUniforms.cEmber.value.copy(a[0]).lerp(b[0], m); lightUniforms.cGold.value.copy(a[1]).lerp(b[1], m);
    lightUniforms.cOrange.value.copy(a[2]).lerp(b[2], m); lightUniforms.cAmber.value.copy(a[3]).lerp(b[3], m);
    lightUniforms.cPale.value.copy(a[4]).lerp(b[4], m); lightUniforms.cOlive.value.copy(a[5]).lerp(b[5], m);
  }

  function step(dt) {
    simTime += dt;
    mouseEased.lerp(mouseTarget, 0.20);   // tracking mais justo → interação precisa
    mouseStrength += (targets.mouse - mouseStrength) * Math.min(1, dt * 2.0);
    const recent = (clock.elapsedTime - stamp) < 0.4;
    const want = (presenceTarget && recent) ? mouseStrength : 0;
    presence += (want - presence) * (want ? 0.18 : 0.05);
    velVec.set((mouseEased.x - mousePrevFrame.x) / Math.max(dt, 1e-3), (mouseEased.y - mousePrevFrame.y) / Math.max(dt, 1e-3));
    mousePrevFrame.copy(mouseEased);
    bloom += (1 - bloom) * Math.min(1, dt / 1.0); bloom = Math.min(1, bloom);
    compUniforms.uIntensity.value += (targets.intensity - compUniforms.uIntensity.value) * Math.min(1, dt * 1.8);
    const nt = themeMix + (targets.theme - themeMix) * Math.min(1, dt * 1.8);
    if (Math.abs(nt - themeMix) > 0.001) { themeMix = nt; applyTheme(themeMix); }

    acc += dt; let n = 0; while (acc >= STEP && n < 4) { runSim(STEP); acc -= STEP; n++; }
    renderVisual();
  }

  let visible = true;
  document.addEventListener('visibilitychange', () => { visible = !document.hidden; if (visible) { clock.getDelta(); acc = 0; } });
  function frame() { requestAnimationFrame(frame); if (!visible) return; step(Math.min(clock.getDelta(), 0.1)); }
  frame();
} else if (renderer && reduce) {
  staticFallback();
}
