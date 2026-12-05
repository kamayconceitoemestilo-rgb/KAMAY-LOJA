/**
 * Peça em 3D com WebGL puro: frente e costas viram duas malhas com volume e caimento animado.
 * Precisa de imagens com fundo transparente. Sem dependências externas.
 */
export interface GarmentHandle {
  setYaw(rad: number): void;
  getYaw(): number;
  setZoom(z: number): void;
  setImages(front: string, back?: string): Promise<void>;
  destroy(): void;
}

const VERT = `
attribute vec2 uv;
uniform float yaw, time, side, zoom, sway, aspect;
varying vec2 vUv; varying float vLight;
vec3 surface(vec2 p) {
  float x = (p.x - .5) * 1.714;
  float y = (.5 - p.y) * 2.0;
  // O volume fecha nas laterais do tronco; mangas ficam planas.
  float across = max(0.0, 1.0 - pow(abs(p.x - .5) / .25, 2.0));
  float bulge = .006 + .1 * across * smoothstep(0.0, .25, p.y);
  float wave = sway * .045 * p.y * p.y * sin(p.y * 7.0 - time * 1.7 + p.x * 4.0);
  return vec3(x + sway * .012 * p.y * sin(time * .9), y, side * bulge + wave);
}
void main() {
  vec3 pos = surface(uv);
  vec3 dx = surface(uv + vec2(.01, 0.)) - pos;
  vec3 dy = surface(uv + vec2(0., .01)) - pos;
  vec3 n = normalize(cross(dy, dx)) * side;
  float c = cos(yaw), s = sin(yaw);
  mat3 r = mat3(c, 0., -s, 0., 1., 0., s, 0., c);
  pos = r * pos; n = r * n;
  vLight = .8 + .26 * max(0.0, dot(n, normalize(vec3(-.45, .5, .75))));
  float f = 4.0 / (4.0 - pos.z);
  gl_Position = vec4(pos.x * f * zoom * .98 / aspect, pos.y * f * zoom * .98, -pos.z * .3, 1.0);
  vUv = vec2(side > 0. ? uv.x : 1.0 - uv.x, uv.y);
}`;

const FRAG = `
precision mediump float;
uniform sampler2D tex;
varying vec2 vUv; varying float vLight;
void main() {
  vec4 c = texture2D(tex, vUv);
  if (c.a < .5) discard;
  gl_FragColor = vec4(c.rgb * vLight, 1.0);
}`;

const load = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error(`imagem indisponível: ${src}`));
  img.src = src;
});

export function createGarment(
  canvas: HTMLCanvasElement,
  opts: { animate: boolean; lowPower: boolean; onLost(): void },
): GarmentHandle | null {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, powerPreference: 'low-power' });
  if (!gl) return null;

  const program = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  const [nx, ny] = opts.lowPower ? [28, 34] : [56, 68];
  const verts: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) verts.push(i / nx, j / ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + nx + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, 'uv');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.DEPTH_TEST);

  const U = (n: string) => gl.getUniformLocation(program, n);
  const u = { yaw: U('yaw'), time: U('time'), side: U('side'), zoom: U('zoom'), sway: U('sway'), aspect: U('aspect') };

  const textures: (WebGLTexture | null)[] = [null, null];
  const upload = (img: HTMLImageElement) => {
    const surface = document.createElement('canvas');
    surface.width = surface.height = 1024;
    surface.getContext('2d')!.drawImage(img, 0, 0, 1024, 1024);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, surface);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  };

  let yaw = 0, targetYaw = 0, zoom = 1, targetZoom = 1, raf = 0, visible = true, dead = false, request = 0;

  const draw = (now: number) => {
    raf = 0;
    if (dead) return;
    yaw += (targetYaw - yaw) * (opts.animate ? 0.16 : 1);
    zoom += (targetZoom - zoom) * (opts.animate ? 0.12 : 1);
    const dpr = Math.min(devicePixelRatio || 1, opts.lowPower ? 1.5 : 2);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(u.yaw, yaw);
    gl.uniform1f(u.time, now / 1000);
    gl.uniform1f(u.sway, opts.animate ? 1 : 0);
    // Em palcos estreitos, a largura passa a ser o limite.
    const ratio = w / h || 1;
    gl.uniform1f(u.aspect, ratio);
    gl.uniform1f(u.zoom, zoom * Math.min(1, ratio / 0.857));
    [1, -1].forEach((side, i) => {
      const tex = textures[i] ?? textures[0];
      if (!tex) return;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1f(u.side, side);
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
    });
    const settling = Math.abs(targetYaw - yaw) > 0.001 || Math.abs(targetZoom - zoom) > 0.001;
    if (visible && (opts.animate || settling)) schedule();
  };
  const schedule = () => { if (!raf && !dead) raf = requestAnimationFrame(draw); };

  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) schedule(); });
  io.observe(canvas);
  const ro = new ResizeObserver(schedule);
  ro.observe(canvas);
  const lost = (e: Event) => { e.preventDefault(); opts.onLost(); };
  canvas.addEventListener('webglcontextlost', lost);

  return {
    setYaw(r) { targetYaw = r; schedule(); },
    getYaw: () => targetYaw,
    setZoom(z) { targetZoom = z; schedule(); },
    async setImages(front, back) {
      const mine = ++request;
      const [f, b] = await Promise.all([load(front), back ? load(back) : Promise.resolve(null)]);
      if (dead || mine !== request) return;
      textures.forEach(t => t && gl.deleteTexture(t));
      textures[0] = upload(f);
      textures[1] = b ? upload(b) : null;
      schedule();
    },
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      io.disconnect(); ro.disconnect();
      canvas.removeEventListener('webglcontextlost', lost);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
