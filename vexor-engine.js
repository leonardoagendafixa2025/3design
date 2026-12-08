/* VEXOR 3D — Real WebGL Engine, Real Polygon Imposition Engine & Compiled PDF/ECMA Topologies */
/* Visualizador 3D em WebGL puro, sem dependências.
   A função é autocontida: o HTML exportado leva uma cópia dela (Function.toString). */
function Viewer3D(canvas) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true, preserveDrawingBuffer: true });
  if (!gl) return null;
  const vs = `attribute vec3 p, n; attribute vec2 r2d;
    uniform mat4 M, VP; uniform vec4 box; uniform float z, rigid;
    varying vec2 uv; varying vec3 nv;
    void main(){ uv = vec2((r2d.x - box.x) / box.z, (r2d.y - box.y) / box.w);
      nv = normalize((M * vec4(n, 0.)).xyz);
      gl_Position = VP * M * vec4(rigid > .5 ? vec3(p.x, p.y, p.z + z) : p, 1.); }`;
  const fs = `precision mediump float; uniform sampler2D ext, int_; uniform float hl;
    varying vec2 uv; varying vec3 nv;
    void main(){ bool f = gl_FrontFacing;
      vec4 c = f ? texture2D(ext, uv) : texture2D(int_, vec2(1. - uv.x, uv.y));
      if(c.a < .5) discard;
      vec3 N = normalize(f ? nv : -nv);
      vec3 L1 = normalize(vec3(-.38,.72,.58)); vec3 L2 = normalize(vec3(.82,.18,-.54)); vec3 V = vec3(0.,0.,1.);
      float diff = .62 + .36*max(dot(N, L1),0.) + .12*max(dot(N, L2),0.);
      float spec = pow(max(dot(reflect(-L1, N), V), 0.), 26.) * .16;
      float rim = pow(1. - min(1., abs(dot(N, V))), 2.6) * .20;
      vec3 col = c.rgb * diff + vec3(spec) + vec3(.12, .42, 1.) * rim;
      if(hl > 1.5) { gl_FragColor = vec4(.36,.74,1.,1.); return; }
      if(hl > .5) col = mix(col, vec3(.80,.0,.42), .38);
      gl_FragColor = vec4(col, 1.); }`;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(pr); gl.useProgram(pr);
  const loc = {}; ['M', 'VP', 'box', 'z', 'rigid', 'ext', 'int_', 'hl'].forEach(k => loc[k] = gl.getUniformLocation(pr, k));
  const aP = gl.getAttribLocation(pr, 'p'), aN = gl.getAttribLocation(pr, 'n'), aR = gl.getAttribLocation(pr, 'r2d');
  [aP, aN, aR].forEach(a => gl.enableVertexAttribArray(a));
  gl.enable(gl.DEPTH_TEST);

  const I = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const mul = (a, b) => { const o = new Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o; };
  const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  const R = (u, a) => { const [x, y, z] = u, c = Math.cos(a), s = Math.sin(a), t = 1 - c;
    return [t*x*x+c, t*x*y+s*z, t*x*z-s*y, 0, t*x*y-s*z, t*y*y+c, t*y*z+s*x, 0, t*x*z+s*y, t*y*z-s*x, t*z*z+c, 0, 0, 0, 0, 1]; };
  const tfm = (M, [x, y, z]) => [M[0]*x + M[4]*y + M[8]*z + M[12], M[1]*x + M[5]*y + M[9]*z + M[13], M[2]*x + M[6]*y + M[10]*z + M[14]];
  const rotV = (M, [x, y, z]) => [M[0]*x + M[4]*y + M[8]*z, M[1]*x + M[5]*y + M[9]*z, M[2]*x + M[6]*y + M[10]*z];
  const ortho = M => {
    const n3 = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
    const cr3 = (a, b) => [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]];
    const x = n3([M[0], M[1], M[2]]), z = n3(cr3(x, [M[4], M[5], M[6]])), y = cr3(z, x);
    return [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, 0, 0, 0, 1];
  };
  const sinc = x => Math.abs(x) < 1e-4 ? 1 - x * x / 6 : Math.sin(x) / x;

  function triangular(pts) {
    const q = pts.filter((p, i) => { const n = pts[(i + 1) % pts.length]; return Math.hypot(p[0] - n[0], p[1] - n[1]) > 1e-5; });
    if (q.length < 3) return [];
    let area = 0; q.forEach((a, i) => { const b = q[(i + 1) % q.length]; area += a[0] * b[1] - b[0] * a[1]; });
    const v = area < 0 ? q.slice().reverse() : q.slice(), out = [];
    const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    let guard = 0;
    while (v.length > 3 && guard++ < 5000) {
      let cut = false;
      for (let i = 0; i < v.length; i++) {
        const a = v[(i + v.length - 1) % v.length], b = v[i], c = v[(i + 1) % v.length];
        if (cr(a, b, c) <= 1e-9) continue;
        if (v.some(p => p !== a && p !== b && p !== c && cr(a, b, p) >= 0 && cr(b, c, p) >= 0 && cr(c, a, p) >= 0)) continue;
        out.push(a, b, c); v.splice(i, 1); cut = true; break;
      }
      if (!cut) v.splice(0, 1);
    }
    out.push(...v);
    for (let i = 0; i + 2 < out.length; i += 3) {
      const a = out[i], b = out[i + 1], c = out[i + 2];
      if (cr([a[0], -a[1]], [b[0], -b[1]], [c[0], -c[1]]) < 0) { out[i + 1] = c; out[i + 2] = b; }
    }
    return out;
  }

  function clipHalf(pts, nx, ny, c) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const da = nx * a[0] + ny * a[1] - c, db = nx * b[0] + ny * b[1] - c;
      if (da >= -1e-6) {
        out.push(a);
        if (db < -1e-6) { const t = da / (da - db); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
      } else if (db >= -1e-6) {
        const t = da / (da - db); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
    }
    return out.filter((p, i) => { const n = out[(i + 1) % out.length]; return Math.hypot(p[0] - n[0], p[1] - n[1]) > 1e-5; });
  }

  function subdividir(pts, o, e, W, N = 22) {
    const rawU = [];
    for (let i = 0; i <= N; i++) rawU.push(i / N * W);
    for (const q of pts) rawU.push(Math.max(0, Math.min(W, (q[0] - o[0]) * e[0] + (q[1] - o[1]) * e[1])));
    rawU.sort((a, b) => a - b);
    const stops = [];
    for (const u of rawU) if (!stops.length || u - stops[stops.length - 1] > 0.25) stops.push(u);
    if (stops.length < 2) return triangular(pts);
    if (Math.abs(stops[stops.length - 1] - W) > 0.25) stops.push(W); else stops[stops.length - 1] = W;
    const tris = [], c0 = o[0] * e[0] + o[1] * e[1];
    for (let i = 0; i < stops.length - 1; i++) {
      let pol = clipHalf(pts, e[0], e[1], c0 + stops[i]);
      if (pol.length < 3) continue;
      pol = clipHalf(pol, -e[0], -e[1], -(c0 + stops[i + 1]));
      if (pol.length >= 3) tris.push(...triangular(pol));
    }
    return tris;
  }

  function densificarContorno(pts, passoMax = 5) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.ceil(d / passoMax));
      for (let j = 0; j < n; j++) out.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
    }
    return out;
  }

  const empacotarRigid = (tris) => {
    const f = new Float32Array(tris.length * 8);
    for (let i = 0; i < tris.length; i++) {
      const [x, y] = tris[i], k = i * 8;
      f[k] = x; f[k + 1] = -y; f[k + 2] = 0;
      f[k + 3] = 0; f[k + 4] = 0; f[k + 5] = 1;
      f[k + 6] = x; f[k + 7] = y;
    }
    return f;
  };

  let panels = [], byId = {}, box = [0, 0, 1, 1], thick = .5, axis = 'z', fold = 1, tear = 0, hl = null, wire = false, pending = 0, spin = false, spinRaf = 0;
  let mainPos = [0, 0, 0], mainRot = [0, 0, 0], extras = [], explode = 0;
  const cam = { rot: mul(R([1, 0, 0], 0.38), R([0, 1, 0], -0.6)), dist: 2.7, panX: 0, panY: 0 };
  const tex = [gl.createTexture(), gl.createTexture()];
  function uploadTex(tObj, i, src) {
    const c = document.createElement('canvas'); c.width = c.height = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE));
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tObj);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }
  function setTexture(i, src) {
    uploadTex(tex[i], i, src);
    draw();
  }

  function compilePanels(m) {
    const rawById = {}; m.panels.forEach(p => rawById[p.id] = p);
    const curvedAncestor = p => !!(p.arch || p.curve || (p.parent && rawById[p.parent] && curvedAncestor(rawById[p.parent])));
    const list = m.panels.map(p => {
      const hasCurve = curvedAncestor(p);
      let tris = null, wirePts = null, buf = gl.createBuffer(), wbuf = gl.createBuffer(), data = null, wdata = null;
      if (hasCurve) {
        const ax = p.arch ? { o: p.arch.o, e: p.arch.e, w: p.arch.w }
          : (p.curve ? { o: p.curve.h0, e: p.curve.e, w: p.curve.len }
          : null);
        tris = ax ? subdividir(p.pts, ax.o, ax.e, ax.w, 22) : triangular(p.pts);
        wirePts = densificarContorno(p.pts, 6);
        data = new Float32Array(tris.length * 8);
        wdata = new Float32Array(wirePts.length * 8);
      } else {
        const tPts = triangular(p.pts);
        data = empacotarRigid(tPts);
        wdata = empacotarRigid(p.pts);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, wbuf); gl.bufferData(gl.ARRAY_BUFFER, wdata, gl.STATIC_DRAW);
      }
      let u = null, h = null;
      if (p.hinge) {
        const a = [p.hinge[0][0], -p.hinge[0][1]], b = [p.hinge[1][0], -p.hinge[1][1]];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]); u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len, 0]; h = a;
        const cx = p.ref ? p.ref[0] : p.pts.reduce((s, q) => s + q[0], 0) / p.pts.length;
        const cy = p.ref ? -p.ref[1] : -p.pts.reduce((s, q) => s + q[1], 0) / p.pts.length;
        if (u[0] * (cy - a[1]) - u[1] * (cx - a[0]) > 0) u = [-u[0], -u[1], 0];
      }
      return { ...p, curved: hasCurve, tris, wirePts, buf, wbuf, data, wdata, n: data.length / 8, wn: wdata.length / 8, u, h };
    });
    const mapId = {}; list.forEach(p => mapId[p.id] = p);
    return { list, mapId };
  }

  function setModel(m) {
    panels.forEach(p => { gl.deleteBuffer(p.buf); gl.deleteBuffer(p.wbuf); });
    const res = compilePanels(m);
    panels = res.list; byId = res.mapId;
    box = m.box; thick = m.thickness; axis = m.axis; draw();
  }

  function setExtras(list) {
    for (const ex of extras) {
      ex.panels.forEach(p => { gl.deleteBuffer(p.buf); gl.deleteBuffer(p.wbuf); });
      ex.tex.forEach(t => gl.deleteTexture(t));
    }
    extras = (list || []).map((item, idx) => {
      const res = compilePanels(item.model);
      const t0 = gl.createTexture(), t1 = gl.createTexture();
      if (item.ext) uploadTex(t0, 0, item.ext);
      if (item.int) uploadTex(t1, 1, item.int);
      return {
        panels: res.list, byId: res.mapId,
        box: item.model.box, thick: item.model.thickness, axis: item.model.axis,
        tex: [t0, t1], pos: item.pos || [0, 0, 0], rot: item.rot || [0, 0, 0],
        idx: idx + 1, visible: item.visible !== false
      };
    });
    draw();
  }

  const evalArch3D = (arch, x2d, y2d, k) => {
    const a = k * arch.alpha;
    const dx = x2d - arch.o[0], dy = y2d - arch.o[1];
    const s = dx * arch.e[0] + dy * arch.e[1], u = Math.max(0, Math.min(1, s / arch.w));
    const remX = dx - s * arch.e[0], remY = dy - s * arch.e[1];
    const phi = (u - 0.5) * 2 * a;
    const ch = 0.5 * arch.w * (sinc(a) + (2 * u - 1) * sinc(phi));
    const bulge = arch.w * a * u * (1 - u) * sinc(a * u) * sinc(a * (1 - u));
    return [arch.o[0] + ch * arch.e[0] + remX, -(arch.o[1] + ch * arch.e[1] + remY), bulge];
  };

  const sampleCurve = (arr, u) => {
    for (let i = 0; i < arr.length - 1; i++) {
      if (u <= arr[i + 1][0]) {
        const t = (u - arr[i][0]) / Math.max(1e-6, arr[i + 1][0] - arr[i][0]);
        return arr[i][1] + Math.max(0, Math.min(1, t)) * (arr[i + 1][1] - arr[i][1]);
      }
    }
    return arr[arr.length - 1]?.[1] || 0;
  };

  const sampleArr = (arr, u) => {
    const f = Math.max(0, Math.min(1, u)) * (arr.length - 1);
    const i = Math.min(arr.length - 2, Math.floor(f));
    return arr[i] + (f - i) * (arr[i + 1] - arr[i]);
  };

  const foldK = p => {
    if (!p.parent) {
      let k = Math.min(1, Math.max(0, fold / 0.45));
      return k * k * (3 - 2 * k);
    }
    let k = Math.min(1, Math.max(0, (fold - p.stage[0]) / (p.stage[1] - p.stage[0] || 1)));
    return k * k * (3 - 2 * k);
  };

  function matrices(kMap) {
    const map = {};
    for (let pass = 0; pass < panels.length; pass++) for (const p of panels) {
      if (map[p.id]) continue;
      if (!p.parent) { map[p.id] = I(); continue; }
      if (!map[p.parent]) continue;
      const k = kMap[p.id], par = byId[p.parent];
      const ang = p.tear ? (tear * (p.tearAngle ?? -105) * Math.min(1, fold * 1.25)) : (k * p.angle);
      const hp = par.arch ? evalArch3D(par.arch, p.hinge[0][0], p.hinge[0][1], kMap[par.id]) : [p.h[0], p.h[1], 0];
      const local = mul(T(hp[0], hp[1], hp[2]), mul(R(p.u, ang * Math.PI / 180), T(-p.h[0], -p.h[1], 0)));
      map[p.id] = mul(map[p.parent], local);
    }
    return map;
  }

  function evalPosAndBasis(p, x2d, y2d, map, kMap) {
    const M = map[p.id], k = kMap[p.id];
    if (!p.curve) {
      const loc = p.arch ? evalArch3D(p.arch, x2d, y2d, k) : [x2d, -y2d, 0];
      return { pos: tfm(M, loc), archZ: p.arch ? loc[2] : 0, M };
    }
    const c = p.curve, u = Math.max(0, Math.min(1, ((x2d - c.h0[0]) * c.e[0] + (y2d - c.h0[1]) * c.e[1]) / c.len));
    const sC = sampleCurve(c.pts, u);
    const cx = c.h0[0] + u * c.len * c.e[0] + sC * c.nIn[0], cy = c.h0[1] + u * c.len * c.e[1] + sC * c.nIn[1];
    const d = (x2d - c.h0[0]) * c.nIn[0] + (y2d - c.h0[1]) * c.nIn[1] - sC;
    const par = byId[p.parent];
    let P0, nDir, zIn, archZ = 0;
    if (!par.curve) {
      const rp = evalPosAndBasis(par, cx, cy, map, kMap);
      P0 = rp.pos; archZ = rp.archZ;
      nDir = rotV(map[par.id], [c.nIn[0], -c.nIn[1], 0]);
      zIn = rotV(map[par.id], [0, 0, -1]);
    } else {
      const rp = evalPosAndBasis(par, cx, cy, map, kMap);
      P0 = rp.pos; archZ = rp.archZ;
      const sg = c.nIn[0] * par.curve.nIn[0] + c.nIn[1] * par.curve.nIn[1] >= 0 ? 1 : -1;
      nDir = [sg * rp.outN[0], sg * rp.outN[1], sg * rp.outN[2]];
      zIn = rp.outZin;
    }
    const ang = (p.tear ? (tear * (p.tearAngle ?? -105) * Math.min(1, fold * 1.25)) : (k * p.angle)) * Math.PI / 180;
    const cosA = Math.cos(ang), sinA = Math.sin(ang);
    let dn = d * cosA, dz = d * sinA;
    if (p.pillowCap) {
      const dMax = sampleArr(p.pillowCap.dMax, u);
      const gapZ = Math.max(0, 2 * Math.abs(archZ) - (p.layer ? 0.6 : 0));
      const zReach = Math.min(dMax, gapZ);
      const ratio = dMax > 1e-3 ? zReach / dMax : 1;
      const scaleZ = 1 - Math.abs(sinA) * (1 - ratio);
      const tNorm = dMax > 1e-3 ? Math.max(0, Math.min(1, d / dMax)) : 0;
      const bow = 0.35 * Math.sqrt(Math.max(0, dMax * dMax - zReach * zReach)) * Math.sin(Math.PI * tNorm) * Math.abs(sinA);
      dn = d * cosA - bow;
      dz = d * scaleZ * sinA;
    }
    return {
      pos: [P0[0] + dn * nDir[0] + dz * zIn[0], P0[1] + dn * nDir[1] + dz * zIn[1], P0[2] + dn * nDir[2] + dz * zIn[2]],
      archZ,
      outN: [cosA * nDir[0] + sinA * zIn[0], cosA * nDir[1] + sinA * zIn[1], cosA * nDir[2] + sinA * zIn[2]],
      outZin: [-sinA * nDir[0] + cosA * zIn[0], -sinA * nDir[1] + cosA * zIn[1], -sinA * nDir[2] + cosA * zIn[2]]
    };
  }

  function render() {
    pending = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!panels.length) return;

    const foldK = p => {
      if (p.tear) return Math.min(1, fold * 1.25);
      let k = Math.min(1, Math.max(0, (fold - p.stage[0]) / (p.stage[1] - p.stage[0] || 1)));
      return k * k * (3 - 2 * k);
    };
    const matricesOf = (list, mapId, kMap) => {
      const out = {};
      const mOf = id => {
        if (out[id]) return out[id];
        const p = mapId[id]; if (!p.parent) return out[id] = I();
        const par = mapId[p.parent];
        if (p.zipAfter && par?.parent) return out[id] = mOf(par.parent);
        if (p.zipStrip && p.hinge) {
          const [h0, h1] = [[p.hinge[0][0], -p.hinge[0][1]], [p.hinge[1][0], -p.hinge[1][1]]];
          const p0 = h0[1] <= h1[1] ? h0 : h1, p1 = h0[1] <= h1[1] ? h1 : h0; // p0 = fundo, p1 = topo
          const vx = p1[0] - p0[0], vy = p1[1] - p0[1], vl = Math.hypot(vx, vy) || 1;
          const ax = [vy / vl, -vx / vl, 0];
          const ang = tear * 115 * Math.min(1, fold * 1.25);
          const locM = mul(T(p0[0], p0[1], 0), mul(R(ax, ang * Math.PI / 180), T(-p0[0], -p0[1], 0)));
          return out[id] = mul(mOf(p.parent), locM);
        }
        const k = kMap[id], ang = p.tear ? (tear * (p.tearAngle ?? -105) * Math.min(1, fold * 1.25)) : (k * p.angle);
        const locM = mul(T(p.h[0], p.h[1], 0), mul(R(p.u, ang * Math.PI / 180), T(-p.h[0], -p.h[1], 0)));
        return out[id] = mul(mOf(p.parent), locM);
      };
      list.forEach(p => mOf(p.id)); return out;
    };
    const xformBase = (ax, pos, rot, expIdx) => {
      const b0 = ax === 'y' ? R([1, 0, 0], Math.PI / 2) : I();
      const [rx, ry, rz] = rot || [0, 0, 0];
      const rM = mul(R([0, 0, 1], rz * Math.PI / 180), mul(R([0, 1, 0], ry * Math.PI / 180), R([1, 0, 0], rx * Math.PI / 180)));
      const [px, py, pz] = pos || [0, 0, 0];
      const expY = expIdx ? explode * 110 * expIdx : 0;
      return mul(T(px, py + expY, pz), mul(rM, b0));
    };

    const parts = [
      { panels, byId, box, thick, axis, tex, pos: mainPos, rot: mainRot, expIdx: 0, isMain: true },
      ...extras.filter(ex => ex.visible).map(ex => ({ ...ex, expIdx: ex.idx, isMain: false }))
    ];

    const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    const accBox = v => { for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], v[i]); mx[i] = Math.max(mx[i], v[i]); } };

    for (const pt of parts) {
      const kMap = {}; pt.panels.forEach(p => kMap[p.id] = foldK(p));
      pt.map = matricesOf(pt.panels, pt.byId, kMap);
      pt.base = xformBase(pt.axis, pt.pos, pt.rot, pt.expIdx);
      for (const p of pt.panels) {
        if (p.curved) {
          for (let i = 0; i < p.tris.length; i += 3) {
            const [a2, b2, c2] = [p.tris[i], p.tris[i + 1], p.tris[i + 2]];
            const A = evalPosAndBasis(p, a2[0], a2[1], pt.map, kMap).pos;
            const B = evalPosAndBasis(p, b2[0], b2[1], pt.map, kMap).pos;
            const C = evalPosAndBasis(p, c2[0], c2[1], pt.map, kMap).pos;
            let nx = (B[1]-A[1])*(C[2]-A[2]) - (B[2]-A[2])*(C[1]-A[1]);
            let ny = (B[2]-A[2])*(C[0]-A[0]) - (B[0]-A[0])*(C[2]-A[2]);
            let nz = (B[0]-A[0])*(C[1]-A[1]) - (B[1]-A[1])*(C[0]-A[0]);
            const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
            const off = p.layer * Math.max(pt.thick * 0.6, 0.2) * Math.min(1, fold * 3);
            const pts3 = [A, B, C], pts2 = [a2, b2, c2];
            for (let j = 0; j < 3; j++) {
              const k = (i + j) * 8;
              const px = pts3[j][0] - nx * off, py = pts3[j][1] - ny * off, pz = pts3[j][2] - nz * off;
              p.data[k] = px; p.data[k + 1] = py; p.data[k + 2] = pz;
              p.data[k + 3] = nx; p.data[k + 4] = ny; p.data[k + 5] = nz;
              p.data[k + 6] = pts2[j][0]; p.data[k + 7] = pts2[j][1];
              accBox(tfm(pt.base, [px, py, pz]));
            }
          }
          if (wire && p.wirePts) {
            for (let i = 0; i < p.wirePts.length; i++) {
              const q = p.wirePts[i], ptPos = evalPosAndBasis(p, q[0], q[1], pt.map, kMap).pos, k = i * 8;
              p.wdata[k] = ptPos[0]; p.wdata[k + 1] = ptPos[1]; p.wdata[k + 2] = ptPos[2];
              p.wdata[k + 3] = 0; p.wdata[k + 4] = 0; p.wdata[k + 5] = 1;
              p.wdata[k + 6] = q[0]; p.wdata[k + 7] = q[1];
            }
          }
        } else {
          const M = mul(pt.base, pt.map[p.id]);
          for (const [x, y] of p.pts) accBox(tfm(M, [x, -y, 0]));
        }
      }
    }

    const c = [0, 1, 2].map(i => (mn[i] + mx[i]) / 2);
    const radius = Math.max(1, Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2);
    const asp = w / h, f = 1 / Math.tan(0.32), d = radius * cam.dist * 1.45 / Math.min(1, asp);
    const near = radius * .05, far = d + radius * 40;
    const proj = [f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
    const view = mul(T(cam.panX * radius, cam.panY * radius, -d), mul(cam.rot, T(-c[0], -c[1], -c[2])));
    gl.uniformMatrix4fv(loc.VP, false, mul(proj, view));
    gl.uniform1i(loc.ext, 0); gl.uniform1i(loc.int_, 1);

    const bindInterleaved = (b) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(aN, 3, gl.FLOAT, false, 32, 12);
      gl.vertexAttribPointer(aR, 2, gl.FLOAT, false, 32, 24);
    };

    for (const pt of parts) {
      gl.uniform4fv(loc.box, pt.box);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pt.tex[0]);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, pt.tex[1]);
      for (const p of pt.panels) {
        const isHl = pt.isMain && hl === p.id;
        if (p.curved) {
          gl.uniformMatrix4fv(loc.M, false, pt.base);
          gl.uniform1f(loc.z, 0); gl.uniform1f(loc.rigid, 0);
          if (wire) {
            gl.bindBuffer(gl.ARRAY_BUFFER, p.wbuf); gl.bufferData(gl.ARRAY_BUFFER, p.wdata, gl.DYNAMIC_DRAW);
            bindInterleaved(p.wbuf); gl.uniform1f(loc.hl, isHl ? 1 : 2);
            gl.drawArrays(gl.LINE_LOOP, 0, p.wn);
          } else {
            gl.bindBuffer(gl.ARRAY_BUFFER, p.buf); gl.bufferData(gl.ARRAY_BUFFER, p.data, gl.DYNAMIC_DRAW);
            bindInterleaved(p.buf); gl.uniform1f(loc.hl, isHl ? 1 : 0);
            gl.drawArrays(gl.TRIANGLES, 0, p.n);
          }
        } else {
          gl.uniformMatrix4fv(loc.M, false, mul(pt.base, pt.map[p.id]));
          gl.uniform1f(loc.z, -p.layer * Math.max(pt.thick, radius * .0025) * Math.min(1, fold * 3));
          gl.uniform1f(loc.rigid, 1);
          if (wire) {
            bindInterleaved(p.wbuf); gl.uniform1f(loc.hl, isHl ? 1 : 2);
            gl.drawArrays(gl.LINE_LOOP, 0, p.wn);
          } else {
            bindInterleaved(p.buf); gl.uniform1f(loc.hl, isHl ? 1 : 0);
            gl.drawArrays(gl.TRIANGLES, 0, p.n);
          }
        }
      }
    }
  }
  function draw() { if (!pending) pending = requestAnimationFrame(render); }

  const ptr = new Map(); let pinch = 0;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    if (spin) { spin = false; cancelAnimationFrame(spinRaf); canvas.dispatchEvent(new CustomEvent('spinstop')); }
    canvas.setPointerCapture(e.pointerId);
    const isPan = e.button === 2 || e.button === 1;
    ptr.set(e.pointerId, [e.clientX, e.clientY, isPan]);
    if (isPan) canvas.style.cursor = 'move';
  });
  const up = e => { ptr.delete(e.pointerId); pinch = 0; canvas.style.cursor = 'grab'; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointermove', e => {
    const o = ptr.get(e.pointerId); if (!o) return;
    const isPan = o[2] || !!(e.buttons & 6);
    ptr.set(e.pointerId, [e.clientX, e.clientY, isPan]);
    if (ptr.size === 1) {
      const dx = e.clientX - o[0], dy = e.clientY - o[1];
      if (isPan) {
        const ch = Math.max(1, canvas.clientHeight), asp = Math.max(.2, canvas.clientWidth / ch);
        const px2pan = (2 * cam.dist * 1.45 / Math.min(1, asp)) * Math.tan(0.32) / ch;
        cam.panX += dx * px2pan;
        cam.panY -= dy * px2pan;
        canvas.style.cursor = 'move';
      } else {
        cam.rot = ortho(mul(R([1, 0, 0], dy * .011), mul(R([0, 1, 0], dx * .011), cam.rot)));
      }
    }
    else { const [a, b] = [...ptr.values()], dd = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) cam.dist = Math.max(1, Math.min(9, cam.dist * pinch / dd)); pinch = dd; }
    draw();
  });
  canvas.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); cam.dist = Math.max(1, Math.min(9, cam.dist * Math.exp(e.deltaY * .001))); draw(); }, { passive: false });
  canvas.tabIndex = 0;
  canvas.addEventListener('keydown', e => {
    const k = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, -.1], ArrowDown: [0, .1] }[e.key];
    if (k) cam.rot = ortho(mul(R([1, 0, 0], k[1]), mul(R([0, 1, 0], k[0]), cam.rot)));
    else if (e.key === '+' || e.key === '=') cam.dist *= .9;
    else if (e.key === '-') cam.dist *= 1.1; else return;
    e.preventDefault(); draw();
  });
  new ResizeObserver(draw).observe(canvas);
  return {
    setModel, setTexture, setExtras, draw,
    setTransform(pos, rot) { mainPos = pos || [0, 0, 0]; mainRot = rot || [0, 0, 0]; draw(); },
    setExplode(v) { explode = v || 0; draw(); },
    setFold(v) { fold = v; draw(); },
    setTear(v) { tear = v; draw(); },
    setHighlight(id) { if (hl !== id) { hl = id; draw(); } },
    setWireframe(w) { wire = !!w; draw(); },
    setSpin(on) {
      spin = !!on; cancelAnimationFrame(spinRaf);
      if (spin) {
        const loop = () => { if (!spin) return; cam.rot = ortho(mul(R([0, 1, 0], .008), cam.rot)); draw(); spinRaf = requestAnimationFrame(loop); };
        spinRaf = requestAnimationFrame(loop);
      }
    },
    zoom(f) { cam.dist = Math.max(1.1, Math.min(7.5, cam.dist * f)); draw(); },
    setView(yaw, pitch) { cam.rot = mul(R([1, 0, 0], pitch), R([0, 1, 0], yaw)); cam.dist = 2.7; cam.panX = 0; cam.panY = 0; draw(); },
    snapshot() { render(); return canvas.toDataURL('image/png'); }
  };
}

/* Motor de Imposição Inteligente e Otimização de Folha (estilo ArtiosCAD / Prinect).
   Coordenadas em mm: X para direita, Y para baixo. Pinça na borda inferior (Y máximo). */

const Imposicao = (() => {
  const FOLHAS_PADRAO = [
    { id: 'bb', nome: 'BB / B1 Brasil (660 × 960 mm)', w: 960, h: 660 },
    { id: 'b1', nome: 'B1 Cheio (700 × 1000 mm)', w: 1000, h: 700 },
    { id: '64x88', nome: 'Folha 640 × 880 mm', w: 880, h: 640 },
    { id: 'b2', nome: 'B2 / Meia Folha (500 × 700 mm)', w: 700, h: 500 },
    { id: 'mbb', nome: 'Meia BB (480 × 660 mm)', w: 660, h: 480 },
    { id: 'sra3p', nome: 'SRA3+ Digital (330 × 480 mm)', w: 480, h: 330 },
    { id: 'sra3', nome: 'SRA3 (320 × 450 mm)', w: 450, h: 320 },
    { id: 'b0', nome: 'B0 Cartonagem (1000 × 1400 mm)', w: 1400, h: 1000 },
    { id: 'ond', nome: 'Chapa Ondulado (800 × 1200 mm)', w: 1200, h: 800 },
    { id: 'custom', nome: 'Personalizado', w: 960, h: 660 }
  ];

  /* Simplificação Douglas-Peucker para acelerar colisão mantendo precisão sub-milimétrica */
  function simplificar(pts, tol = 0.25) {
    if (pts.length <= 4) return pts;
    const sq = tol * tol;
    const distSeg = (p, a, b) => {
      let x = a[0], y = a[1], dx = b[0] - x, dy = b[1] - y;
      if (dx || dy) {
        const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
        if (t > 1) { x = b[0]; y = b[1]; }
        else if (t > 0) { x += dx * t; y += dy * t; }
      }
      return (p[0] - x) ** 2 + (p[1] - y) ** 2;
    };
    const keep = new Uint8Array(pts.length);
    keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [i, j] = stack.pop();
      let maxD = 0, idx = -1;
      for (let k = i + 1; k < j; k++) {
        const d = distSeg(pts[k], pts[i], pts[j]);
        if (d > maxD) { maxD = d; idx = k; }
      }
      if (maxD > sq && idx > 0) { keep[idx] = 1; stack.push([i, idx], [idx, j]); }
    }
    const out = pts.filter((_, i) => keep[i]);
    return out.length >= 3 ? out : pts;
  }

  function polyMeta(pts) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, signed2 = 0, cx = 0, cy = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      minX = Math.min(minX, a[0]); minY = Math.min(minY, a[1]);
      maxX = Math.max(maxX, a[0]); maxY = Math.max(maxY, a[1]);
      const cr = a[0] * b[1] - b[0] * a[1];
      signed2 += cr;
      cx += (a[0] + b[0]) * cr;
      cy += (a[1] + b[1]) * cr;
    }
    const area = Math.abs(signed2) / 2;
    if (area > 1e-6) {
      const f = 1 / (3 * signed2);
      cx *= f; cy *= f;
    } else {
      cx = (minX + maxX) / 2; cy = (minY + maxY) / 2;
    }
    const isRect = pts.length === 4 && Math.abs(area - (maxX - minX) * (maxY - minY)) < 0.05;
    return { pts, minX, minY, maxX, maxY, area, cx, cy, isRect };
  }

  /* Transforma um ponto (x, y) da caixa normalizada (0..w0, 0..h0) para ângulo 0/90/180/270 */
  function rotPt(x, y, w0, h0, ang) {
    if (ang === 90) return [h0 - y, x];
    if (ang === 180) return [w0 - x, h0 - y];
    if (ang === 270) return [y, w0 - x];
    return [x, y];
  }

  /* Prepara peça normalizada com suas 4 orientações ortogonais e comprimentos de corte/vinco */
  function prepararPeca(paineis, geo, desenhos = []) {
    if (!paineis?.length || !geo) return null;
    const bx = geo.bbox.x, by = geo.bbox.y, w0 = geo.bbox.w, h0 = geo.bbox.h;
    if (!(w0 > 0 && h0 > 0)) return null;

    const shift = ([x, y]) => [x - bx, y - by];
    const basePolys = paineis.map(p => simplificar(p.pts.map(shift), 1.0)).filter(pts => pts.length >= 3);
    const cuts = geo.cortes.map(([a, b]) => [shift(a), shift(b)]);
    const creases = geo.vincos.map(([a, b]) => [shift(a), shift(b)]);
    const perfs = (geo.picotes || []).map(([a, b]) => [shift(a), shift(b)]);

    /* Inclui desenhos manuais em corte/vinco na exportação da folha */
    for (const d of desenhos) {
      if (d.camada === 'note') continue;
      const dst = d.camada === 'cut' ? cuts : creases;
      if (d.tipo === 'line') dst.push([shift(d.a), shift(d.b)]);
      else if (d.tipo === 'rect') {
        const p = [shift(d.a), shift([d.b[0], d.a[1]]), shift(d.b), shift([d.a[0], d.b[1]])];
        for (let i = 0; i < 4; i++) dst.push([p[i], p[(i + 1) % 4]]);
      } else if (d.tipo === 'circle') {
        const c = shift(d.a), r = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]), N = 24;
        for (let i = 0; i < N; i++) {
          const a1 = i / N * Math.PI * 2, a2 = (i + 1) / N * Math.PI * 2;
          dst.push([[c[0] + r * Math.cos(a1), c[1] + r * Math.sin(a1)], [c[0] + r * Math.cos(a2), c[1] + r * Math.sin(a2)]]);
        }
      }
    }

    const lenSum = list => list.reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
    const orientacoes = {};
    for (const ang of [0, 90, 180, 270]) {
      const w = ang % 180 ? h0 : w0, h = ang % 180 ? w0 : h0;
      const tr = ([x, y]) => rotPt(x, y, w0, h0, ang);
      orientacoes[ang] = {
        ang, w, h,
        polys: basePolys.map(pts => polyMeta(pts.map(tr))),
        rawPolys: paineis.map(p => p.pts.map(q => tr(shift(q)))),
        cuts: cuts.map(([a, b]) => [tr(a), tr(b)]),
        creases: creases.map(([a, b]) => [tr(a), tr(b)]),
        perfs: perfs.map(([a, b]) => [tr(a), tr(b)])
      };
    }
    return {
      w0, h0, area: geo.area,
      cutLen: lenSum(cuts), creaseLen: lenSum(creases),
      orientacoes
    };
  }

  /* ---------- Geometria exata de colisão e distância entre polígonos ---------- */
  function pointInPolyStrict(px, py, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const ax = pts[i][0], ay = pts[i][1], bx = pts[j][0], by = pts[j][1];
      /* Se o ponto cai em cima da borda, não conta como estritamente interno */
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      if (l2 > 1e-9) {
        const t = ((px - ax) * dx + (py - ay) * dy) / l2;
        if (t >= -1e-4 && t <= 1 + 1e-4 && Math.abs((px - ax) * dy - (py - ay) * dx) <= 1e-3 * Math.sqrt(l2)) return false;
      }
      if ((ay > py) !== (by > py) && px < (bx - ax) * (py - ay) / (by - ay) + ax) inside = !inside;
    }
    return inside;
  }

  function segProperCross(ax, ay, bx, by, cx, cy, dx, dy) {
    const abx = bx - ax, aby = by - ay, cdx = dx - cx, cdy = dy - cy;
    const den = abx * cdy - aby * cdx;
    if (Math.abs(den) < 1e-9) return false;
    const acx = cx - ax, acy = cy - ay;
    const t = (acx * cdy - acy * cdx) / den;
    const u = (acx * aby - acy * abx) / den;
    return t > 1e-4 && t < 1 - 1e-4 && u > 1e-4 && u < 1 - 1e-4;
  }

  function segDistSq(ax, ay, bx, by, cx, cy, dx, dy) {
    const ptSeg = (px, py, x1, y1, x2, y2) => {
      const vx = x2 - x1, vy = y2 - y1, l2 = vx * vx + vy * vy;
      const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / l2)) : 0;
      const dx_ = px - (x1 + vx * t), dy_ = py - (y1 + vy * t);
      return dx_ * dx_ + dy_ * dy_;
    };
    return Math.min(
      ptSeg(ax, ay, cx, cy, dx, dy), ptSeg(bx, by, cx, cy, dx, dy),
      ptSeg(cx, cy, ax, ay, bx, by), ptSeg(dx, dy, ax, ay, bx, by)
    );
  }

  function polysConflict(A, dxA, dyA, B, dxB, dyB, gap) {
    const ox = dxB - dxA, oy = dyB - dyA;
    const bx0 = B.minX + ox, bx1 = B.maxX + ox, by0 = B.minY + oy, by1 = B.maxY + oy;
    const tol = gap - 1e-3;
    if (A.maxX + tol <= bx0 || bx1 + tol <= A.minX ||
        A.maxY + tol <= by0 || by1 + tol <= A.minY) return false;
    if (A.isRect && B.isRect) {
      const dx = Math.max(0, bx0 - A.maxX, A.minX - bx1);
      const dy = Math.max(0, by0 - A.maxY, A.minY - by1);
      if (dx === 0 && dy === 0) return A.maxX > bx0 + 1e-3 && bx1 > A.minX + 1e-3 && A.maxY > by0 + 1e-3 && by1 > A.minY + 1e-3;
      return gap > 1e-3 && (dx * dx + dy * dy) < tol * tol;
    }

    const pa = A.pts, pb = B.pts;
    /* 1. Sobreposição de interior (mesmo se gap === 0) */
    if (pointInPolyStrict(A.cx - ox, A.cy - oy, pb) || pointInPolyStrict(B.cx + ox, B.cy + oy, pa)) return true;
    for (let i = 0; i < pa.length; i++) {
      const a1 = pa[i], a2 = pa[(i + 1) % pa.length];
      if (pointInPolyStrict((a1[0] + a2[0]) / 2 - ox, (a1[1] + a2[1]) / 2 - oy, pb)) return true;
      if (pointInPolyStrict(a1[0] - ox, a1[1] - oy, pb)) return true;
    }
    for (let j = 0; j < pb.length; j++) {
      const b1 = pb[j], b2 = pb[(j + 1) % pb.length];
      if (pointInPolyStrict((b1[0] + b2[0]) / 2 + ox, (b1[1] + b2[1]) / 2 + oy, pa)) return true;
      if (pointInPolyStrict(b1[0] + ox, b1[1] + oy, pa)) return true;
    }
    /* 2. Cruzamento próprio de arestas ou distância < gap */
    const gapSq = gap > 1e-3 ? (gap - 1e-3) ** 2 : 0;
    for (let i = 0; i < pa.length; i++) {
      const a1 = pa[i], a2 = pa[(i + 1) % pa.length];
      const ax = a1[0], ay = a1[1], bx = a2[0], by = a2[1];
      for (let j = 0; j < pb.length; j++) {
        const b1 = pb[j], b2 = pb[(j + 1) % pb.length];
        const cx = b1[0] + ox, cy = b1[1] + oy, dx = b2[0] + ox, dy = b2[1] + oy;
        if (segProperCross(ax, ay, bx, by, cx, cy, dx, dy)) return true;
        if (gapSq > 0 && segDistSq(ax, ay, bx, by, cx, cy, dx, dy) < gapSq) return true;
      }
    }
    return false;
  }

  function shapesCollide(S1, x1, y1, S2, x2, y2, gap) {
    const tol = gap - 1e-3;
    if (x1 + S1.w + tol <= x2 || x2 + S2.w + tol <= x1 ||
        y1 + S1.h + tol <= y2 || y2 + S2.h + tol <= y1) return false;
    for (const A of S1.polys)
      for (const B of S2.polys)
        if (polysConflict(A, x1, y1, B, x2, y2, gap)) return true;
    return false;
  }

  function groupCollides(items, S, x, y, gap) {
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (shapesCollide(it.s, it.x, it.y, S, x, y, gap)) return true;
    }
    return false;
  }

  /* Encontra o menor deslocamento válido garantindo que o retorno 'a' esteja sempre livre de colisão */
  function minValidPos(testFn, loFree, hiColl) {
    let a = loFree, b = hiColl;
    for (let i = 0; i < 12; i++) {
      const m = (a + b) / 2;
      if (testFn(m)) b = m;
      else a = m;
    }
    return a;
  }

  /* Desliza movGroup contra fixGroup ao longo de um eixo (dx ou dy) encontrando o menor passo positivo >= start */
  function minStepGroup(fixGroup, movGroup, axis, fixOffset, gap, maxSpan) {
    const test = d => {
      const ox = axis === 'x' ? d : fixOffset, oy = axis === 'y' ? d : fixOffset;
      for (const m of movGroup) if (groupCollides(fixGroup, m.s, m.x + ox, m.y + oy, gap)) return true;
      return false;
    };
    const coarse = Math.max(1.5, maxSpan / 28);
    let d = 0, lastColl = -1;
    while (d <= maxSpan + coarse) {
      if (test(d)) lastColl = d;
      else if (lastColl >= 0 || d === 0) break;
      d += coarse;
    }
    if (lastColl < 0) return 0;
    return minValidPos(test, d, lastColl);
  }

  /* Encontra o menor passo periódico para repetir uma linha horizontalmente */
  function stepRowX(S, gap) {
    return minStepGroup([{ s: S, x: 0, y: 0 }], [{ s: S, x: 0, y: 0 }], 'x', 0, gap, S.w + gap);
  }

  /* Encontra todos os contatos apertados possíveis de S2 (ang2) ao redor de S1 (ang1) em (0, 0) */
  function findTightPairs(S1, S2, gap) {
    const cand = [];
    const stepY = Math.max(4, (S1.h + S2.h) / 22);
    const stepX = Math.max(4, (S1.w + S2.w) / 22);
    const xBound = S1.w + gap + 0.5, xNegBound = -S2.w - gap - 0.5;
    const yBound = S1.h + gap + 0.5, yNegBound = -S2.h - gap - 0.5;

    const record = (dx, dy) => {
      const minX = Math.min(0, dx), maxX = Math.max(S1.w, dx + S2.w);
      const minY = Math.min(0, dy), maxY = Math.max(S1.h, dy + S2.h);
      const w = maxX - minX, h = maxY - minY;
      cand.push({
        items: [
          { s: S1, x: -minX, y: -minY },
          { s: S2, x: dx - minX, y: dy - minY }
        ],
        w, h, area: w * h
      });
    };

    /* Deduplica coordenadas preservando alinhamentos estruturais exatos */
    const addSample = (map, v, lo, hi, q = 1.0) => {
      if (v < lo || v > hi) return;
      const k = Math.round(v / q);
      if (!map.has(k)) map.set(k, +v.toFixed(2));
    };

    const yMap = new Map();
    [0, S1.h - S2.h, S1.h + gap, -S2.h - gap].forEach(v => addSample(yMap, v, yNegBound - 1, yBound + 1, 0.25));
    for (const p1 of S1.polys) for (const p2 of S2.polys) {
      addSample(yMap, p1.minY - p2.maxY - gap, yNegBound - 1, yBound + 1, 0.5);
      addSample(yMap, p1.maxY - p2.minY + gap, yNegBound - 1, yBound + 1, 0.5);
    }
    for (let y = -S2.h; y <= S1.h; y += stepY) addSample(yMap, y, yNegBound - 1, yBound + 1, 1.5);
    for (const dy of yMap.values()) {
      let prevX = xNegBound - stepX, prevC = false;
      for (let x = xNegBound; x <= xBound; x += stepX) {
        const c = shapesCollide(S1, 0, 0, S2, x, dy, gap);
        if (!c && prevC) record(minValidPos(v => shapesCollide(S1, 0, 0, S2, v, dy, gap), x, prevX), dy);
        if (c && !prevC && x > xNegBound) record(minValidPos(v => shapesCollide(S1, 0, 0, S2, v, dy, gap), prevX, x), dy);
        prevX = x; prevC = c;
      }
      if (prevC) record(xBound, dy);
    }

    const xMap = new Map();
    [0, S1.w - S2.w, S1.w + gap, -S2.w - gap].forEach(v => addSample(xMap, v, xNegBound - 1, xBound + 1, 0.25));
    for (const p1 of S1.polys) for (const p2 of S2.polys) {
      addSample(xMap, p1.minX - p2.maxX - gap, xNegBound - 1, xBound + 1, 0.5);
      addSample(xMap, p1.maxX - p2.minX + gap, xNegBound - 1, xBound + 1, 0.5);
    }
    for (let x = -S2.w; x <= S1.w; x += stepX) addSample(xMap, x, xNegBound - 1, xBound + 1, 1.5);
    for (const dx of xMap.values()) {
      let prevY = yNegBound - stepY, prevC = false;
      for (let y = yNegBound; y <= yBound; y += stepY) {
        const c = shapesCollide(S1, 0, 0, S2, dx, y, gap);
        if (!c && prevC) record(dx, minValidPos(v => shapesCollide(S1, 0, 0, S2, dx, v, gap), y, prevY));
        if (c && !prevC && y > yNegBound) record(dx, minValidPos(v => shapesCollide(S1, 0, 0, S2, dx, v, gap), prevY, y));
        prevY = y; prevC = c;
      }
    }

    /* Seleciona até 12 candidatos diversos: menor área, menor largura e menor altura */
    const top = [];
    const pick = (list, n) => {
      let added = 0;
      for (const c of list) {
        const dup = top.some(t => Math.abs(t.items[1].x - t.items[0].x - (c.items[1].x - c.items[0].x)) < 3 &&
          Math.abs(t.items[1].y - t.items[0].y - (c.items[1].y - c.items[0].y)) < 3);
        if (!dup) { top.push(c); if (++added >= n) break; }
      }
    };
    pick([...cand].sort((a, b) => a.area - b.area), 5);
    pick([...cand].sort((a, b) => a.w - b.w || a.h - b.h), 4);
    pick([...cand].sort((a, b) => a.h - b.h || a.w - b.w), 3);
    return top;
  }

  /* Repete uma unidade (1 peça ou par) em grade periódica com defasagem e coleta todas as peças que cabem na área útil */
  function tileUnit(unitItems, stepX, stepY, shiftX, shiftY, uw, uh, ux0, uy0) {
    const out = [];
    const maxR = Math.ceil((uh + stepY * 2) / Math.max(1, stepY)) + 1;
    const maxC = Math.ceil((uw + stepX * 2) / Math.max(1, stepX)) + 2;
    for (let r = -1; r <= maxR; r++) {
      const rowShiftX = r % 2 !== 0 ? shiftX : 0;
      for (let c = -2; c <= maxC; c++) {
        const colShiftY = c % 2 !== 0 ? shiftY : 0;
        const bx = c * stepX + rowShiftX;
        const by = r * stepY + colShiftY;
        for (const it of unitItems) {
          const x = bx + it.x, y = by + it.y;
          if (x >= -0.05 && y >= -0.05 && x + it.s.w <= uw + 0.05 && y + it.s.h <= uh + 0.05) {
            out.push({ s: it.s, x: ux0 + x, y: uy0 + y });
          }
        }
      }
    }
    return out;
  }

  /* Tenta encaixar peças extras nas bordas livres (aproveitamento misto ou pocket fill) */
  function greedyFill(existing, orients, uw, uh, ux0, uy0, gap) {
    const res = existing.map(p => ({ ...p }));
    const step = Math.max(14, Math.min(...orients.map(o => Math.min(o.w, o.h))) / 3.5);
    for (const S of orients) {
      if (S.w > uw + 0.05 || S.h > uh + 0.05) continue;
      for (let y = uy0 + uh - S.h; y >= uy0 - 0.01; y -= step) {
        for (let x = ux0; x <= ux0 + uw - S.w + 0.01; x += step) {
          if (!groupCollides(res, S, x, y, gap)) {
            let fx = x, fy = y;
            for (const d of [8, 2, 0.5]) {
              while (fy + d <= uy0 + uh - S.h && !groupCollides(res, S, fx, fy + d, gap)) fy += d;
              while (fx - d >= ux0 && !groupCollides(res, S, fx - d, fy, gap)) fx -= d;
            }
            res.push({ s: S, x: fx, y: fy });
          }
        }
      }
    }
    return res;
  }

  /* Centraliza horizontalmente o conjunto dentro da área útil e encosta na pinça (ou centraliza verticalmente) */
  function alignPlacements(list, ux0, uy0, uw, uh, centerVert) {
    if (!list.length) return list;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of list) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x + p.s.w);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y + p.s.h);
    }
    const dx = ux0 + (uw - (maxX - minX)) / 2 - minX;
    const dy = centerVert ? (uy0 + (uh - (maxY - minY)) / 2 - minY) : (uy0 + uh - maxY);
    return list.map(p => ({ ...p, x: p.x + dx, y: p.y + dy }));
  }

  /* Desduplicação de segmentos colineares sobrepostos (para faca única / economia de corte) */
  function mesclarSegmentos(segs, tol = 0.08) {
    const grupos = new Map(), unicos = [];
    for (const [a, b] of segs) {
      let dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
      if (len < 1e-4) continue;
      let ux = dx / len, uy = dy / len;
      if (ux < -1e-6 || (Math.abs(ux) <= 1e-6 && uy < 0)) { ux = -ux; uy = -uy; }
      const ang = Math.round(Math.atan2(uy, ux) * 1800);
      const off = ux * a[1] - uy * a[0];
      let g = null;
      for (const da of [0, -1, 1]) {
        for (const cand of grupos.get(ang + da) || []) {
          if (Math.abs(ux * a[1] - uy * a[0] - cand.off) < tol && Math.abs(ux * b[1] - uy * b[0] - cand.off) < tol) {
            g = cand; break;
          }
        }
        if (g) break;
      }
      if (!g) {
        g = { ux, uy, off, items: [] };
        if (!grupos.has(ang)) grupos.set(ang, []);
        grupos.get(ang).push(g);
      }
      const ta = a[0] * g.ux + a[1] * g.uy, tb = b[0] * g.ux + b[1] * g.uy;
      g.items.push(ta <= tb ? [ta, tb, a, b] : [tb, ta, b, a]);
    }
    for (const lista of grupos.values()) {
      for (const g of lista) {
        g.items.sort((u, v) => u[0] - v[0]);
        let cur = null;
        for (const [t0, t1, p0, p1] of g.items) {
          if (cur && t0 <= cur.t1 + tol) {
            if (t1 > cur.t1) { cur.t1 = t1; cur.b = p1; }
          } else {
            if (cur) unicos.push([cur.a, cur.b]);
            cur = { t0, t1, a: p0, b: p1 };
          }
        }
        if (cur) unicos.push([cur.a, cur.b]);
      }
    }
    return unicos;
  }

  /* Calcula métricas reais da folha imposta (mesclagem de cortes pesados feita sob demanda no top ranking) */
  function avaliarLayout(id, titulo, desc, peca, poses, cfg, calcularDedup = false) {
    const areaFolha = cfg.sheetW * cfg.sheetH;
    const areaUtil = (cfg.sheetW - cfg.margL - cfg.margR) * (cfg.sheetH - cfg.margT - cfg.gripper);
    const count = poses.length;
    const areaPecas = count * peca.area;
    const aprov = areaFolha > 0 ? (areaPecas / areaFolha) * 100 : 0;
    const aprovUtil = areaUtil > 0 ? (areaPecas / areaUtil) * 100 : 0;
    let rawCutLen = count * peca.cutLen, mergedCutLen = rawCutLen;
    if (calcularDedup && cfg.dedup && count > 0) {
      const allCuts = [];
      for (const p of poses) for (const [a, b] of p.s.cuts) allCuts.push([[a[0] + p.x, a[1] + p.y], [b[0] + p.x, b[1] + p.y]]);
      const merged = mesclarSegmentos(allCuts);
      mergedCutLen = merged.reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
    }
    const bbox = poses.reduce((b, p) => ({
      x0: Math.min(b.x0, p.x), y0: Math.min(b.y0, p.y),
      x1: Math.max(b.x1, p.x + p.s.w), y1: Math.max(b.y1, p.y + p.s.h)
    }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    return {
      id, titulo, desc, count, poses, aprov, aprovUtil,
      rawCutLen, mergedCutLen, creaseLen: count * peca.creaseLen,
      bbox
    };
  }

  /* Executa todas as estratégias industriais e devolve o ranking ordenado */
  function otimizar(peca, cfg, comNearMiss = true, cache = new Map()) {
    const uw = cfg.sheetW - cfg.margL - cfg.margR;
    const uh = cfg.sheetH - cfg.margT - cfg.gripper;
    const ux0 = cfg.margL, uy0 = cfg.margT;
    if (!peca || uw <= 1 || uh <= 1) return { layouts: [], nearMiss: null };

    const allowed = cfg.grain === '0_only' ? [0]
      : cfg.grain === '0_180' ? [0, 180]
      : cfg.grain === '90_270' ? [90, 270]
      : [0, 90, 180, 270];
    const gap = Math.max(0, cfg.gap);
    const layouts = [];
    const getPairs = (a1, a2) => {
      const key = `${a1},${a2},${gap.toFixed(2)}`;
      if (!cache.has(key)) cache.set(key, findTightPairs(peca.orientacoes[a1], peca.orientacoes[a2], gap));
      return cache.get(key);
    };

    const pushLayout = (id, titulo, desc, rawPoses) => {
      if (!rawPoses.length) return;
      const aligned = alignPlacements(rawPoses, ux0, uy0, uw, uh, cfg.centerVert);
      layouts.push(avaliarLayout(id, titulo, desc, peca, aligned, cfg, false));
    };

    /* 1. Grade Reta & Escalonada para cada ângulo permitido (0° e 90°) */
    for (const ang of allowed.filter(a => a === 0 || a === 90)) {
      const S = peca.orientacoes[ang];
      const sx = stepRowX(S, gap);
      const sySimple = minStepGroup([{ s: S, x: 0, y: 0 }], [{ s: S, x: 0, y: 0 }], 'y', 0, gap, S.h + gap);
      const cols = Math.floor((uw - S.w + 0.05) / sx) + 1;
      const rows = Math.floor((uh - S.h + 0.05) / sySimple) + 1;
      if (cols > 0 && rows > 0) {
        pushLayout(`grid_${ang}`, `Grade reta ${ang}°`, `${cols} col × ${rows} lin (passo ${sx.toFixed(1)}×${sySimple.toFixed(1)} mm)`,
          tileUnit([{ s: S, x: 0, y: 0 }], sx, sySimple, 0, 0, uw, uh, ux0, uy0));
      }

      /* Escalonado (tijolo) mesmo sentido */
      const rowFix = [-1, 0, 1].map(k => ({ s: S, x: k * sx, y: 0 }));
      let bestStag = { sy: sySimple, shift: 0 };
      for (let f = 0; f < 8; f++) {
        const sh = (f / 8) * sx;
        const sy = minStepGroup(rowFix, [{ s: S, x: sh, y: 0 }], 'y', 0, gap, S.h + gap);
        if (sy < bestStag.sy - 0.1) bestStag = { sy, shift: sh };
      }
      if (bestStag.sy < sySimple - 0.3) {
        pushLayout(`stag_${ang}`, `Escalonado ${ang}°`, `Linhas defasadas em ${bestStag.shift.toFixed(1)} mm`,
          tileUnit([{ s: S, x: 0, y: 0 }], sx, bestStag.sy, bestStag.shift, 0, uw, uh, ux0, uy0));
      }
    }

    /* 2. Linhas Alternadas (Cabeça-com-Pé 0°/180°, 180°/0°, 90°/270° e 270°/90°) */
    const paresOpostos = [[0, 180], [180, 0], [90, 270], [270, 90]].filter(([a, b]) => allowed.includes(a) && allowed.includes(b));
    for (const [a1, a2] of paresOpostos) {
      const S1 = peca.orientacoes[a1], S2 = peca.orientacoes[a2];
      const sxMin = stepRowX(S1, gap);
      const sxCands = [sxMin];
      const maxColsAlt = Math.floor((uw - S1.w + 0.05) / sxMin) + 1;
      for (let cols = Math.min(maxColsAlt, 10); cols >= 2; cols--) {
        for (const denom of [cols - 0.5, cols - 0.25, cols - 1]) {
          if (denom <= 0.5) continue;
          const sxSpread = (uw - S1.w - 0.1) / denom;
          if (sxSpread > sxMin + 1 && sxSpread <= sxMin + S2.w * 1.15) {
            if (!sxCands.some(v => Math.abs(v - sxSpread) < 2)) sxCands.push(sxSpread);
          }
        }
      }
      if (S1.w + gap > sxMin + 1 && !sxCands.some(v => Math.abs(v - (S1.w + gap)) < 2)) sxCands.push(S1.w + gap);

      for (const sx of sxCands.slice(0, 14)) {
        const row0 = [-1, 0, 1, 2].map(k => ({ s: S1, x: k * sx, y: 0 }));
        let bestH = { sy: Infinity, sh: 0 };
        for (let f = 0; f < 24; f++) {
          const sh = (f / 24) * sx;
          const row1 = [0, 1].map(k => ({ s: S2, x: k * sx + sh, y: 0 }));
          const sy = minStepGroup(row0, row1, 'y', 0, gap, S1.h + S2.h + gap);
          if (sy < bestH.sy) bestH = { sy, sh };
        }
        const pairUnit = [
          { s: S1, x: 0, y: 0 },
          { s: S2, x: bestH.sh, y: bestH.sy }
        ];
        const row1 = [-1, 0, 1, 2].map(k => ({ s: S2, x: k * sx + bestH.sh, y: bestH.sy }));
        const row2 = [0, 1].map(k => ({ s: S1, x: k * sx, y: 0 }));
        const stepPairY = minStepGroup([...row0, ...row1], row2, 'y', 0, gap, bestH.sy + S2.h + S1.h + gap);
        if (Number.isFinite(bestH.sy) && stepPairY > 1) {
          pushLayout(`altrow_${a1}_${Math.round(sx)}`, `Cabeça-com-pé ${a1}°/${a2}° (linhas)`,
            `Linhas alternadas passo X=${sx.toFixed(1)}, Y=${bestH.sy.toFixed(1)} / ${(stepPairY - bestH.sy).toFixed(1)} mm`,
            tileUnit(pairUnit, sx, stepPairY, 0, 0, uw, uh, ux0, uy0));
        }
      }

      /* Colunas alternadas */
      const syMin = minStepGroup([{ s: S1, x: 0, y: 0 }], [{ s: S1, x: 0, y: 0 }], 'y', 0, gap, S1.h + gap);
      const syCands = [syMin];
      const maxRowsAlt = Math.floor((uh - S1.h + 0.05) / syMin) + 1;
      for (let rows = Math.min(maxRowsAlt, 10); rows >= 2; rows--) {
        for (const denom of [rows - 0.5, rows - 0.25, rows - 1]) {
          if (denom <= 0.5) continue;
          const sySpread = (uh - S1.h - 0.1) / denom;
          if (sySpread > syMin + 1 && sySpread <= syMin + S2.h * 1.15) {
            if (!syCands.some(v => Math.abs(v - sySpread) < 2)) syCands.push(sySpread);
          }
        }
      }
      if (S1.h + gap > syMin + 1 && !syCands.some(v => Math.abs(v - (S1.h + gap)) < 2)) syCands.push(S1.h + gap);

      for (const sy of syCands.slice(0, 14)) {
        const col0 = [-1, 0, 1, 2].map(k => ({ s: S1, x: 0, y: k * sy }));
        let bestV = { sx: Infinity, sh: 0 };
        for (let f = 0; f < 24; f++) {
          const sh = (f / 24) * sy;
          const col1 = [0, 1].map(k => ({ s: S2, x: 0, y: k * sy + sh }));
          const sxC = minStepGroup(col0, col1, 'x', 0, gap, S1.w + S2.w + gap);
          if (sxC < bestV.sx) bestV = { sx: sxC, sh };
        }
        const pairCol = [{ s: S1, x: 0, y: 0 }, { s: S2, x: bestV.sx, y: bestV.sh }];
        const col1 = [-1, 0, 1, 2].map(k => ({ s: S2, x: bestV.sx, y: k * sy + bestV.sh }));
        const col2 = [0, 1].map(k => ({ s: S1, x: 0, y: k * sy }));
        const stepPairX = minStepGroup([...col0, ...col1], col2, 'x', 0, gap, bestV.sx + S2.w + S1.w + gap);
        if (Number.isFinite(bestV.sx) && stepPairX > 1) {
          pushLayout(`altcol_${a1}_${Math.round(sy)}`, `Cabeça-com-pé ${a1}°/${a2}° (colunas)`,
            `Colunas alternadas passo Y=${sy.toFixed(1)}, X=${bestV.sx.toFixed(1)} / ${(stepPairX - bestV.sx).toFixed(1)} mm`,
            tileUnit(pairCol, stepPairX, sy, 0, 0, uw, uh, ux0, uy0));
        }
      }
    }

    /* 3. Encaixe Profundo 2-Up (Interlocking Twin Lattice — busca geométrica em 2D) */
    const paresEncaixe = [...paresOpostos];
    if (comNearMiss && cfg.grain === 'free') paresEncaixe.push([0, 90], [0, 270]);
    for (const [a1, a2] of paresEncaixe) {
      const topPairs = getPairs(a1, a2);
      let bestLattice = null;
      for (const pair of (comNearMiss ? topPairs : topPairs.slice(0, 3))) {
        const px = minStepGroup(pair.items, pair.items, 'x', 0, gap, pair.w + gap);
        const rowPairs = [-1, 0, 1].flatMap(k => pair.items.map(it => ({ s: it.s, x: it.x + k * px, y: it.y })));
        for (const sh of [0, px * 0.25, px * 0.5, px * 0.75]) {
          const py = minStepGroup(rowPairs, pair.items.map(it => ({ ...it, x: it.x + sh })), 'y', 0, gap, pair.h + gap);
          const poses = tileUnit(pair.items, px, py, sh, 0, uw, uh, ux0, uy0);
          if (!bestLattice || poses.length > bestLattice.poses.length ||
            (poses.length === bestLattice.poses.length && px * py < bestLattice.cellArea)) {
            bestLattice = { poses, cellArea: px * py, px, py, sh, a1, a2 };
          }
        }
        /* Também repete primeiro no eixo Y e depois empilha no eixo X */
        const pyV = minStepGroup(pair.items, pair.items, 'y', 0, gap, pair.h + gap);
        const colPairs = [-1, 0, 1].flatMap(k => pair.items.map(it => ({ s: it.s, x: it.x, y: it.y + k * pyV })));
        for (const shY of [0, pyV * 0.5]) {
          const pxV = minStepGroup(colPairs, pair.items.map(it => ({ ...it, y: it.y + shY })), 'x', 0, gap, pair.w + gap);
          const poses = tileUnit(pair.items, pxV, pyV, 0, shY, uw, uh, ux0, uy0);
          if (!bestLattice || poses.length > bestLattice.poses.length ||
            (poses.length === bestLattice.poses.length && pxV * pyV < bestLattice.cellArea)) {
            bestLattice = { poses, cellArea: pxV * pyV, px: pxV, py: pyV, sh: shY, a1, a2 };
          }
        }
      }
      if (bestLattice?.poses.length) {
        pushLayout(`pair_${a1}_${a2}`, `Par intertravado (${a1}°+${a2}°)`,
          `Encaixe de casal com célula periódica ${bestLattice.px.toFixed(1)}×${bestLattice.py.toFixed(1)} mm`,
          bestLattice.poses);
      }
    }

    /* 4. Layouts Híbridos / Mistos (ArtiosCAD Guillotine Split + Preenchimento de Sobras) */
    if (layouts.length && allowed.length > 1) {
      if (comNearMiss) {
        const orients = allowed.map(a => peca.orientacoes[a]);
        const topBase = [...layouts].sort((a, b) => b.count - a.count || b.aprov - a.aprov)[0];
        const filled = greedyFill(topBase.poses, orients, uw, uh, ux0, uy0, gap);
        if (filled.length > topBase.count) {
          pushLayout('mixed_fill', `Misto inteligente (aproveitamento de sobra)`,
            `${topBase.titulo} + ${filled.length - topBase.count} peça(s) encaixada(s) na apara`, filled);
        }
      }

      /* Corte guilhotina horizontal ou vertical: N colunas/linhas a 0° + resto a 90° */
      if (cfg.grain === 'free') {
        const S0 = peca.orientacoes[0], S90 = peca.orientacoes[90];
        const sx0 = stepRowX(S0, gap), sy0 = minStepGroup([{ s: S0, x: 0, y: 0 }], [{ s: S0, x: 0, y: 0 }], 'y', 0, gap, S0.h + gap);
        const sx90 = stepRowX(S90, gap), sy90 = minStepGroup([{ s: S90, x: 0, y: 0 }], [{ s: S90, x: 0, y: 0 }], 'y', 0, gap, S90.h + gap);
        const maxCols = Math.floor((uw - S0.w + 0.05) / sx0) + 1;
        for (let c = 1; c < maxCols; c++) {
          const usedW = (c - 1) * sx0 + S0.w + gap, remW = uw - usedW;
          if (remW < S90.w - 0.05) continue;
          const left = tileUnit([{ s: S0, x: 0, y: 0 }], sx0, sy0, 0, 0, usedW - gap, uh, ux0, uy0);
          const right = tileUnit([{ s: S90, x: 0, y: 0 }], sx90, sy90, 0, 0, remW, uh, ux0 + usedW, uy0);
          if (left.length && right.length) {
            pushLayout(`split_x_${c}`, `Misto guilhotina (${c} col 0° + resto 90°)`,
              `${left.length} em pé + ${right.length} giradas na lateral`, [...left, ...right]);
          }
        }
        const maxRows = Math.floor((uh - S0.h + 0.05) / sy0) + 1;
        for (let r = 1; r < maxRows; r++) {
          const usedH = (r - 1) * sy0 + S0.h + gap, remH = uh - usedH;
          if (remH < S90.h - 0.05) continue;
          const top = tileUnit([{ s: S0, x: 0, y: 0 }], sx0, sy0, 0, 0, uw, usedH - gap, ux0, uy0);
          const bot = tileUnit([{ s: S90, x: 0, y: 0 }], sx90, sy90, 0, 0, uw, remH, ux0, uy0 + usedH);
          if (top.length && bot.length) {
            pushLayout(`split_y_${r}`, `Misto guilhotina (${r} lin 0° + resto 90°)`,
              `${top.length} na base + ${bot.length} giradas no topo`, [...top, ...bot]);
          }
        }
      }
    }

    /* Caso extremo: tenta ao menos 1 peça se nenhum tiling coube (por exemplo, uma única peça girada) */
    if (!layouts.length) {
      for (const ang of allowed) {
        const S = peca.orientacoes[ang];
        if (S.w <= uw + 0.05 && S.h <= uh + 0.05) {
          pushLayout(`single_${ang}`, `Peça única (${ang}°)`, '1 peça por folha', [{ s: S, x: ux0, y: uy0 }]);
          break;
        }
      }
    }

    /* Desduplica layouts e calcula métricas de faca única apenas para os 6 melhores */
    const bArea = l => (l.bbox.x1 - l.bbox.x0) * (l.bbox.y1 - l.bbox.y0);
    layouts.sort((a, b) => b.count - a.count || b.aprov - a.aprov || bArea(a) - bArea(b));
    const unicos = [];
    for (const l of layouts) {
      const mesmo = unicos.some(u => u.count === l.count && Math.abs(u.aprov - l.aprov) < 0.05 &&
        u.poses.length === l.poses.length && u.poses[0]?.s.ang === l.poses[0]?.s.ang &&
        Math.abs(u.bbox.x1 - u.bbox.x0 - (l.bbox.x1 - l.bbox.x0)) < 1);
      if (!mesmo) unicos.push(cfg.dedup ? avaliarLayout(l.id, l.titulo, l.desc, peca, l.poses, cfg, true) : l);
      if (unicos.length >= 6) break;
    }
    if (cfg.dedup) unicos.sort((a, b) => b.count - a.count || b.aprov - a.aprov || a.mergedCutLen - b.mergedCutLen);

    /* Análise Near-Miss (estilo ArtiosCAD): verifica quanto falta para caber +peças */
    let nearMiss = null;
    if (comNearMiss && unicos.length) {
      const melhor = unicos[0];
      const testar = (dW, dH, gNovo) => {
        const r = otimizar(peca, { ...cfg, sheetW: cfg.sheetW + dW, sheetH: cfg.sheetH + dH, gap: gNovo, dedup: false }, false, cache);
        return r.layouts[0]?.count || 0;
      };
      const dicas = [];
      if (gap > 0.5 && testar(0, 0, Math.max(0, gap - 2.5)) > melhor.count) {
        let a = Math.max(0, gap - 2.5), b = gap;
        for (let i = 0; i < 4; i++) { const m = (a + b) / 2; if (testar(0, 0, m) > melhor.count) a = m; else b = m; }
        const gGanho = Math.floor(a * 10) / 10;
        const nGanho = testar(0, 0, gGanho) - melhor.count;
        if (nGanho > 0) dicas.push(`Reduzindo a calha de ${gap.toFixed(1)} para ${gGanho.toFixed(1)} mm cabem +${nGanho} peça(s).`);
      }
      if (testar(16, 0, gap) > melhor.count) {
        let a = 0, b = 16;
        for (let i = 0; i < 4; i++) { const m = (a + b) / 2; if (testar(m, 0, gap) > melhor.count) b = m; else a = m; }
        const nGanho = testar(Math.ceil(b * 10) / 10, 0, gap) - melhor.count;
        if (b <= 15 && nGanho > 0) dicas.push(`Faltaram ${b.toFixed(1)} mm na largura útil da folha para ganhar +${nGanho} peça(s).`);
      }
      if (testar(0, 16, gap) > melhor.count) {
        let a = 0, b = 16;
        for (let i = 0; i < 4; i++) { const m = (a + b) / 2; if (testar(0, m, gap) > melhor.count) b = m; else a = m; }
        const nGanho = testar(0, Math.ceil(b * 10) / 10, gap) - melhor.count;
        if (b <= 15 && nGanho > 0) dicas.push(`Faltaram ${b.toFixed(1)} mm na altura útil (pinça/margem) para ganhar +${nGanho} peça(s).`);
      }
      if (dicas.length) nearMiss = dicas[0];
    }

    return { layouts: unicos, nearMiss };
  }

  /* Empacotamento de kits completos (Caixa + Berço + Luva) na mesma folha */
  function otimizarConjunto(itens, cfg) {
    const uW = cfg.sheetW - cfg.margL - cfg.margR;
    const uH = cfg.sheetH - cfg.margT - cfg.gripper;
    const gap = cfg.gap || 0;
    if (uW <= 0 || uH <= 0 || !itens?.length) return { layouts: [], nearMiss: null };

    const angsPermitidos = cfg.grain === '0_180' ? [0] : cfg.grain === '90_270' ? [90] : cfg.grain === '0_only' ? [0] : [0, 90];

    const tentarOrdem = (ordem) => {
      // Shelf packing: cada prateleira tem { y, h, x }
      let shelves = [], poses = [], kits = 0;
      const tentarColocar = (shList, item) => {
        let best = null;
        for (const ang of angsPermitidos) {
          const s = item.peca.orientacoes[ang];
          if (!s || s.w > uW + 1e-4 || s.h > uH + 1e-4) continue;
          // Tenta encaixar em prateleira existente
          for (let i = 0; i < shList.length; i++) {
            const sh = shList[i];
            const nx = sh.x === 0 ? 0 : sh.x + gap;
            if (nx + s.w <= uW + 1e-4 && s.h <= sh.h + 1e-4) {
              const score = (sh.h - s.h) * 1000 + nx;
              if (!best || score < best.score) best = { shIdx: i, x: nx, y: sh.y, ang, s, score };
            }
          }
          // Ou abre nova prateleira abaixo
          const topY = shList.length ? shList[shList.length - 1].y + shList[shList.length - 1].h + gap : 0;
          if (topY + s.h <= uH + 1e-4) {
            const score = 1e6 + topY * 10 + s.h;
            if (!best || score < best.score) best = { shIdx: -1, x: 0, y: topY, ang, s, score };
          }
        }
        return best;
      };

      while (kits < 200) {
        const shCopy = shelves.map(sh => ({ ...sh }));
        const kitPoses = [];
        let ok = true;
        for (const item of ordem) {
          const b = tentarColocar(shCopy, item);
          if (!b) { ok = false; break; }
          if (b.shIdx >= 0) shCopy[b.shIdx].x = b.x + b.s.w;
          else shCopy.push({ y: b.y, h: b.s.h, x: b.x + b.s.w });
          kitPoses.push({
            x: b.x, y: b.y, ang: b.ang, s: b.s,
            area: item.peca.area, cutLen: item.peca.cutLen, creaseLen: item.peca.creaseLen,
            pecaNome: item.nome
          });
        }
        if (!ok) break;
        shelves = shCopy;
        poses.push(...kitPoses);
        kits++;
      }
      if (!poses.length) return null;
      const maxX = Math.max(...poses.map(p => p.x + p.s.w));
      const maxY = Math.max(...poses.map(p => p.y + p.s.h));
      const offX = cfg.margL + Math.max(0, (uW - maxX) / 2);
      const offY = cfg.margT + (cfg.centerVert ? Math.max(0, (uH - maxY) / 2) : Math.max(0, uH - maxY));
      const finalPoses = poses.map(p => ({ ...p, x: p.x + offX, y: p.y + offY }));
      return {
        nome: `Kit combinado (${kits} kit${kits > 1 ? 's' : ''} · ${finalPoses.length} peças)`,
        poses: finalPoses,
        count: finalPoses.length,
        kits,
        maxY
      };
    };

    const porArea = [...itens].sort((a, b) => b.peca.area - a.peca.area);
    const porAlt = [...itens].sort((a, b) => Math.max(b.peca.w0, b.peca.h0) - Math.max(a.peca.w0, a.peca.h0));
    const cands = [tentarOrdem(porArea), tentarOrdem(porAlt), tentarOrdem(itens)].filter(Boolean);
    if (!cands.length) return { layouts: [], nearMiss: null };
    cands.sort((a, b) => b.kits - a.kits || a.maxY - b.maxY);
    return { layouts: [cands[0]], nearMiss: null };
  }

  return { FOLHAS_PADRAO, prepararPeca, otimizar, otimizarConjunto, mesclarSegmentos };
})();

window.VEXOR_VIEWER3D = Viewer3D;
window.VEXOR_IMPOSICAO = Imposicao;
window.VEXOR_MODELS = [{"key":"pdf_crashlock","code":"FACA REAL • PDF","title":"Cartucho Fundo Automático","subtitle":"4 painéis + fundo automático 45° + tampa tuck-in","area":86362.52,"dims":{"L":100,"W":80,"D":151},"bbox":{"x":20,"y":20,"w":374.5,"h":304.5},"box":[17,17,380.5,310.5],"thickness":0.55,"axis":"z","yaw":-0.58,"pitch":0.35,"panelCount":15,"segCount":94,"panels":[{"id":"p5","nome":"Painel 5","pts":[[35.001849111111106,269.50184577777776],[35.001849111111106,119.00184338888886],[135.00184666666664,119.00184338888886],[135.00184666666664,269.50184577777776]],"parent":null,"hinge":null,"ref":null,"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p8","nome":"Painel 8","pts":[[35.001849111111106,269.50184577777776],[20.001847361111107,251.62554097222218],[20.001847361111107,124.50184297222219],[35.001849111111106,119.50184238888886]],"parent":"p5","hinge":[[35.001849111111106,119.50184238888886],[35.001849111111106,269.50184577777776]],"ref":[34.95184911111111,194.5018440833333],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p6","nome":"Painel 6","pts":[[135.00184666666664,269.50184577777776],[135.00184666666664,119.50184238888886],[215.00184894444445,119.50184238888886],[215.00184894444445,269.50184577777776]],"parent":"p5","hinge":[[135.00184666666664,119.50184238888886],[135.00184666666664,269.50184577777776]],"ref":[135.05184666666665,194.5018440833333],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p9","nome":"Painel 9","pts":[[215.00184894444445,269.50184577777776],[215.00184894444445,119.50184238888886],[315.0018500277778,119.50184238888886],[315.0018500277778,269.50184577777776]],"parent":"p6","hinge":[[215.00184894444445,119.50184238888886],[215.00184894444445,269.50184577777776]],"ref":[215.05184894444446,194.5018440833333],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p7","nome":"Painel 7","pts":[[315.0018500277778,269.50184577777776],[315.0018500277778,119.50184238888886],[394.50184624999997,119.50184238888886],[394.50184624999997,269.50184577777776]],"parent":"p9","hinge":[[315.0018500277778,119.50184238888886],[315.0018500277778,269.50184577777776]],"ref":[315.0518500277778,194.5018440833333],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p13","nome":"Painel 13","pts":[[215.00184894444445,269.50184577777776],[315.0018500277778,269.50184577777776],[275.00184888888884,309.50184338888886],[265.0018477222222,309.50184338888886],[265.0018477222222,313.0018434444444],[249.50184697222218,324.5018451388888],[223.00184705555554,324.5018451388888]],"parent":"p9","hinge":[[215.00184894444445,269.50184577777776],[315.0018500277778,269.50184577777776]],"ref":[265.0018494861111,269.55184577777777],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p2","nome":"Painel 2","pts":[[35.001849111111106,119.00184338888886],[35.001849111111106,39.001844638888855],[43.00184722222222,39.001844638888855],[43.00184722222222,40.00184263888887],[127.00184855555555,40.00184263888887],[127.00184855555555,39.001844638888855],[135.00184666666664,39.001844638888855],[135.00184666666664,119.00184338888886]],"parent":"p5","hinge":[[35.001849111111106,119.00184338888886],[135.00184666666664,119.00184338888886]],"ref":[85.00184788888888,118.95184338888886],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p12","nome":"Painel 12","pts":[[35.001849111111106,269.50184577777776],[135.00184666666664,269.50184577777776],[95.00184905555555,309.50184338888886],[85.00184788888888,309.50184338888886],[85.00184788888888,313.0018434444444],[69.50184713888889,324.5018451388888],[43.00184722222222,324.5018451388888]],"parent":"p5","hinge":[[35.001849111111106,269.50184577777776],[135.00184666666664,269.50184577777776]],"ref":[85.00184788888888,269.55184577777777],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p1","nome":"Painel 1","pts":[[35.50184811111111,39.001844638888855],[35.50184811111111,30.001844999999978],[35.63273122077778,28.379792660333315],[36.01165472844444,26.841070862666655],[36.618029902111104,25.406268338999983],[37.43126800977778,24.09597382133332],[38.430780319444445,22.930776041666654],[39.59597809911111,21.931263731999987],[40.90627261677776,21.118025624333317],[42.34107514044445,20.51165045066666],[43.879796938111106,20.13272694299999],[45.50184927777777,20.00184383333332],[124.50185002777776,20.00184383333332],[126.12390141141667,20.13272694299999],[127.66262244355558,20.51165045066666],[129.09742437102773,21.118025624333317],[130.40771844066666,21.931263731999987],[131.57291589930554,22.930776041666654],[132.57242799377778,24.09597382133332],[133.38566597091665,25.406268338999983],[133.99204107755554,26.841070862666655],[134.37096456052777,28.379792660333315],[134.50184766666666,30.001844999999978],[134.50184766666666,39.001844638888855],[127.00184855555555,39.001844638888855],[127.00184855555555,40.00184263888887],[43.00184722222222,40.00184263888887],[43.00184722222222,39.001844638888855]],"parent":"p2","hinge":[[43.00184722222222,40.00184263888887],[127.00184855555555,40.00184263888887]],"ref":[85.00184788888889,39.95184263888887],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.62,0.88],"quando":3,"interno":true,"layer":2,"angle":90},{"id":"p10","nome":"Painel 10","pts":[[135.00184666666664,269.50184577777776],[215.00184894444445,269.50184577777776],[175.00184780555554,309.50184338888886],[148.50518163888887,309.50184338888886]],"parent":"p6","hinge":[[135.00184666666664,269.50184577777776],[215.00184894444445,269.50184577777776]],"ref":[175.00184780555554,269.55184577777777],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p3","nome":"Painel 3","pts":[[135.00184666666664,119.50184238888886],[139.00184925,115.50184333333331],[139.00184925,71.00184413888886],[202.50184924999996,71.00184413888886],[211.0018463611111,109.00184574999997],[214.50184994444442,112.50184580555555],[214.50184994444442,119.50184238888886]],"parent":"p6","hinge":[[135.00184666666664,119.50184238888886],[214.50184994444442,119.50184238888886]],"ref":[174.75184830555554,119.45184238888886],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p11","nome":"Painel 11","pts":[[315.0018500277778,269.50184577777776],[394.50184624999997,269.50184577777776],[354.5018486388888,309.50184338888886],[328.5051814722222,309.50184338888886]],"parent":"p7","hinge":[[315.0018500277778,269.50184577777776],[394.50184624999997,269.50184577777776]],"ref":[354.7518481388889,269.55184577777777],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p4","nome":"Painel 4","pts":[[315.5018490277778,119.50184238888886],[315.5018490277778,112.50184580555555],[319.0018490833333,109.00184574999997],[327.50184972222223,71.00184413888886],[390.5018471944444,71.00184413888886],[390.5018471944444,115.50184333333331],[394.50184624999997,119.50184238888886]],"parent":"p7","hinge":[[315.5018490277778,119.50184238888886],[394.50184624999997,119.50184238888886]],"ref":[355.0018476388889,119.45184238888886],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p15","nome":"Painel 15","pts":[[275.00184888888884,309.50184338888886],[309.00184791666663,275.50184436111107],[312.00184897222215,278.50184541666664],[312.00184897222215,324.5018451388888],[290.0018471111111,324.5018451388888]],"parent":"p13","hinge":[[275.00184888888884,309.50184338888886],[309.00184791666663,275.50184436111107]],"ref":[292.03720374183706,292.5371992140593],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.62,0.88],"quando":3,"interno":true,"layer":2,"angle":90},{"id":"p14","nome":"Painel 14","pts":[[95.00184905555555,309.50184338888886],[129.00184808333333,275.50184436111107],[132.00184913888887,278.50184541666664],[132.00184913888887,324.5018451388888],[110.00184727777777,324.5018451388888]],"parent":"p12","hinge":[[95.00184905555555,309.50184338888886],[129.00184808333333,275.50184436111107]],"ref":[112.03720390850376,292.5371992140593],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.62,0.88],"quando":3,"interno":true,"layer":2,"angle":90}],"cortes":[[[35,269.5],[20,251.63]],[[35,119.5],[20,124.5]],[[20,124.5],[20,251.63]],[[35,119],[35,119.5]],[[35,119],[35,39]],[[35,39],[35.5,39]],[[35,269.5],[43,324.5]],[[35.5,30],[35.5,39]],[[35.5,39],[43,39]],[[35.63,28.38],[35.5,30]],[[36.01,26.84],[35.63,28.38]],[[36.62,25.41],[36.01,26.84]],[[37.43,24.1],[36.62,25.41]],[[38.43,22.93],[37.43,24.1]],[[39.6,21.93],[38.43,22.93]],[[40.91,21.12],[39.6,21.93]],[[42.34,20.51],[40.91,21.12]],[[43.88,20.13],[42.34,20.51]],[[43,39],[43,40]],[[69.5,324.5],[43,324.5]],[[45.5,20],[43.88,20.13]],[[124.5,20],[45.5,20]],[[85,313],[69.5,324.5]],[[85,309.5],[85,313]],[[85,309.5],[95,309.5]],[[95,309.5],[110,324.5]],[[110,324.5],[132,324.5]],[[124.5,20],[126.12,20.13]],[[126.12,20.13],[127.66,20.51]],[[134.5,39],[127,39]],[[127,39],[127,40]],[[127.66,20.51],[129.1,21.12]],[[135,269.5],[129,275.5]],[[129,275.5],[132,278.5]],[[129.1,21.12],[130.41,21.93]],[[130.41,21.93],[131.57,22.93]],[[131.57,22.93],[132.57,24.1]],[[132,278.5],[132,324.5]],[[132.57,24.1],[133.39,25.41]],[[133.39,25.41],[133.99,26.84]],[[133.99,26.84],[134.37,28.38]],[[134.37,28.38],[134.5,30]],[[135,39],[134.5,39]],[[134.5,39],[134.5,30]],[[135,119.5],[135,119]],[[135,119],[135,39]],[[135,119.5],[139,115.5]],[[135,269.5],[148.51,309.5]],[[139,115.5],[139,71]],[[139,71],[202.5,71]],[[148.51,309.5],[175,309.5]],[[215,269.5],[175,309.5]],[[211,109],[202.5,71]],[[214.5,112.5],[211,109]],[[215,119.5],[214.5,119.5]],[[214.5,119.5],[214.5,112.5]],[[215,119.5],[315,119.5]],[[215,269.5],[223,324.5]],[[249.5,324.5],[223,324.5]],[[265,313],[249.5,324.5]],[[265,309.5],[265,313]],[[265,309.5],[275,309.5]],[[275,309.5],[290,324.5]],[[290,324.5],[312,324.5]],[[315,269.5],[309,275.5]],[[309,275.5],[312,278.5]],[[312,278.5],[312,324.5]],[[315,119.5],[315.5,119.5]],[[315,269.5],[328.51,309.5]],[[315.5,119.5],[315.5,112.5]],[[315.5,112.5],[319,109]],[[327.5,71],[319,109]],[[390.5,71],[327.5,71]],[[328.51,309.5],[354.5,309.5]],[[354.5,309.5],[394.5,269.5]],[[394.5,119.5],[390.5,115.5]],[[390.5,115.5],[390.5,71]],[[394.5,269.5],[394.5,119.5]]],"vincos":[[[35,119.5],[35,269.5]],[[35,119],[135,119]],[[35,269.5],[135,269.5]],[[135,269.5],[215,269.5]],[[215,269.5],[315,269.5]],[[315,269.5],[394.5,269.5]],[[43,40],[127,40]],[[95,309.5],[129,275.5]],[[135,119.5],[135,269.5]],[[135,119.5],[214.5,119.5]],[[215,119.5],[215,269.5]],[[275,309.5],[309,275.5]],[[315,119.5],[315,269.5]],[[315.5,119.5],[394.5,119.5]]],"segs":[[35,269.5,35,119.5,1],[135,119.5,135,269.5,1],[394.5,269.5,394.5,119.5,0],[135,119.5,135,119,0],[135,119,35,119,1],[35,119,35,119.5,0],[135,119,135,39,0],[135,39,134.5,39,0],[134.5,39,127,39,0],[127,39,127,40,0],[134.5,39,134.5,30,0],[124.5,20,45.5,20,0],[127,40,43,40,1],[43,39,43,40,0],[35,119,35,39,0],[35,39,35.5,39,0],[35.5,30,35.5,39,0],[35.5,39,43,39,0],[45.5,20,43.88,20.13,0],[43.88,20.13,42.34,20.51,0],[42.34,20.51,40.91,21.12,0],[40.91,21.12,39.6,21.93,0],[39.6,21.93,38.43,22.93,0],[38.43,22.93,37.43,24.1,0],[37.43,24.1,36.62,25.41,0],[36.62,25.41,36.01,26.84,0],[36.01,26.84,35.63,28.38,0],[35.63,28.38,35.5,30,0],[124.5,20,126.12,20.13,0],[126.12,20.13,127.66,20.51,0],[127.66,20.51,129.1,21.12,0],[129.1,21.12,130.41,21.93,0],[130.41,21.93,131.57,22.93,0],[131.57,22.93,132.57,24.1,0],[132.57,24.1,133.39,25.41,0],[133.39,25.41,133.99,26.84,0],[133.99,26.84,134.37,28.38,0],[134.37,28.38,134.5,30,0],[215,119.5,214.5,119.5,0],[135,119.5,139,115.5,0],[139,115.5,139,71,0],[139,71,202.5,71,0],[214.5,119.5,214.5,112.5,0],[214.5,112.5,211,109,0],[211,109,202.5,71,0],[315,119.5,315.5,119.5,0],[394.5,119.5,390.5,115.5,0],[390.5,115.5,390.5,71,0],[315.5,119.5,315.5,112.5,0],[315.5,112.5,319,109,0],[215,119.5,315,119.5,0],[135,269.5,35,269.5,1],[35,269.5,43,324.5,0],[135,269.5,129,275.5,0],[129,275.5,132,278.5,0],[132,278.5,132,324.5,0],[129,275.5,95,309.5,1],[85,309.5,85,313,0],[85,313,69.5,324.5,0],[69.5,324.5,43,324.5,0],[85,309.5,95,309.5,0],[95,309.5,110,324.5,0],[110,324.5,132,324.5,0],[315,269.5,215,269.5,1],[215,269.5,175,309.5,0],[135,269.5,148.51,309.5,0],[148.51,309.5,175,309.5,0],[135,269.5,215,269.5,1],[354.5,309.5,394.5,269.5,0],[315,269.5,394.5,269.5,1],[35,269.5,20,251.63,0],[390.5,71,327.5,71,0],[327.5,71,319,109,0],[215,269.5,223,324.5,0],[315,269.5,309,275.5,0],[309,275.5,312,278.5,0],[312,278.5,312,324.5,0],[309,275.5,275,309.5,1],[265,309.5,265,313,0],[265,313,249.5,324.5,0],[249.5,324.5,223,324.5,0],[265,309.5,275,309.5,0],[275,309.5,290,324.5,0],[290,324.5,312,324.5,0],[315,269.5,328.51,309.5,0],[328.51,309.5,354.5,309.5,0],[35,119.5,20,124.5,0],[20,124.5,20,251.63,0],[214.5,119.5,135,119.5,1],[315.5,119.5,394.45,119.5,1],[315,119.5,315,210,1],[315,210,315,269.5,1],[215,269.5,215,210,1],[215,210,215,119.5,1]]},{"key":"tuckin","code":"ECMA A20.20","title":"Cartucho Cosmético Tuck-In","subtitle":"Abas de poeira + tampa curva oposta","area":66205.49,"dims":{"L":100,"W":50,"D":156},"bbox":{"x":0,"y":0,"w":312,"h":294},"box":[-3,-3,318,300],"thickness":0.5,"axis":"z","yaw":-0.58,"pitch":0.34,"panelCount":13,"segCount":96,"panels":[{"id":"p8","nome":"Painel 8","pts":[[165,69],[265,69],[265,225],[165,225]],"parent":null,"hinge":null,"ref":null,"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p7","nome":"Painel 7","pts":[[115,72],[165,72],[165,222],[115,222]],"parent":"p8","hinge":[[165,72],[165,222]],"ref":[164.95,147],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p9","nome":"Painel 9","pts":[[265,72],[312,72],[312,222],[265,222]],"parent":"p8","hinge":[[265,72],[265,222]],"ref":[265.05,147],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p6","nome":"Painel 6","pts":[[15,72],[115,72],[115,222],[15,222]],"parent":"p7","hinge":[[115,72],[115,222]],"ref":[114.95,147],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p5","nome":"Painel 5","pts":[[0,76.019],[15,72],[15,222],[0,217.981]],"parent":"p6","hinge":[[15,72],[15,222]],"ref":[14.95,147],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p2","nome":"Painel 2","pts":[[172,19],[172,20],[258,20],[258,19],[265,19],[265,69],[165,69],[165,19]],"parent":"p8","hinge":[[165,69],[265,69]],"ref":[215,68.95],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p12","nome":"Painel 12","pts":[[172,275],[165,275],[165,225],[265,225],[265,275],[258,275],[258,274],[172,274]],"parent":"p8","hinge":[[165,225],[265,225]],"ref":[215,225.05],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p1","nome":"Painel 1","pts":[[172,19],[168,19],[168,18.5],[168.304,14.854],[169.208,11.309],[170.688,7.963],[172.701,4.908],[175.193,2.229],[178.094,0],[251.906,0],[254.807,2.229],[257.299,4.908],[259.312,7.963],[260.792,11.309],[261.696,14.854],[262,18.5],[262,19],[258,19],[258,20],[172,20]],"parent":"p2","hinge":[[172,20],[258,20]],"ref":[215,19.95],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.62,0.88],"quando":3,"interno":true,"layer":2,"angle":90},{"id":"p13","nome":"Painel 13","pts":[[172,275],[172,274],[258,274],[258,275],[262,275],[262,275.5],[261.696,279.146],[260.792,282.691],[259.312,286.037],[257.299,289.092],[254.807,291.771],[251.906,294],[178.094,294],[175.193,291.771],[172.701,289.092],[170.688,286.037],[169.208,282.691],[168.304,279.146],[168,275.5],[168,275]],"parent":"p12","hinge":[[172,274],[258,274]],"ref":[215,274.05],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.62,0.88],"quando":3,"interno":true,"layer":2,"angle":90},{"id":"p3","nome":"Painel 3","pts":[[118,72],[118,67],[119,66],[127.038,36],[158.5,36],[162,69],[165,72]],"parent":"p7","hinge":[[118,72],[165,72]],"ref":[141.5,71.95],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p11","nome":"Painel 11","pts":[[118,222],[165,222],[162,225],[158.5,258],[127.038,258],[119,228],[118,227]],"parent":"p7","hinge":[[118,222],[165,222]],"ref":[141.5,222.05],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p4","nome":"Painel 4","pts":[[265,72],[268,69],[271.5,36],[302.962,36],[311,66],[312,67],[312,72]],"parent":"p9","hinge":[[265,72],[312,72]],"ref":[288.5,71.95],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p10","nome":"Painel 10","pts":[[265,222],[312,222],[312,227],[311,228],[302.962,258],[271.5,258],[268,225]],"parent":"p9","hinge":[[265,222],[312,222]],"ref":[288.5,222.05],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90}],"cortes":[[[0,76.02],[15,72]],[[0,76.02],[0,147]],[[0,217.98],[15,222]],[[0,217.98],[0,147]],[[15,72],[115,72]],[[15,222],[115,222]],[[115,72],[118,72]],[[115,222],[118,222]],[[118,72],[118,67]],[[118,67],[119,66]],[[118,222],[118,227]],[[118,227],[119,228]],[[127.04,36],[119,66]],[[127.04,258],[119,228]],[[158.5,36],[127.04,36]],[[158.5,258],[127.04,258]],[[158.5,36],[162,69]],[[158.5,258],[162,225]],[[165,72],[162,69]],[[165,222],[162,225]],[[172,19],[168,19]],[[168,19],[165,19]],[[165,19],[165,69]],[[165,69],[165,72]],[[172,275],[168,275]],[[168,275],[165,275]],[[165,275],[165,225]],[[165,225],[165,222]],[[168,18.5],[168,19]],[[168,275.5],[168,275]],[[168.3,14.85],[168,18.5]],[[168,275.5],[168.3,279.15]],[[169.21,11.31],[168.3,14.85]],[[168.3,279.15],[169.21,282.69]],[[170.69,7.96],[169.21,11.31]],[[169.21,282.69],[170.69,286.04]],[[172.7,4.91],[170.69,7.96]],[[170.69,286.04],[172.7,289.09]],[[172,20],[172,19]],[[172,274],[172,275]],[[175.19,2.23],[172.7,4.91]],[[172.7,289.09],[175.19,291.77]],[[178.09,0],[175.19,2.23]],[[175.19,291.77],[178.09,294]],[[251.91,0],[178.09,0]],[[251.91,294],[178.09,294]],[[254.81,2.23],[251.91,0]],[[251.91,294],[254.81,291.77]],[[257.3,4.91],[254.81,2.23]],[[254.81,291.77],[257.3,289.09]],[[259.31,7.96],[257.3,4.91]],[[257.3,289.09],[259.31,286.04]],[[265,19],[262,19]],[[262,19],[258,19]],[[258,19],[258,20]],[[265,275],[262,275]],[[262,275],[258,275]],[[258,275],[258,274]],[[260.79,11.31],[259.31,7.96]],[[259.31,286.04],[260.79,282.69]],[[261.7,14.85],[260.79,11.31]],[[260.79,282.69],[261.7,279.15]],[[262,18.5],[261.7,14.85]],[[261.7,279.15],[262,275.5]],[[262,18.5],[262,19]],[[262,275.5],[262,275]],[[265,72],[265,69]],[[265,69],[265,19]],[[265,72],[268,69]],[[265,222],[265,225]],[[265,225],[265,275]],[[265,222],[268,225]],[[271.5,36],[268,69]],[[271.5,258],[268,225]],[[271.5,36],[302.96,36]],[[271.5,258],[302.96,258]],[[302.96,36],[311,66]],[[302.96,258],[311,228]],[[312,67],[311,66]],[[312,227],[311,228]],[[312,72],[312,147]],[[312,72],[312,67]],[[312,222],[312,147]],[[312,222],[312,227]]],"vincos":[[[15,72],[15,222]],[[115,72],[115,222]],[[118,72],[165,72]],[[118,222],[165,222]],[[165,72],[165,222]],[[165,69],[265,69]],[[165,225],[265,225]],[[172,20],[258,20]],[[172,274],[258,274]],[[265,72],[265,222]],[[265,72],[312,72]],[[265,222],[312,222]]],"segs":[[0,76.02,15,72,0],[0,76.02,0,147,0],[15,72,15,147,1],[15,72,15,72,0],[115,72,115,147,1],[165,72,165,147,1],[265,72,265,147,1],[312,72,312,147,0],[15,72,115,72,0],[165,69,265,69,1],[258,20,172,20,1],[172,21,172,19,0],[172,19,165,19,0],[165,19,165,72,0],[251.91,0,178.09,0,0],[265,72,265,19,0],[265,19,258,19,0],[258,19,258,21,0],[168,18.5,168,19,0],[262,18.5,262,19,0],[118,72,118,67,0],[118,67,119,66,0],[127.04,36,119,66,0],[158.5,36,127.04,36,0],[158.5,36,162,69,0],[165,72,162,69,0],[118,72,165,72,1],[115,72,118,72,0],[312,72,312,67,0],[312,67,311,66,0],[302.96,36,311,66,0],[271.5,36,302.96,36,0],[271.5,36,268,69,0],[265,72,268,69,0],[312,72,265,72,1],[312,72,312,72,0],[0,217.98,15,222,0],[0,217.98,0,147,0],[15,222,15,147,1],[15,222,15,222,0],[115,222,115,147,1],[165,222,165,147,1],[265,222,265,147,1],[312,222,312,147,0],[15,222,115,222,0],[165,225,265,225,1],[258,274,172,274,1],[172,273,172,275,0],[172,275,165,275,0],[165,275,165,222,0],[251.91,294,178.09,294,0],[265,222,265,275,0],[265,275,258,275,0],[258,275,258,273,0],[168,275.5,168,275,0],[262,275.5,262,275,0],[118,222,118,227,0],[118,227,119,228,0],[127.04,258,119,228,0],[158.5,258,127.04,258,0],[158.5,258,162,225,0],[165,222,162,225,0],[118,222,165,222,1],[115,222,118,222,0],[312,222,312,227,0],[312,227,311,228,0],[302.96,258,311,228,0],[271.5,258,302.96,258,0],[271.5,258,268,225,0],[265,222,268,225,0],[312,222,265,222,1],[312,222,312,222,0],[262,18.5,261.7,14.85,0],[261.7,14.85,260.79,11.31,0],[260.79,11.31,259.31,7.96,0],[259.31,7.96,257.3,4.91,0],[257.3,4.91,254.81,2.23,0],[254.81,2.23,251.91,0,0],[178.09,0,175.19,2.23,0],[175.19,2.23,172.7,4.91,0],[172.7,4.91,170.69,7.96,0],[170.69,7.96,169.21,11.31,0],[169.21,11.31,168.3,14.85,0],[168.3,14.85,168,18.5,0],[251.91,294,254.81,291.77,0],[254.81,291.77,257.3,289.09,0],[257.3,289.09,259.31,286.04,0],[259.31,286.04,260.79,282.69,0],[260.79,282.69,261.7,279.15,0],[261.7,279.15,262,275.5,0],[168,275.5,168.3,279.15,0],[168.3,279.15,169.21,282.69,0],[169.21,282.69,170.69,286.04,0],[170.69,286.04,172.7,289.09,0],[172.7,289.09,175.19,291.77,0],[175.19,291.77,178.09,294,0]]},{"key":"hexagonal","code":"ECMA F30.51","title":"Prisma Hexagonal Estrutural","subtitle":"Geometria poligonal de 6 faces + tampa recuada","area":199580.68,"dims":{"L":173,"W":87,"D":150},"bbox":{"x":0,"y":0,"w":577.42,"h":509.5},"box":[-3,-3,583.42,515.5],"thickness":0.5,"axis":"z","yaw":-0.52,"pitch":0.42,"panelCount":25,"segCount":119,"panels":[{"id":"p25","nome":"Painel 25","pts":[[448.011,509.502],[404.712,434.502],[447.726,359.501],[534.403,359.501],[577.416,434.502],[534.115,509.502]],"parent":null,"hinge":null,"ref":null,"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p20","nome":"Painel 20","pts":[[448.011,159.002],[534.115,159.002],[534.115,359.001],[534.403,359.501],[447.726,359.501],[448.011,359.001]],"parent":"p25","hinge":[[447.726,359.501],[534.403,359.501]],"ref":[491.0645,359.45099999999996],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p17","nome":"Painel 17","pts":[[361.411,159.002],[448.011,159.002],[448.011,359.001],[361.411,359.001]],"parent":"p20","hinge":[[448.011,159.002],[448.011,359.001]],"ref":[447.961,259.00149999999996],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":60},{"id":"p14","nome":"Painel 14","pts":[[274.807,159.002],[361.411,159.002],[361.411,359.001],[274.807,359.001],[274.807,329.002],[286.459,329.002],[289.048,328.661],[291.459,327.662],[293.531,326.073],[295.12,324.002],[296.119,321.59],[296.458,319.001],[296.458,229.003],[274.807,242.335],[274.807,222.335],[296.458,209.003],[296.458,199.002],[296.117,196.413],[295.118,194.002],[293.529,191.93],[291.458,190.341],[289.046,189.342],[286.459,189],[274.807,189]],"parent":"p17","hinge":[[361.411,159.002],[361.411,359.001]],"ref":[361.361,259.00149999999996],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":60},{"id":"p9","nome":"Painel 9","pts":[[274.807,159.002],[274.807,149.001],[275.093,148.501],[361.411,148.501],[361.411,159.002]],"parent":"p14","hinge":[[274.807,159.002],[361.411,159.002]],"ref":[318.10900000000004,158.952],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p23","nome":"Painel 23","pts":[[274.807,359.001],[361.411,359.001],[317.609,434.502]],"parent":"p14","hinge":[[274.807,359.001],[361.411,359.001]],"ref":[318.10900000000004,359.051],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p10","nome":"Painel 10","pts":[[361.411,159.002],[361.411,148.501],[447.728,148.501],[448.011,149.001],[448.011,159.002]],"parent":"p17","hinge":[[361.411,159.002],[448.011,159.002]],"ref":[404.711,158.952],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p5","nome":"Painel 5","pts":[[317.609,74.002],[361.411,74.002],[361.411,148.501],[275.093,148.501]],"parent":"p9","hinge":[[275.093,148.501],[361.411,148.501]],"ref":[318.252,148.451],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p6","nome":"Painel 6","pts":[[361.411,148.501],[361.411,74.002],[405.212,74.002],[447.728,148.501]],"parent":"p10","hinge":[[361.411,148.501],[447.728,148.501]],"ref":[404.5695,148.451],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p12","nome":"Painel 12","pts":[[448.011,159.002],[448.011,149.001],[534.115,149.001],[534.115,159.002]],"parent":"p20","hinge":[[448.011,159.002],[534.115,159.002]],"ref":[491.063,158.952],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p1","nome":"Painel 1","pts":[[405.212,74.002],[448.223,0],[481.063,0],[482.403,5],[486.063,8.661],[491.063,10],[496.063,8.661],[499.723,5],[501.063,0],[533.903,0],[576.916,74.002],[534.115,149.001],[448.011,149.001]],"parent":"p12","hinge":[[448.011,149.001],[534.115,149.001]],"ref":[491.063,148.951],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p21","nome":"Painel 21","pts":[[188.205,359.001],[188.205,329.002],[274.807,329.002],[274.807,359.001],[275.09,359.501],[187.922,359.501]],"parent":"p14","hinge":[[274.807,329.002],[274.807,359.001]],"ref":[274.757,344.00149999999996],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":60},{"id":"p24","nome":"Painel 24","pts":[[145.404,434.502],[187.922,359.501],[275.09,359.501],[317.609,434.502],[274.596,509.002],[188.416,509.002]],"parent":"p21","hinge":[[187.922,359.501],[275.09,359.501]],"ref":[231.50599999999997,359.551],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p19","nome":"Painel 19","pts":[[101.603,359.001],[101.603,159.002],[188.205,159.002],[188.205,189],[176.554,189],[173.966,189.341],[171.554,190.34],[169.483,191.929],[167.894,194],[166.895,196.412],[166.555,199.002],[166.555,289.001],[188.205,275.668],[188.205,295.668],[166.555,309.002],[166.555,319.001],[166.895,321.59],[167.894,324.001],[169.483,326.073],[171.555,327.662],[173.966,328.661],[176.554,329.002],[188.205,329.002],[188.205,359.001]],"parent":"p21","hinge":[[188.205,329.002],[188.205,359.001]],"ref":[188.155,344.00149999999996],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":60},{"id":"p16","nome":"Painel 16","pts":[[15,159.002],[101.603,159.002],[101.603,359.001],[15,359.001]],"parent":"p19","hinge":[[101.603,159.002],[101.603,359.001]],"ref":[101.553,259.00149999999996],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":60},{"id":"p15","nome":"Painel 15","pts":[[15,159.002],[15,359.001],[0,354.982],[0,163.021]],"parent":"p16","hinge":[[15,159.002],[15,359.001]],"ref":[14.95,259.00149999999996],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p7","nome":"Painel 7","pts":[[15,159.002],[15,149.001],[15.285,148.501],[101.603,148.501],[101.603,159.002]],"parent":"p16","hinge":[[15,159.002],[101.603,159.002]],"ref":[58.3015,158.952],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p8","nome":"Painel 8","pts":[[101.603,159.002],[101.603,148.501],[187.92,148.501],[188.205,149.001],[188.205,159.002]],"parent":"p19","hinge":[[101.603,159.002],[188.205,159.002]],"ref":[144.904,158.952],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p22","nome":"Painel 22","pts":[[101.603,359.001],[188.205,359.001],[145.404,434.502]],"parent":"p19","hinge":[[101.603,359.001],[188.205,359.001]],"ref":[144.904,359.051],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p3","nome":"Painel 3","pts":[[15.285,148.501],[57.801,74.002],[101.603,74.002],[101.603,148.501]],"parent":"p7","hinge":[[15.285,148.501],[101.603,148.501]],"ref":[58.443999999999996,148.451],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p4","nome":"Painel 4","pts":[[101.603,148.501],[101.603,74.002],[145.404,74.002],[187.92,148.501]],"parent":"p8","hinge":[[101.603,148.501],[187.92,148.501]],"ref":[144.76149999999998,148.451],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p13","nome":"Painel 13","pts":[[188.205,159.002],[274.807,159.002],[274.807,189],[188.205,189]],"parent":"p14","hinge":[[274.807,159.002],[274.807,189]],"ref":[274.757,174.001],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":60},{"id":"p11","nome":"Painel 11","pts":[[188.205,159.002],[188.205,149.001],[274.807,149.001],[274.807,159.002]],"parent":"p13","hinge":[[188.205,159.002],[274.807,159.002]],"ref":[231.50600000000003,158.952],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p2","nome":"Painel 2","pts":[[145.404,74.002],[188.416,0],[221.506,0],[222.846,5],[226.506,8.661],[231.506,10],[236.506,8.661],[240.167,5],[241.506,0],[274.596,0],[317.609,74.002],[274.807,149.001],[188.205,149.001]],"parent":"p11","hinge":[[188.205,149.001],[274.807,149.001]],"ref":[231.50600000000003,148.951],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p18","nome":"Painel 18","pts":[[188.205,295.668],[188.205,275.668],[274.807,222.335],[274.807,242.335]],"parent":"p14","hinge":[[274.807,222.335],[274.807,242.335]],"ref":[274.757,232.335],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90}],"cortes":[[[15,159],[0,163.02]],[[0,163.02],[0,354.98]],[[0,354.98],[15,359]],[[101.6,359],[15,359]],[[15,159],[15,149]],[[15,149],[15.29,148.5]],[[15.29,148.5],[57.8,74]],[[57.8,74],[101.6,74]],[[101.6,149],[101.6,159]],[[145.4,74],[101.6,74]],[[101.6,74],[101.6,148.5]],[[101.6,148.5],[101.6,149]],[[101.6,359],[145.4,434.5]],[[188.21,149],[187.92,148.5]],[[187.92,148.5],[145.4,74]],[[188.42,509],[145.4,434.5]],[[145.4,434.5],[187.92,359.5]],[[187.92,359.5],[188.21,359]],[[145.4,74],[188.42,0]],[[166.56,319],[166.56,309]],[[166.56,309],[188.21,295.67]],[[188.21,295.67],[274.81,242.34]],[[274.81,242.34],[296.46,229]],[[166.56,199],[166.56,289]],[[296.46,209],[274.81,222.34]],[[274.81,222.34],[188.21,275.67]],[[188.21,275.67],[166.56,289]],[[166.56,319],[166.9,321.59]],[[166.9,196.41],[166.56,199]],[[166.9,321.59],[167.89,324]],[[167.89,194],[166.9,196.41]],[[167.89,324],[169.48,326.07]],[[169.48,191.93],[167.89,194]],[[169.48,326.07],[171.56,327.66]],[[171.55,190.34],[169.48,191.93]],[[173.97,189.34],[171.55,190.34]],[[171.56,327.66],[173.97,328.66]],[[173.97,328.66],[176.55,329]],[[176.55,189],[173.97,189.34]],[[176.55,329],[188.21,329]],[[188.21,329],[274.81,329]],[[274.81,329],[286.46,329]],[[286.46,189],[274.81,189]],[[274.81,189],[188.21,189]],[[188.21,189],[176.55,189]],[[188.21,149],[188.21,159]],[[274.6,509],[188.42,509]],[[188.42,0],[221.51,0]],[[221.51,0],[222.85,5]],[[222.85,5],[226.51,8.66]],[[226.51,8.66],[231.51,10]],[[231.51,10],[236.51,8.66]],[[236.51,8.66],[240.17,5]],[[240.17,5],[241.51,0]],[[241.51,0],[274.6,0]],[[317.61,434.5],[274.6,509]],[[274.6,0],[317.61,74]],[[274.81,159],[274.81,149]],[[274.81,149],[275.09,148.5]],[[275.09,148.5],[317.61,74]],[[274.81,359],[275.09,359.5]],[[275.09,359.5],[317.61,434.5]],[[286.46,329],[289.05,328.66]],[[289.05,189.34],[286.46,189]],[[291.46,190.34],[289.05,189.34]],[[289.05,328.66],[291.46,327.66]],[[293.53,191.93],[291.46,190.34]],[[291.46,327.66],[293.53,326.07]],[[295.12,194],[293.53,191.93]],[[293.53,326.07],[295.12,324]],[[296.12,196.41],[295.12,194]],[[295.12,324],[296.12,321.59]],[[296.46,199],[296.12,196.41]],[[296.12,321.59],[296.46,319]],[[296.46,319],[296.46,229]],[[296.46,199],[296.46,209]],[[317.61,74],[361.41,74]],[[361.41,359],[317.61,434.5]],[[448.01,359],[361.41,359]],[[361.41,159],[361.41,149]],[[361.41,74],[361.41,148.5]],[[361.41,148.5],[361.41,149]],[[405.21,74],[361.41,74]],[[448.01,509.5],[404.71,434.5]],[[404.71,434.5],[447.73,359.5]],[[447.73,359.5],[448.01,359]],[[448.01,149],[447.73,148.5]],[[447.73,148.5],[405.21,74]],[[405.21,74],[448.22,0]],[[448.01,159],[448.01,149]],[[534.12,509.5],[448.01,509.5]],[[448.22,0],[481.06,0]],[[481.06,0],[482.4,5]],[[482.4,5],[486.06,8.66]],[[486.06,8.66],[491.06,10]],[[491.06,10],[496.06,8.66]],[[496.06,8.66],[499.72,5]],[[499.72,5],[501.06,0]],[[501.06,0],[533.9,0]],[[533.9,0],[576.92,74]],[[534.12,159],[534.12,359]],[[534.12,149],[534.12,159]],[[534.12,359],[534.4,359.5]],[[534.4,359.5],[577.42,434.5]],[[577.42,434.5],[534.12,509.5]],[[576.92,74],[534.12,149]]],"vincos":[[[15,159],[101.6,159]],[[101.6,159],[188.21,159]],[[188.21,159],[274.81,159]],[[274.81,159],[361.41,159]],[[361.41,159],[448.01,159]],[[448.01,159],[534.12,159]],[[15,159],[15,359]],[[15.29,148.5],[101.6,148.5]],[[101.6,148.5],[187.92,148.5]],[[101.6,359],[188.21,359]],[[101.6,159],[101.6,359]],[[187.92,359.5],[275.09,359.5]],[[188.21,149],[274.81,149]],[[188.21,159],[188.21,189]],[[188.21,275.67],[188.21,295.67]],[[188.21,329],[188.21,359]],[[274.81,359],[361.41,359]],[[274.81,159],[274.81,189]],[[274.81,222.34],[274.81,242.34]],[[274.81,329],[274.81,359]],[[275.09,148.5],[361.41,148.5]],[[361.41,148.5],[447.73,148.5]],[[361.41,159],[361.41,359]],[[447.73,359.5],[534.4,359.5]],[[448.01,149],[534.12,149]],[[448.01,159],[448.01,359]]],"segs":[[361.41,359,274.81,359,1],[274.81,359,274.81,329,1],[274.81,242.34,274.81,222.34,1],[274.81,189,274.81,159,1],[188.21,359,101.6,359,1],[188.21,159,188.21,189,1],[188.21,275.67,188.21,295.67,1],[188.21,329,188.21,359,1],[274.81,159,188.21,159,1],[274.81,159,274.81,149,0],[361.41,159,274.81,159,1],[188.21,149,188.21,159,0],[188.21,159,101.6,159,1],[101.6,359,15,359,0],[101.6,159,101.6,359,1],[448.01,359,361.41,359,0],[361.41,359,361.41,159,1],[534.12,159,534.12,359,0],[448.01,359,448.01,159,1],[15,159,15,149,0],[101.6,149,101.6,159,0],[101.6,159,15,159,1],[361.41,159,361.41,149,0],[448.01,159,361.41,159,1],[448.01,159,448.01,149,0],[534.12,149,534.12,159,0],[534.12,159,448.01,159,1],[274.81,149,317.61,74,0],[317.61,74,361.41,74,0],[361.41,74,361.41,149,0],[275.09,148.5,361.41,148.5,1],[448.01,149,405.21,74,0],[405.21,74,361.41,74,0],[361.41,74,361.41,149,0],[447.73,148.5,361.41,148.5,1],[188.21,149,145.4,74,0],[145.4,74,101.6,74,0],[101.6,74,101.6,149,0],[187.92,148.5,101.6,148.5,1],[15,149,57.8,74,0],[57.8,74,101.6,74,0],[101.6,74,101.6,149,0],[15.29,148.5,101.6,148.5,1],[15,359,15,159,1],[15,159,0,163.02,0],[0,163.02,0,354.98,0],[0,354.98,15,359,0],[176.55,329,286.46,329,0],[166.56,319,166.56,309,0],[296.46,319,296.46,229,0],[166.56,309,296.46,229,0],[286.46,189,176.55,189,0],[296.46,199,296.46,209,0],[166.56,199,166.56,289,0],[296.46,209,166.56,289,0],[274.81,359,317.61,434.5,0],[317.61,434.5,274.6,509,0],[274.6,509,188.42,509,0],[188.42,509,145.4,434.5,0],[145.4,434.5,188.21,359,0],[275.09,359.5,187.92,359.5,1],[534.12,359,577.42,434.5,0],[577.42,434.5,534.12,509.5,0],[534.12,509.5,448.01,509.5,0],[448.01,509.5,404.71,434.5,0],[404.71,434.5,448.01,359,0],[534.4,359.5,447.73,359.5,1],[361.41,359,317.61,434.5,0],[101.6,359,145.4,434.5,0],[188.21,149,145.4,74,0],[145.4,74,188.42,0,0],[188.42,0,221.51,0,0],[241.51,0,274.6,0,0],[274.6,0,317.61,74,0],[317.61,74,274.81,149,0],[188.21,149,274.81,149,1],[448.01,149,405.21,74,0],[405.21,74,448.22,0,0],[448.22,0,481.06,0,0],[501.06,0,533.9,0,0],[533.9,0,576.92,74,0],[576.92,74,534.12,149,0],[448.01,149,534.12,149,1],[481.06,0,482.4,5,0],[482.4,5,486.06,8.66,0],[486.06,8.66,491.06,10,0],[491.06,10,496.06,8.66,0],[496.06,8.66,499.72,5,0],[499.72,5,501.06,0,0],[166.56,319,166.9,321.59,0],[166.9,321.59,167.89,324,0],[167.89,324,169.48,326.07,0],[169.48,326.07,171.56,327.66,0],[171.56,327.66,173.97,328.66,0],[173.97,328.66,176.56,329,0],[286.46,329,289.05,328.66,0],[289.05,328.66,291.46,327.66,0],[291.46,327.66,293.53,326.07,0],[293.53,326.07,295.12,324,0],[295.12,324,296.12,321.59,0],[296.12,321.59,296.46,319,0],[296.46,199,296.12,196.41,0],[296.12,196.41,295.12,194,0],[295.12,194,293.53,191.93,0],[293.53,191.93,291.46,190.34,0],[291.46,190.34,289.05,189.34,0],[289.05,189.34,286.46,189,0],[176.55,189,173.97,189.34,0],[173.97,189.34,171.55,190.34,0],[171.55,190.34,169.48,191.93,0],[169.48,191.93,167.89,194,0],[167.89,194,166.9,196.41,0],[166.9,196.41,166.55,199,0],[221.51,0,222.85,5,0],[222.85,5,226.51,8.66,0],[226.51,8.66,231.51,10,0],[231.51,10,236.51,8.66,0],[236.51,8.66,240.17,5,0],[240.17,5,241.51,0,0]]},{"key":"pillow","code":"ECMA F70.01","title":"Pillow Pack — Vinco Curvo","subtitle":"Malha subdividida com abaulamento Newton-Raphson","area":46653.57,"dims":{"L":135,"W":12,"D":150},"bbox":{"x":0,"y":0,"w":281.5,"h":177},"box":[-3,-3,287.5,183],"thickness":0.45,"axis":"z","yaw":-0.55,"pitch":0.32,"panelCount":7,"segCount":78,"panels":[{"id":"p3","nome":"Painel 3","pts":[[12,13.5],[33.841,20.956],[56.471,25.482],[79.5,27],[102.529,25.482],[125.159,20.956],[147,13.5],[147,163.5],[125.159,156.043],[102.529,151.517],[79.5,150],[56.471,151.517],[33.841,156.043],[12,163.5]],"parent":null,"hinge":null,"ref":null,"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0],"quando":1,"interno":false,"layer":0,"angle":90,"arch":{"o":[12,0],"e":[1,0],"w":135,"alpha":0.37298829690066493}},{"id":"p4","nome":"Painel 4","pts":[[147,13.5],[168.754,20.956],[191.302,25.482],[214.249,27],[237.196,25.482],[259.744,20.956],[281.499,13.5],[281.499,163.5],[259.745,156.044],[237.197,151.517],[214.25,150],[191.303,151.517],[168.755,156.044],[147,163.5]],"parent":"p3","hinge":[[147,13.5],[147,163.5]],"ref":[147.05,88.5],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":180,"arch":{"o":[147,0],"e":[1,0],"w":134.49900000000002,"alpha":0.37298829690066493}},{"id":"p5","nome":"Painel 5","pts":[[12,13.5],[12,163.5],[0,151.5],[0,25.5]],"parent":"p3","hinge":[[12,13.5],[12,163.5]],"ref":[11.95,88.5],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":158.63},{"id":"p7","nome":"Painel 7","pts":[[12,163.5],[33.841,156.043],[56.471,151.517],[79.5,150],[102.529,151.517],[125.159,156.043],[147,163.5],[138.305,166.723],[129.457,169.499],[120.479,171.82],[111.395,173.679],[102.227,175.073],[93,175.998],[88.735,174.009],[84.189,172.791],[79.5,172.381],[74.812,172.791],[70.265,174.009],[66,175.998],[56.773,175.073],[47.605,173.679],[38.521,171.819],[29.543,169.499],[20.695,166.723]],"parent":"p3","hinge":[[147,163.5],[12,163.5]],"ref":[67.98878655022803,150.80839186895275],"curve":{"h0":[147,163.5],"h1":[12,163.5],"e":[-1,0],"nIn":[0,1],"len":135,"pts":[[0,0],[0.16178518518518514,-7.456999999999994],[0.3294148148148148,-11.983000000000004],[0.5,-13.5],[0.6705851851851852,-11.983000000000004],[0.8382148148148147,-7.456999999999994],[1,0]],"maxSag":-13.5},"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":1,"angle":90,"pillowCap":{"dMax":[3.223000000000013,7.919499290325529,9.839998580651063,14.081497870976595,15.908799999999989,18.8928,21.411800000000007,22.53680000000001,24.51584706239958,24.88638529679968,25.25692353119978,25.62746176559989,24.008999999999986,25.62746176559989,25.25692353119978,24.88638529679968,24.51584706239958,22.536800000000007,21.411800000000007,18.892799999999998,15.90779999999998,14.080497870976584,9.839998580651061,7.9194992903255255,3.223000000000013]}},{"id":"p1","nome":"Painel 1","pts":[[12,13.5],[20.695,10.276],[29.543,7.501],[38.521,5.18],[47.605,3.32],[56.773,1.926],[66,1.002],[70.265,2.991],[74.812,4.209],[79.5,4.619],[84.189,4.209],[88.735,2.991],[93,1.002],[102.227,1.926],[111.395,3.32],[120.479,5.18],[129.457,7.501],[138.305,10.277],[147,13.5],[125.159,20.956],[102.529,25.482],[79.5,27],[56.471,25.482],[33.841,20.956]],"parent":"p3","hinge":[[147,13.5],[12,13.5]],"ref":[67.98878870733844,26.191108273190416],"curve":{"h0":[147,13.5],"h1":[12,13.5],"e":[-1,0],"nIn":[0,-1],"len":135,"pts":[[0,0],[0.16178518518518514,-7.4559999999999995],[0.3294148148148148,-11.982],[0.5,-13.5],[0.6705851851851852,-11.982],[0.8382148148148147,-7.4559999999999995],[1,0]],"maxSag":-13.5},"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":1,"angle":90,"pillowCap":{"dMax":[3.2230000000000008,7.919241747172748,9.839483494345497,14.080725241518248,15.907800000000002,18.8928,21.4118,22.5368,24.5148700334361,24.885652525077077,25.25643501671805,25.627217508359024,24.009,25.627217508359024,25.25643501671805,24.885652525077077,24.514870033436104,22.5368,21.4118,18.8928,15.907799999999998,14.080725241518243,9.839483494345497,7.919241747172745,3.224]}},{"id":"p6","nome":"Painel 6","pts":[[147,163.5],[168.755,156.044],[191.303,151.517],[214.25,150],[237.197,151.517],[259.745,156.044],[281.499,163.5],[259.744,170.956],[237.196,175.482],[214.249,177],[191.302,175.482],[168.754,170.956]],"parent":"p4","hinge":[[281.499,163.5],[147,163.5]],"ref":[248.46115782147348,153.82952174539787],"curve":{"h0":[281.499,163.5],"h1":[147,163.5],"e":[-1,0],"nIn":[0,1],"len":134.49900000000002,"pts":[[0,0],[0.16174097948683644,-7.455999999999989],[0.32938534858995244,-11.983000000000004],[0.49999628250024175,-13.5],[0.670607216410531,-11.983000000000004],[0.838251585513647,-7.455999999999989],[1,0]],"maxSag":-13.5},"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.62,0.88],"quando":3,"interno":true,"layer":0,"angle":90,"pillowCap":{"dMax":[0,1.9207665716649767,11.297533143329943,13.21829971499492,15.045011242682254,16.17016087346991,21.82131050425758,22.946460135045236,24.00010380441888,24.3705861169216,26.259068429424325,26.629550741927048,26.99996694557023,26.629484633067506,26.259002320564782,24.37052000806206,24.000037695559335,22.94625936335817,21.821109732570513,16.16996010178285,15.044810470995188,13.21803484256491,11.297356561709938,1.9206782808549718,0]}},{"id":"p2","nome":"Painel 2","pts":[[147,13.5],[168.755,6.044],[191.303,1.517],[214.25,0],[237.197,1.517],[259.745,6.044],[281.499,13.5],[259.744,20.956],[237.196,25.482],[214.249,27],[191.302,25.482],[168.754,20.956]],"parent":"p4","hinge":[[281.499,13.5],[147,13.5]],"ref":[248.46015991136554,23.16997783505734],"curve":{"h0":[281.499,13.5],"h1":[147,13.5],"e":[-1,0],"nIn":[0,-1],"len":134.49900000000002,"pts":[[0,0],[0.161748414486353,-7.4559999999999995],[0.3293927835894692,-11.982],[0.5000037174997585,-13.5],[0.6706146514100477,-11.982],[0.8382590205131638,-7.4559999999999995],[1,0]],"maxSag":-13.5},"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.62,0.88],"quando":3,"interno":true,"layer":0,"angle":90,"pillowCap":{"dMax":[0,1.9206782808549763,11.297356561709954,13.21803484256493,15.044781133581694,16.169682222370056,21.821583311158417,22.946484399946776,24.000060792260424,24.37078732514054,26.258513858020656,26.62924039090077,26.999966923780885,26.629306543339,26.258580010458886,24.37085347757877,24.000126944698653,22.946685127284017,21.821784038495657,16.169882949707294,15.04498186091893,13.218299714994949,11.297533143329968,1.9207665716649815,0]}}],"cortes":[[[12,13.5],[0,25.5]],[[0,25.5],[0,151.5]],[[0,151.5],[12,163.5]],[[12,13.5],[20.7,10.28]],[[12,163.5],[20.7,166.72]],[[20.7,10.28],[29.54,7.5]],[[20.7,166.72],[29.54,169.5]],[[29.54,7.5],[38.52,5.18]],[[29.54,169.5],[38.52,171.82]],[[38.52,5.18],[47.61,3.32]],[[38.52,171.82],[47.61,173.68]],[[47.61,3.32],[56.77,1.93]],[[47.61,173.68],[56.77,175.07]],[[56.77,1.93],[66,1]],[[56.77,175.07],[66,176]],[[66,1],[70.27,2.99]],[[66,176],[70.27,174.01]],[[70.27,2.99],[74.81,4.21]],[[70.27,174.01],[74.81,172.79]],[[74.81,4.21],[79.5,4.62]],[[74.81,172.79],[79.5,172.38]],[[79.5,4.62],[84.19,4.21]],[[79.5,172.38],[84.19,172.79]],[[84.19,4.21],[88.74,2.99]],[[84.19,172.79],[88.74,174.01]],[[88.74,2.99],[93,1]],[[88.74,174.01],[93,176]],[[93,1],[102.23,1.93]],[[93,176],[102.23,175.07]],[[102.23,1.93],[111.4,3.32]],[[102.23,175.07],[111.4,173.68]],[[111.4,3.32],[120.48,5.18]],[[111.4,173.68],[120.48,171.82]],[[120.48,5.18],[129.46,7.5]],[[120.48,171.82],[129.46,169.5]],[[129.46,7.5],[138.31,10.28]],[[129.46,169.5],[138.31,166.72]],[[138.31,10.28],[147,13.5]],[[138.31,166.72],[147,163.5]],[[147,13.5],[168.76,6.04]],[[168.75,170.96],[147,163.5]],[[191.3,175.48],[168.75,170.96]],[[168.76,6.04],[191.3,1.52]],[[214.25,177],[191.3,175.48]],[[191.3,1.52],[214.25,0]],[[237.2,175.48],[214.25,177]],[[214.25,0],[237.2,1.52]],[[259.74,170.96],[237.2,175.48]],[[237.2,1.52],[259.75,6.04]],[[281.5,163.5],[259.74,170.96]],[[259.75,6.04],[281.5,13.5]],[[281.5,13.5],[281.5,163.5]]],"vincos":[[[12,13.5],[12,163.5]],[[12,163.5],[33.84,156.04]],[[12,13.5],[33.84,20.96]],[[33.84,156.04],[56.47,151.52]],[[33.84,20.96],[56.47,25.48]],[[56.47,151.52],[79.5,150]],[[56.47,25.48],[79.5,27]],[[79.5,27],[102.53,25.48]],[[79.5,150],[102.53,151.52]],[[102.53,25.48],[125.16,20.96]],[[102.53,151.52],[125.16,156.04]],[[125.16,20.96],[147,13.5]],[[125.16,156.04],[147,163.5]],[[147,13.5],[147,163.5]],[[147,163.5],[168.76,156.04]],[[147,13.5],[168.75,20.96]],[[168.75,20.96],[191.3,25.48]],[[168.76,156.04],[191.3,151.52]],[[191.3,25.48],[214.25,27]],[[191.3,151.52],[214.25,150]],[[214.25,27],[237.2,25.48]],[[214.25,150],[237.2,151.52]],[[237.2,25.48],[259.74,20.96]],[[237.2,151.52],[259.75,156.04]],[[259.74,20.96],[281.5,13.5]],[[259.75,156.04],[281.5,163.5]]],"segs":[[281.5,13.5,281.5,163.5,0],[147,163.5,147,13.5,1],[12,163.5,12,13.5,1],[12,13.5,0,25.5,0],[0,25.5,0,151.5,0],[0,151.5,12,163.5,0],[66,1,70.27,2.99,0],[70.27,2.99,74.81,4.21,0],[74.81,4.21,79.5,4.62,0],[79.5,4.62,84.19,4.21,0],[84.19,4.21,88.74,2.99,0],[88.74,2.99,93,1,0],[12,13.5,20.7,10.28,0],[20.7,10.28,29.54,7.5,0],[29.54,7.5,38.52,5.18,0],[38.52,5.18,47.61,3.32,0],[47.61,3.32,56.77,1.93,0],[56.77,1.93,66,1,0],[93,1,102.23,1.93,0],[102.23,1.93,111.4,3.32,0],[111.4,3.32,120.48,5.18,0],[120.48,5.18,129.46,7.5,0],[129.46,7.5,138.31,10.28,0],[138.31,10.28,147,13.5,0],[66,176,70.27,174.01,0],[70.27,174.01,74.81,172.79,0],[74.81,172.79,79.5,172.38,0],[79.5,172.38,84.19,172.79,0],[84.19,172.79,88.74,174.01,0],[88.74,174.01,93,176,0],[12,163.5,20.7,166.72,0],[20.7,166.72,29.54,169.5,0],[29.54,169.5,38.52,171.82,0],[38.52,171.82,47.61,173.68,0],[47.61,173.68,56.77,175.07,0],[56.77,175.07,66,176,0],[93,176,102.23,175.07,0],[102.23,175.07,111.4,173.68,0],[111.4,173.68,120.48,171.82,0],[120.48,171.82,129.46,169.5,0],[129.46,169.5,138.31,166.72,0],[138.31,166.72,147,163.5,0],[147,13.5,168.76,6.04,0],[168.76,6.04,191.3,1.52,0],[191.3,1.52,214.25,0,0],[214.25,0,237.2,1.52,0],[237.2,1.52,259.75,6.04,0],[259.75,6.04,281.5,13.5,0],[281.5,163.5,259.74,170.96,0],[259.74,170.96,237.2,175.48,0],[237.2,175.48,214.25,177,0],[214.25,177,191.3,175.48,0],[191.3,175.48,168.75,170.96,0],[168.75,170.96,147,163.5,0],[281.5,13.5,259.74,20.96,1],[259.74,20.96,237.2,25.48,1],[237.2,25.48,214.25,27,1],[214.25,27,191.3,25.48,1],[191.3,25.48,168.75,20.96,1],[168.75,20.96,147,13.5,1],[147,163.5,168.76,156.04,1],[168.76,156.04,191.3,151.52,1],[191.3,151.52,214.25,150,1],[214.25,150,237.2,151.52,1],[237.2,151.52,259.75,156.04,1],[259.75,156.04,281.5,163.5,1],[147,13.5,125.16,20.96,1],[125.16,20.96,102.53,25.48,1],[102.53,25.48,79.5,27,1],[79.5,27,56.47,25.48,1],[56.47,25.48,33.84,20.96,1],[33.84,20.96,12,13.5,1],[12,163.5,33.84,156.04,1],[33.84,156.04,56.47,151.52,1],[56.47,151.52,79.5,150,1],[79.5,150,102.53,151.52,1],[102.53,151.52,125.16,156.04,1],[125.16,156.04,147,163.5,1]]},{"key":"gable","code":"ECMA A20.75","title":"Maleta Gable-Top com Trava","subtitle":"Fechamento estrutural superior + 20 painéis","area":84662.4,"dims":{"L":90,"W":60,"D":151},"bbox":{"x":0,"y":0,"w":311.5,"h":353.88},"box":[-3,-3,317.5,359.88],"thickness":0.55,"axis":"z","yaw":-0.6,"pitch":0.34,"panelCount":20,"segCount":78,"panels":[{"id":"p16","nome":"Painel 16","pts":[[162,132.882],[252,132.882],[252,283.382],[162,283.382]],"parent":null,"hinge":null,"ref":null,"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p15","nome":"Painel 15","pts":[[102,132.882],[162,132.882],[162,282.882],[102,282.882]],"parent":"p16","hinge":[[162,132.882],[162,282.882]],"ref":[161.95,207.882],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p14","nome":"Painel 14","pts":[[252,132.882],[311.499,132.882],[311.499,282.882],[252,282.882]],"parent":"p16","hinge":[[252,132.882],[252,282.882]],"ref":[252.05,207.882],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p13","nome":"Painel 13","pts":[[12,282.882],[12,132.882],[102,132.882],[102,282.882]],"parent":"p15","hinge":[[102,132.882],[102,282.882]],"ref":[101.95,207.882],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p12","nome":"Painel 12","pts":[[0,132.882],[12,132.882],[12,282.882],[0,279.667]],"parent":"p13","hinge":[[12,132.882],[12,282.882]],"ref":[11.95,207.882],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p3","nome":"Painel 3","pts":[[162,132.882],[162,52.882],[162.29,52.382],[251.709,52.382],[252,52.882],[252,132.882]],"parent":"p16","hinge":[[162,132.882],[252,132.882]],"ref":[207,132.832],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p19","nome":"Painel 19","pts":[[162,283.382],[252,283.382],[252,342.632],[243,342.632],[243,341.882],[171,341.882],[171,342.632],[162,342.632]],"parent":"p16","hinge":[[162,283.382],[252,283.382]],"ref":[207,283.432],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p8","nome":"Painel 8","pts":[[12,52.882],[102,52.882],[102,132.882],[12,132.882]],"parent":"p13","hinge":[[12,132.882],[102,132.882]],"ref":[57,132.832],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p1","nome":"Painel 1","pts":[[185.5,12.382],[191.049,5.792],[198.515,1.493],[207,0],[215.485,1.493],[222.95,5.792],[228.5,12.382],[251.709,52.382],[162.29,52.382]],"parent":"p3","hinge":[[162.29,52.382],[251.709,52.382]],"ref":[206.9995,52.332],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p5","nome":"Painel 5","pts":[[162,132.882],[132,52.882],[162,52.882]],"parent":"p3","hinge":[[162,52.882],[162,132.882]],"ref":[161.95,92.882],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p9","nome":"Painel 9","pts":[[102,132.882],[132,52.882],[162,132.882]],"parent":"p5","hinge":[[132,52.882],[162,132.882]],"ref":[146.95318354112155,92.89955617207943],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":180},{"id":"p4","nome":"Painel 4","pts":[[102,132.882],[102,52.882],[132,52.882]],"parent":"p9","hinge":[[102,132.882],[132,52.882]],"ref":[116.95318354112155,92.86444382792058],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":180},{"id":"p6","nome":"Painel 6","pts":[[252,132.882],[252,52.882],[282.001,52.882]],"parent":"p3","hinge":[[252,52.882],[252,132.882]],"ref":[252.05,92.882],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p10","nome":"Painel 10","pts":[[252,132.882],[282.001,52.882],[311.499,131.549],[311.499,132.882]],"parent":"p6","hinge":[[252,132.882],[282.001,52.882]],"ref":[267.04731626648004,92.89955668513335],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p2","nome":"Painel 2","pts":[[311.499,52.882],[311.499,131.549],[282.001,52.882]],"parent":"p10","hinge":[[282.001,52.882],[311.499,131.549]],"ref":[296.79681687463915,92.19794493665572],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":180},{"id":"p7","nome":"Painel 7","pts":[[12,52.882],[12,132.882],[0,100.882],[0,52.882]],"parent":"p8","hinge":[[12,52.882],[12,132.882]],"ref":[11.95,92.882],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p20","nome":"Painel 20","pts":[[162.5,342.632],[171,342.632],[171,341.882],[243,341.882],[243,342.632],[251.5,342.632],[251.194,344.887],[250.526,347.062],[249.516,349.1],[248.188,350.948],[246.579,352.556],[244.731,353.882],[169.269,353.882],[167.42,352.556],[165.811,350.948],[164.484,349.1],[163.473,347.062],[162.806,344.887]],"parent":"p19","hinge":[[171,341.882],[243,341.882]],"ref":[207,341.932],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.62,0.88],"quando":3,"interno":true,"layer":2,"angle":90},{"id":"p18","nome":"Painel 18","pts":[[252,282.882],[311.499,282.882],[311.499,289.882],[309.499,291.882],[302.4,318.382],[257,318.382],[255,285.883]],"parent":"p14","hinge":[[252,282.882],[311.499,282.882]],"ref":[281.7495,282.932],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.62,0.88],"quando":3,"interno":true,"layer":2,"angle":90},{"id":"p17","nome":"Painel 17","pts":[[102.75,282.882],[162,282.882],[159,285.883],[157,318.382],[111.851,318.382],[104.75,291.882],[102.75,289.882]],"parent":"p15","hinge":[[102.75,282.882],[162,282.882]],"ref":[132.375,282.932],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p11","nome":"Painel 11","pts":[[0,132.882],[0,100.882],[12,132.882]],"parent":"p7","hinge":[[0,100.882],[12,132.882]],"ref":[5.953183541121548,116.89955617207943],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":180}],"cortes":[[[0,132.88],[0,279.67]],[[0,279.67],[12,282.88]],[[12,52.88],[0,52.88]],[[0,52.88],[0,100.88]],[[0,100.88],[0,132.88]],[[12,282.88],[102,282.88]],[[102,52.88],[12,52.88]],[[34.5,92.88],[79.5,92.88]],[[102,282.88],[102.75,282.88]],[[162,52.88],[132,52.88]],[[132,52.88],[102,52.88]],[[104.75,291.88],[102.75,289.88]],[[102.75,289.88],[102.75,282.88]],[[111.85,318.38],[104.75,291.88]],[[157,318.38],[111.85,318.38]],[[159,285.88],[157,318.38]],[[162,282.88],[159,285.88]],[[162,282.88],[162,283.38]],[[162,283.38],[162,341.88]],[[162,341.88],[162,342.63]],[[162,342.63],[162.5,342.63]],[[162.5,342.63],[171,342.63]],[[185.5,12.38],[162.29,52.38]],[[162.29,52.38],[162,52.88]],[[162.5,342.63],[162.81,344.89]],[[162.81,344.89],[163.47,347.06]],[[163.47,347.06],[164.48,349.1]],[[164.48,349.1],[165.81,350.95]],[[165.81,350.95],[167.42,352.56]],[[167.42,352.56],[169.27,353.88]],[[169.27,353.88],[244.73,353.88]],[[171,342.63],[171,341.88]],[[191.05,5.79],[185.5,12.38]],[[198.52,1.49],[191.05,5.79]],[[207,0],[198.52,1.49]],[[215.49,1.49],[207,0]],[[222.95,5.79],[215.49,1.49]],[[228.5,12.38],[222.95,5.79]],[[252,52.88],[251.71,52.38]],[[251.71,52.38],[228.5,12.38]],[[252,342.63],[251.5,342.63]],[[251.5,342.63],[243,342.63]],[[243,342.63],[243,341.88]],[[246.58,352.56],[244.73,353.88]],[[248.19,350.95],[246.58,352.56]],[[249.52,349.1],[248.19,350.95]],[[250.53,347.06],[249.52,349.1]],[[251.19,344.89],[250.53,347.06]],[[251.5,342.63],[251.19,344.89]],[[252,282.88],[255,285.88]],[[252,341.88],[252,283.38]],[[252,283.38],[252,282.88]],[[252,341.88],[252,342.63]],[[311.5,52.88],[282,52.88]],[[282,52.88],[252,52.88]],[[255,285.88],[257,318.38]],[[257,318.38],[302.4,318.38]],[[302.4,318.38],[309.5,291.88]],[[309.5,291.88],[311.5,289.88]],[[311.5,132.88],[311.5,282.88]],[[311.5,289.88],[311.5,282.88]],[[311.5,132.88],[311.5,131.55]],[[311.5,131.55],[311.5,52.88]]],"vincos":[[[0,132.88],[12,132.88]],[[12,132.88],[102,132.88]],[[102,132.88],[162,132.88]],[[162,132.88],[252,132.88]],[[252,132.88],[311.5,132.88]],[[0,100.88],[12,132.88]],[[12,52.88],[12,132.88]],[[12,132.88],[12,282.88]],[[102,52.88],[102,132.88]],[[102,132.88],[102,282.88]],[[102,132.88],[132,52.88]],[[102.75,282.88],[162,282.88]],[[132,52.88],[162,132.88]],[[162,52.88],[162,132.88]],[[162,132.88],[162,282.88]],[[162,283.38],[252,283.38]],[[162.29,52.38],[251.71,52.38]],[[171,341.88],[243,341.88]],[[252,52.88],[252,132.88]],[[252,132.88],[252,282.88]],[[252,282.88],[311.5,282.88]],[[252,132.88],[282,52.88]],[[282,52.88],[311.5,131.55]]],"segs":[[12,282.88,102,282.88,0],[102,282.88,102,132.88,1],[162,132.88,162,282.88,1],[252,282.88,252,132.88,1],[311.5,132.88,311.5,282.88,0],[12,282.88,12,132.88,1],[0,132.88,0,279.67,0],[0,279.67,12,282.88,0],[257,318.38,302.4,318.38,0],[302.4,318.38,309.5,291.88,0],[309.5,291.88,311.5,289.88,0],[311.5,289.88,311.5,282.88,0],[311.5,282.88,311.5,282.88,0],[311.5,282.88,252,282.88,1],[252,282.88,255,285.88,0],[255,285.88,257,318.38,0],[157,318.38,111.85,318.38,0],[111.85,318.38,104.75,291.88,0],[104.75,291.88,102.75,289.88,0],[102.75,289.88,102.75,282.88,0],[102,282.88,102.75,282.88,0],[102.75,282.88,162,282.88,1],[162,282.88,159,285.88,0],[159,285.88,157,318.38,0],[162,282.88,162,341.88,0],[252,341.88,252,282.88,0],[252,283.38,162,283.38,1],[162,341.88,162,342.63,0],[162,342.63,171,342.63,0],[171,342.63,171,340.38,0],[252,341.88,252,342.63,0],[252,342.63,243,342.63,0],[243,342.63,243,340.38,0],[171,341.88,243,341.88,1],[169.27,353.88,244.73,353.88,0],[311.5,282.88,311.5,282.88,0],[311.5,132.88,311.5,52.88,0],[311.5,52.88,252,52.88,0],[252,132.88,311.5,132.88,1],[252,132.88,252,52.88,1],[162,132.88,252,132.88,1],[162,132.88,162,52.88,1],[162,52.88,102,52.88,0],[102,132.88,162,132.88,1],[102,132.88,102,52.88,1],[102,52.88,12,52.88,0],[12,132.88,102,132.88,1],[12,132.88,12,52.88,1],[12,52.88,0,52.88,0],[0,52.88,0,132.88,0],[0,132.88,12,132.88,1],[252,132.88,282,52.88,1],[162,132.88,132,52.88,1],[102,132.88,132,52.88,1],[12,132.88,0,100.88,1],[34.5,92.88,79.5,92.88,0],[252,52.88,228.5,12.38,0],[185.5,12.38,162,52.88,0],[251.71,52.38,162.29,52.38,1],[282,52.88,311.5,131.55,1],[162.5,342.63,162.81,344.89,0],[162.81,344.89,163.47,347.06,0],[163.47,347.06,164.48,349.1,0],[164.48,349.1,165.81,350.95,0],[165.81,350.95,167.42,352.56,0],[167.42,352.56,169.27,353.88,0],[251.5,342.63,251.19,344.89,0],[251.19,344.89,250.53,347.06,0],[250.53,347.06,249.52,349.1,0],[249.52,349.1,248.19,350.95,0],[248.19,350.95,246.58,352.56,0],[246.58,352.56,244.73,353.88,0],[228.5,12.38,222.95,5.79,0],[222.95,5.79,215.49,1.49,0],[215.49,1.49,207,0,0],[207,0,198.52,1.49,0],[198.52,1.49,191.05,5.79,0],[191.05,5.79,185.5,12.38,0]]}];
