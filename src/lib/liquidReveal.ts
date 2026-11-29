/*
 * Liquid reveal: a low-resolution "ink" field follows the pointer, spreads,
 * drips and evaporates. A composite pass thresholds the field into a liquid
 * surface (metaball edge, refraction at the rim, one small specular catch)
 * and shows a hidden layer through it.
 *
 * Plain WebGL 1, no dependencies. The loop only runs while there is ink on
 * screen and the host is visible, so an idle hero costs nothing.
 */

export interface RevealLayout {
  /** Centre and size of the logo, in CSS pixels relative to the host. */
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export interface LiquidRevealOptions {
  host: HTMLElement;
  canvas: HTMLCanvasElement;
  logoSrc: string;
  layout: (width: number, height: number) => RevealLayout;
  /** Run one scripted pass across the logo so first-time visitors find it. */
  intro?: boolean;
  introDelay?: number;
}

export interface LiquidReveal {
  destroy: () => void;
}

/** CSS pixels per field texel. The field is blurry by design. */
const FIELD_SCALE = 4;
/** Ink fully evaporates within this long after the last deposit. */
const DRY_MS = 3200;

const VERT = `attribute vec2 aPos;varying vec2 vUv;
void main(){vUv=aPos*0.5+0.5;gl_Position=vec4(aPos,0.0,1.0);}`;

const NOISE = `
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.0-2.0*f);
return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),u.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),u.x),u.y);}`;

// Field update: drift along value noise (the liquid creeps), a slight
// downward pull (it drips), a little diffusion (surface tension rounds it
// off), decay (it dries), then deposit a capsule from the last head
// position to the current one so fast moves leave an unbroken trail.
const SIM = `precision highp float;varying vec2 vUv;
uniform sampler2D uField;uniform vec2 uTexel;uniform float uAspect;
uniform vec2 uA;uniform vec2 uB;uniform float uRadius;uniform float uSplat;
uniform float uDecay;uniform float uSub;uniform float uTime;uniform float uStep;
${NOISE}
float seg(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-7),0.0,1.0);return length(pa-ba*h);}
void main(){
  vec2 q=vUv*vec2(uAspect,1.0)*3.0;
  vec2 drift=vec2(noise(q+vec2(uTime*0.21,0.0)),noise(q+vec2(5.2,uTime*0.17)))-0.5;
  vec2 uv=vUv-drift*uTexel*1.8*uStep+vec2(0.0,uTexel.y*0.2*uStep);
  float c=texture2D(uField,uv).r;
  float n=texture2D(uField,uv+vec2(0.0,uTexel.y)).r+texture2D(uField,uv-vec2(0.0,uTexel.y)).r
         +texture2D(uField,uv+vec2(uTexel.x,0.0)).r+texture2D(uField,uv-vec2(uTexel.x,0.0)).r;
  float v=mix(c,n*0.25,0.2*uStep);
  v=v*uDecay-uSub;
  float d=seg(vUv*vec2(uAspect,1.0),uA,uB);
  v+=uSplat*exp(-(d*d)/(uRadius*uRadius));
  gl_FragColor=vec4(clamp(v,0.0,1.0),0.0,0.0,1.0);
}`;

// Composite: threshold with a slowly moving noise wobble for a live edge,
// treat the field as a dome to refract the layer near the rim, darken the
// inner rim slightly and add a small top-left highlight. Premultiplied out.
const COMP = `precision highp float;varying vec2 vUv;
uniform sampler2D uField;uniform sampler2D uLayer;uniform vec2 uFieldTexel;
uniform float uAspect;uniform float uTime;uniform vec2 uRefract;uniform float uPxPerG;
${NOISE}
void main(){
  vec2 e=uFieldTexel;
  float f=texture2D(uField,vUv).r;
  vec2 g=vec2(texture2D(uField,vUv+vec2(e.x,0.0)).r-texture2D(uField,vUv-vec2(e.x,0.0)).r,
              texture2D(uField,vUv+vec2(0.0,e.y)).r-texture2D(uField,vUv-vec2(0.0,e.y)).r);
  vec2 q=vUv*vec2(uAspect,1.0)*7.0;
  float w=(noise(q+uTime*0.35)+0.5*noise(q*2.3-uTime*0.5))/1.5-0.5;
  float fn=f+w*0.12;
  float aa=max(length(g)*uPxPerG,0.002);
  float m=smoothstep(0.5-aa,0.5+aa,fn);
  if(m<0.002){gl_FragColor=vec4(0.0);return;}
  float h=smoothstep(0.5,1.0,fn);
  float rim=1.0-smoothstep(0.5,0.66,fn);
  vec3 col=texture2D(uLayer,vUv+g*(1.0-h)*uRefract).rgb;
  col*=1.0-rim*0.3;
  vec3 N=normalize(vec3(-g*3.2,1.0));
  vec3 L=normalize(vec3(-0.5,0.62,0.6));
  float spec=pow(max(dot(reflect(-L,N),vec3(0.0,0.0,1.0)),0.0),28.0)*rim;
  col+=vec3(1.0,0.96,0.86)*spec*0.4;
  gl_FragColor=vec4(col*m,m);
}`;

type Uniforms = Record<string, WebGLUniformLocation | null>;

/**
 * Starts the effect, or returns null when WebGL is unavailable (the hero then
 * simply stays as it is).
 */
export function createLiquidReveal(opts: LiquidRevealOptions): LiquidReveal | null {
  const { host, canvas } = opts;
  const gl = canvas.getContext("webgl", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
  });
  if (!gl) return null;

  function compile(type: number, src: string) {
    const s = gl!.createShader(type)!;
    gl!.shaderSource(s, src);
    gl!.compileShader(s);
    if (!gl!.getShaderParameter(s, gl!.COMPILE_STATUS)) throw new Error(gl!.getShaderInfoLog(s) ?? "shader");
    return s;
  }
  function program(frag: string) {
    const p = gl!.createProgram()!;
    gl!.attachShader(p, compile(gl!.VERTEX_SHADER, VERT));
    gl!.attachShader(p, compile(gl!.FRAGMENT_SHADER, frag));
    gl!.bindAttribLocation(p, 0, "aPos");
    gl!.linkProgram(p);
    if (!gl!.getProgramParameter(p, gl!.LINK_STATUS)) throw new Error(gl!.getProgramInfoLog(p) ?? "link");
    const u: Uniforms = {};
    const count = gl!.getProgramParameter(p, gl!.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < count; i++) {
      const name = gl!.getActiveUniform(p, i)!.name;
      u[name] = gl!.getUniformLocation(p, name);
    }
    return { p, u };
  }

  let sim: { p: WebGLProgram; u: Uniforms };
  let comp: { p: WebGLProgram; u: Uniforms };
  try {
    sim = program(SIM);
    comp = program(COMP);
  } catch {
    return null;
  }

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  function makeTex(w: number, h: number, source?: TexImageSource) {
    const t = gl!.createTexture()!;
    gl!.bindTexture(gl!.TEXTURE_2D, t);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
    if (source) gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, source);
    else gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, w, h, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, null);
    return t;
  }

  let W = 0;
  let H = 0;
  let dpr = 1;
  let fw = 0;
  let fh = 0;
  let fields: WebGLTexture[] = [];
  let fbos: WebGLFramebuffer[] = [];
  let cur = 0;
  let layerTex: WebGLTexture | null = null;
  const layerCanvas = document.createElement("canvas");
  const logo = new Image();
  let logoReady = false;

  // The hidden layer: Sigma Chi blue, gold hairlines on the hero's 96px
  // rhythm, and the coat of arms. Baked once per size into a texture.
  function drawLayer() {
    layerCanvas.width = canvas.width;
    layerCanvas.height = canvas.height;
    const x = layerCanvas.getContext("2d");
    if (!x) return;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const L = opts.layout(W, H);
    const bg = x.createRadialGradient(L.cx, L.cy, 0, L.cx, L.cy, Math.max(W, H));
    bg.addColorStop(0, "#0f4b7c");
    bg.addColorStop(0.5, "#00406f");
    bg.addColorStop(1, "#00355f");
    x.fillStyle = bg;
    x.fillRect(0, 0, W, H);
    x.fillStyle = "rgba(255, 210, 79, 0.09)";
    for (let px = 0; px < W; px += 96) x.fillRect(px, 0, 1, H);
    if (logoReady) x.drawImage(logo, L.cx - L.w / 2, L.cy - L.h / 2, L.w, L.h);
    gl!.pixelStorei(gl!.UNPACK_FLIP_Y_WEBGL, true);
    if (layerTex) gl!.deleteTexture(layerTex);
    layerTex = makeTex(0, 0, layerCanvas);
    gl!.pixelStorei(gl!.UNPACK_FLIP_Y_WEBGL, false);
  }

  function resize() {
    const r = host.getBoundingClientRect();
    const nextW = Math.max(1, Math.round(r.width));
    const nextH = Math.max(1, Math.round(r.height));
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
    if (nextW === W && nextH === H && nextDpr === dpr && fields.length) return;
    W = nextW;
    H = nextH;
    dpr = nextDpr;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    fw = Math.ceil(W / FIELD_SCALE);
    fh = Math.ceil(H / FIELD_SCALE);
    fields.forEach((t) => gl!.deleteTexture(t));
    fbos.forEach((f) => gl!.deleteFramebuffer(f));
    fields = [makeTex(fw, fh), makeTex(fw, fh)];
    fbos = fields.map((t) => {
      const f = gl!.createFramebuffer()!;
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, f);
      gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, t, 0);
      gl!.clearColor(0, 0, 0, 1);
      gl!.clear(gl!.COLOR_BUFFER_BIT);
      return f;
    });
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    drawLayer();
    kick();
  }

  // The target is where the input is; the head chases it so the drop has weight.
  const target = { x: 0, y: 0 };
  const head = { x: 0, y: 0 };
  const prevHead = { x: 0, y: 0 };
  let active = false;
  let userTouched = false;
  let lastInk = -1e9;
  let raf = 0;
  let running = false;
  let visible = true;
  let lost = false;
  let last = 0;
  const t0 = performance.now();
  let ghost: { start: number; dur: number } | null = null;
  let introTimer = 0;

  function setTarget(clientX: number, clientY: number, snap: boolean) {
    const r = host.getBoundingClientRect();
    target.x = clientX - r.left;
    target.y = clientY - r.top;
    if (snap) {
      head.x = prevHead.x = target.x;
      head.y = prevHead.y = target.y;
    }
  }

  function onMove(e: PointerEvent) {
    if (e.pointerType === "touch") return;
    userTouched = true;
    ghost = null;
    setTarget(e.clientX, e.clientY, !active);
    active = true;
    kick();
  }
  function onLeave() {
    active = false;
  }
  function onTouch(e: TouchEvent) {
    const t = e.touches[0];
    if (!t) return;
    userTouched = true;
    ghost = null;
    setTarget(t.clientX, t.clientY, e.type === "touchstart");
    active = true;
    kick();
  }

  host.addEventListener("pointermove", onMove, { passive: true });
  host.addEventListener("pointerleave", onLeave, { passive: true });
  host.addEventListener("touchstart", onTouch, { passive: true });
  host.addEventListener("touchmove", onTouch, { passive: true });
  host.addEventListener("touchend", onLeave, { passive: true });
  host.addEventListener("touchcancel", onLeave, { passive: true });

  function ghostPoint(k: number) {
    const L = opts.layout(W, H);
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    return {
      x: L.cx - L.w * 0.75 + L.w * 1.2 * e,
      y: L.cy + L.h * 0.28 - L.h * 0.5 * e - Math.sin(e * Math.PI) * L.h * 0.12,
    };
  }

  if (opts.intro !== false) {
    introTimer = window.setTimeout(() => {
      if (userTouched || W <= 1) return;
      ghost = { start: performance.now(), dur: 1700 };
      const p = ghostPoint(0);
      target.x = head.x = prevHead.x = p.x;
      target.y = head.y = prevHead.y = p.y;
      active = true;
      kick();
    }, opts.introDelay ?? 900);
  }

  function kick() {
    if (!running && visible && !lost && W > 1) {
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }

  function frame(now: number) {
    const g = gl!;
    const dt = Math.min(Math.max(now - last, 0) / 1000, 1 / 20);
    last = now;
    const step = dt * 60;

    if (ghost) {
      const k = Math.min((now - ghost.start) / ghost.dur, 1);
      const p = ghostPoint(k);
      target.x = p.x;
      target.y = p.y;
      if (k >= 1) {
        ghost = null;
        active = false;
      }
    }

    prevHead.x = head.x;
    prevHead.y = head.y;
    const follow = 1 - Math.exp(-dt * 16);
    head.x += (target.x - head.x) * follow;
    head.y += (target.y - head.y) * follow;
    if (active) lastInk = now;

    const time = (now - t0) / 1000;
    const radius = Math.min(Math.max(H * 0.055, 30), 52);

    g.useProgram(sim.p);
    g.bindFramebuffer(g.FRAMEBUFFER, fbos[1 - cur]);
    g.viewport(0, 0, fw, fh);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, fields[cur]);
    g.uniform1i(sim.u.uField, 0);
    g.uniform2f(sim.u.uTexel, 1 / fw, 1 / fh);
    g.uniform1f(sim.u.uAspect, W / H);
    g.uniform2f(sim.u.uA, prevHead.x / H, 1 - prevHead.y / H);
    g.uniform2f(sim.u.uB, head.x / H, 1 - head.y / H);
    g.uniform1f(sim.u.uRadius, radius / H);
    g.uniform1f(sim.u.uSplat, active ? Math.min(step, 2) : 0);
    g.uniform1f(sim.u.uDecay, Math.pow(0.991, step));
    g.uniform1f(sim.u.uSub, 0.0026 * step);
    g.uniform1f(sim.u.uTime, time);
    g.uniform1f(sim.u.uStep, Math.min(step, 2));
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    cur = 1 - cur;

    g.useProgram(comp.p);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, canvas.width, canvas.height);
    g.bindTexture(g.TEXTURE_2D, fields[cur]);
    g.uniform1i(comp.u.uField, 0);
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, layerTex);
    g.uniform1i(comp.u.uLayer, 1);
    g.activeTexture(g.TEXTURE0);
    g.uniform2f(comp.u.uFieldTexel, 1 / fw, 1 / fh);
    g.uniform1f(comp.u.uAspect, W / H);
    g.uniform1f(comp.u.uTime, time);
    g.uniform2f(comp.u.uRefract, 90 / W, 90 / H);
    g.uniform1f(comp.u.uPxPerG, 1 / (2 * FIELD_SCALE * dpr));
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);

    if (!active && !ghost && now - lastInk > DRY_MS) {
      running = false;
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    cancelAnimationFrame(raf);
    running = false;
  }

  // A lost context (GPU reset, too many tabs) just ends the effect.
  function onContextLost(e: Event) {
    e.preventDefault();
    lost = true;
    stop();
  }
  canvas.addEventListener("webglcontextlost", onContextLost);

  const ro = new ResizeObserver(() => resize());
  ro.observe(host);
  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) kick();
    else stop();
  });
  io.observe(host);

  logo.onload = () => {
    logoReady = true;
    if (W > 1 && !lost) drawLayer();
  };
  logo.src = opts.logoSrc;
  resize();

  return {
    destroy() {
      stop();
      window.clearTimeout(introTimer);
      ro.disconnect();
      io.disconnect();
      logo.onload = null;
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onLeave);
      host.removeEventListener("touchstart", onTouch);
      host.removeEventListener("touchmove", onTouch);
      host.removeEventListener("touchend", onLeave);
      host.removeEventListener("touchcancel", onLeave);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      gl!.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
