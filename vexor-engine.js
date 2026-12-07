/* VEXOR 3D — Real WebGL Packaging Engine & Compiled ECMA Topologies */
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

window.VEXOR_VIEWER3D = Viewer3D;
window.VEXOR_MODELS = [{"key":"tuckin","code":"ECMA A20.20","title":"Cartucho Cosmético Tuck-In","subtitle":"Abas de poeira + tampa curva de encaixe","dims":{"L":100,"W":50,"D":156},"bbox":{"x":0,"y":0,"w":312,"h":294},"box":[-3,-3,318,300],"thickness":0.5,"axis":"z","yaw":-0.58,"pitch":0.34,"panelCount":13,"segCount":96,"panels":[{"id":"p8","nome":"Painel 8","pts":[[165,69],[265,69],[265,225],[165,225]],"parent":null,"hinge":null,"ref":null,"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p7","nome":"Painel 7","pts":[[115,72],[165,72],[165,222],[115,222]],"parent":"p8","hinge":[[165,72],[165,222]],"ref":[164.95,147],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p9","nome":"Painel 9","pts":[[265,72],[312,72],[312,222],[265,222]],"parent":"p8","hinge":[[265,72],[265,222]],"ref":[265.05,147],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p6","nome":"Painel 6","pts":[[15,72],[115,72],[115,222],[15,222]],"parent":"p7","hinge":[[115,72],[115,222]],"ref":[114.95,147],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p5","nome":"Painel 5","pts":[[0,76.019],[15,72],[15,222],[0,217.981]],"parent":"p6","hinge":[[15,72],[15,222]],"ref":[14.95,147],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p2","nome":"Painel 2","pts":[[172,19],[172,20],[258,20],[258,19],[265,19],[265,69],[165,69],[165,19]],"parent":"p8","hinge":[[165,69],[265,69]],"ref":[215,68.95],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p12","nome":"Painel 12","pts":[[172,275],[165,275],[165,225],[265,225],[265,275],[258,275],[258,274],[172,274]],"parent":"p8","hinge":[[165,225],[265,225]],"ref":[215,225.05],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p1","nome":"Painel 1","pts":[[172,19],[168,19],[168,18.5],[168.304,14.854],[169.208,11.309],[170.688,7.963],[172.701,4.908],[175.193,2.229],[178.094,0],[251.906,0],[254.807,2.229],[257.299,4.908],[259.312,7.963],[260.792,11.309],[261.696,14.854],[262,18.5],[262,19],[258,19],[258,20],[172,20]],"parent":"p2","hinge":[[172,20],[258,20]],"ref":[215,19.95],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.62,0.88],"quando":3,"interno":true,"layer":2,"angle":90},{"id":"p13","nome":"Painel 13","pts":[[172,275],[172,274],[258,274],[258,275],[262,275],[262,275.5],[261.696,279.146],[260.792,282.691],[259.312,286.037],[257.299,289.092],[254.807,291.771],[251.906,294],[178.094,294],[175.193,291.771],[172.701,289.092],[170.688,286.037],[169.208,282.691],[168.304,279.146],[168,275.5],[168,275]],"parent":"p12","hinge":[[172,274],[258,274]],"ref":[215,274.05],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.62,0.88],"quando":3,"interno":true,"layer":2,"angle":90},{"id":"p3","nome":"Painel 3","pts":[[118,72],[118,67],[119,66],[127.038,36],[158.5,36],[162,69],[165,72]],"parent":"p7","hinge":[[118,72],[165,72]],"ref":[141.5,71.95],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p11","nome":"Painel 11","pts":[[118,222],[165,222],[162,225],[158.5,258],[127.038,258],[119,228],[118,227]],"parent":"p7","hinge":[[118,222],[165,222]],"ref":[141.5,222.05],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p4","nome":"Painel 4","pts":[[265,72],[268,69],[271.5,36],[302.962,36],[311,66],[312,67],[312,72]],"parent":"p9","hinge":[[265,72],[312,72]],"ref":[288.5,71.95],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p10","nome":"Painel 10","pts":[[265,222],[312,222],[312,227],[311,228],[302.962,258],[271.5,258],[268,225]],"parent":"p9","hinge":[[265,222],[312,222]],"ref":[288.5,222.05],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90}],"segs":[[0,76.02,15,72,0],[0,76.02,0,147,0],[15,72,15,147,1],[15,72,15,72,0],[115,72,115,147,1],[165,72,165,147,1],[265,72,265,147,1],[312,72,312,147,0],[15,72,115,72,0],[165,69,265,69,1],[258,20,172,20,1],[172,21,172,19,0],[172,19,165,19,0],[165,19,165,72,0],[251.91,0,178.09,0,0],[265,72,265,19,0],[265,19,258,19,0],[258,19,258,21,0],[168,18.5,168,19,0],[262,18.5,262,19,0],[118,72,118,67,0],[118,67,119,66,0],[127.04,36,119,66,0],[158.5,36,127.04,36,0],[158.5,36,162,69,0],[165,72,162,69,0],[118,72,165,72,1],[115,72,118,72,0],[312,72,312,67,0],[312,67,311,66,0],[302.96,36,311,66,0],[271.5,36,302.96,36,0],[271.5,36,268,69,0],[265,72,268,69,0],[312,72,265,72,1],[312,72,312,72,0],[0,217.98,15,222,0],[0,217.98,0,147,0],[15,222,15,147,1],[15,222,15,222,0],[115,222,115,147,1],[165,222,165,147,1],[265,222,265,147,1],[312,222,312,147,0],[15,222,115,222,0],[165,225,265,225,1],[258,274,172,274,1],[172,273,172,275,0],[172,275,165,275,0],[165,275,165,222,0],[251.91,294,178.09,294,0],[265,222,265,275,0],[265,275,258,275,0],[258,275,258,273,0],[168,275.5,168,275,0],[262,275.5,262,275,0],[118,222,118,227,0],[118,227,119,228,0],[127.04,258,119,228,0],[158.5,258,127.04,258,0],[158.5,258,162,225,0],[165,222,162,225,0],[118,222,165,222,1],[115,222,118,222,0],[312,222,312,227,0],[312,227,311,228,0],[302.96,258,311,228,0],[271.5,258,302.96,258,0],[271.5,258,268,225,0],[265,222,268,225,0],[312,222,265,222,1],[312,222,312,222,0],[262,18.5,261.7,14.85,0],[261.7,14.85,260.79,11.31,0],[260.79,11.31,259.31,7.96,0],[259.31,7.96,257.3,4.91,0],[257.3,4.91,254.81,2.23,0],[254.81,2.23,251.91,0,0],[178.09,0,175.19,2.23,0],[175.19,2.23,172.7,4.91,0],[172.7,4.91,170.69,7.96,0],[170.69,7.96,169.21,11.31,0],[169.21,11.31,168.3,14.85,0],[168.3,14.85,168,18.5,0],[251.91,294,254.81,291.77,0],[254.81,291.77,257.3,289.09,0],[257.3,289.09,259.31,286.04,0],[259.31,286.04,260.79,282.69,0],[260.79,282.69,261.7,279.15,0],[261.7,279.15,262,275.5,0],[168,275.5,168.3,279.15,0],[168.3,279.15,169.21,282.69,0],[169.21,282.69,170.69,286.04,0],[170.69,286.04,172.7,289.09,0],[172.7,289.09,175.19,291.77,0],[175.19,291.77,178.09,294,0]]},{"key":"crashlock","code":"ECMA A60.20","title":"Fundo Automático Crash-Lock","subtitle":"Travamento mecânico inferior em 4 estágios","dims":{"L":100,"W":50,"D":123},"bbox":{"x":0,"y":0,"w":314.5,"h":228},"box":[-3,-3,320.5,234],"thickness":0.55,"axis":"z","yaw":-0.62,"pitch":0.36,"panelCount":15,"segCount":105,"panels":[{"id":"p6","nome":"Painel 6","pts":[[165,192],[165,69],[265,69],[264.95,191.405],[264.424,191.637],[264,192]],"parent":null,"hinge":null,"ref":null,"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p8","nome":"Painel 8","pts":[[115,72],[165,72],[165,192],[115.937,191.892],[115.516,191.5],[114.95,191.405]],"parent":"p6","hinge":[[165,72],[165,192]],"ref":[164.95,132],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p7","nome":"Painel 7","pts":[[264.95,191.405],[265,72],[314.5,72],[314.5,192],[265.937,191.892],[265.516,191.5]],"parent":"p6","hinge":[[265,72],[264.95,191.405]],"ref":[265.0249999956164,131.70252093714484],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p9","nome":"Painel 9","pts":[[15,72],[115,72],[114.95,191.405],[114.424,191.637],[114,192],[15,192]],"parent":"p8","hinge":[[115,72],[114.95,191.405]],"ref":[114.92500000438363,131.70247906285513],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p5","nome":"Painel 5","pts":[[0,76.019],[15,72],[15,191.5],[0,176.5]],"parent":"p9","hinge":[[15,72],[15,191.5]],"ref":[14.95,131.75],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p2","nome":"Painel 2","pts":[[172,19],[172,20],[258,20],[258,19],[265,19],[265,69],[165,69],[165,19]],"parent":"p6","hinge":[[165,69],[265,69]],"ref":[215,68.95],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p13","nome":"Painel 13","pts":[[165,192],[264,192],[260.464,195.536],[260.964,196.036],[240,217],[215,217],[215,220],[207,228],[171.348,228]],"parent":"p6","hinge":[[165,192],[264,192]],"ref":[214.5,192.05],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p12","nome":"Painel 12","pts":[[15,192],[114,192],[110.464,195.536],[110.964,196.036],[90,217],[65,217],[65,220],[57,228],[21.348,228]],"parent":"p9","hinge":[[15,192],[114,192]],"ref":[64.5,192.05],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p1","nome":"Painel 1","pts":[[172,19],[168,19],[168,18.5],[168.304,14.854],[169.208,11.309],[170.688,7.963],[172.701,4.908],[175.193,2.229],[178.094,0],[251.906,0],[254.807,2.229],[257.299,4.908],[259.312,7.963],[260.792,11.309],[261.696,14.854],[262,18.5],[262,19],[258,19],[258,20],[172,20]],"parent":"p2","hinge":[[172,20],[258,20]],"ref":[215,19.95],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.62,0.88],"quando":3,"interno":true,"layer":2,"angle":90},{"id":"p10","nome":"Painel 10","pts":[[115.937,191.892],[165,192],[140,217],[125.099,217]],"parent":"p8","hinge":[[115.937,191.892],[165,192]],"ref":[140.46838993769404,191.99599987886273],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p11","nome":"Painel 11","pts":[[265.937,191.892],[314.5,192],[289.5,217],[275.099,217]],"parent":"p7","hinge":[[265.937,191.892],[314.5,192]],"ref":[290.21838880450866,191.99599987635548],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p3","nome":"Painel 3","pts":[[118,72],[118,67],[119,66],[127.038,36],[158.5,36],[162,69],[165,72]],"parent":"p8","hinge":[[118,72],[165,72]],"ref":[141.5,71.95],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p4","nome":"Painel 4","pts":[[265,72],[268,69],[271.5,36],[302.962,36],[311,66],[312,67],[312,72]],"parent":"p7","hinge":[[265,72],[312,72]],"ref":[288.5,71.95],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p15","nome":"Painel 15","pts":[[240,217],[260.964,196.036],[263.5,198.571],[263.5,228],[251,228]],"parent":"p13","hinge":[[240,217],[260.964,196.036]],"ref":[250.51735533905932,206.55335533905932],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.62,0.88],"quando":3,"interno":true,"layer":2,"angle":90},{"id":"p14","nome":"Painel 14","pts":[[90,217],[110.964,196.036],[113.5,198.571],[113.5,228],[101,228]],"parent":"p12","hinge":[[90,217],[110.964,196.036]],"ref":[100.51735533905932,206.55335533905932],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.62,0.88],"quando":3,"interno":true,"layer":2,"angle":90}],"segs":[[0,76.02,15,72,0],[0,76.02,0,132,0],[15,72,15,132,1],[15,72,15,72,0],[115,72,115,132,1],[165,72,165,132,1],[265,72,265,132,1],[314.5,72,314.5,132,0],[15,72,115,72,0],[165,69,265,69,1],[258,20,172,20,1],[172,21,172,19,0],[172,19,165,19,0],[165,19,165,72,0],[251.91,0,178.09,0,0],[265,72,265,19,0],[265,19,258,19,0],[258,19,258,21,0],[168,18.5,168,19,0],[262,18.5,262,19,0],[118,72,118,67,0],[118,67,119,66,0],[127.04,36,119,66,0],[158.5,36,127.04,36,0],[158.5,36,162,69,0],[165,72,162,69,0],[118,72,165,72,1],[115,72,118,72,0],[312,72,312,67,0],[312,67,311,66,0],[302.96,36,311,66,0],[271.5,36,302.96,36,0],[271.5,36,268,69,0],[265,72,268,69,0],[312,72,265,72,1],[312,72,312,72,0],[0,176.5,15,191.5,0],[0,176.5,0,132,0],[15,191.5,15,132,1],[15,191.5,15,192,0],[314.5,192,314.5,132,0],[110.96,196.04,90,217,1],[110.46,195.54,113.5,198.57,0],[113.5,198.57,113.5,228,0],[65,217,90,217,0],[65,217,65,220,0],[21.35,228,57,228,0],[57,228,65,220,0],[90,217,101,228,0],[113.5,228,101,228,0],[114.42,191.64,114,192,0],[125.1,217,140,217,0],[116,192,165,192,1],[115.94,191.89,116,192,0],[116,192,125.1,217,0],[140,217,165,192,0],[260.96,196.04,240,217,1],[165,192,264,192,1],[165,192,171.35,228,0],[260.46,195.54,263.5,198.57,0],[263.5,198.57,263.5,228,0],[215,217,240,217,0],[215,217,215,220,0],[171.35,228,207,228,0],[207,228,215,220,0],[240,217,251,228,0],[263.5,228,251,228,0],[264.42,191.64,264,192,0],[264,192,260.46,195.54,0],[314.5,192,289.5,217,0],[275.1,217,289.5,217,0],[266,192,314.5,192,1],[265.94,191.89,266,192,0],[15,192,114,192,1],[15,192,21.35,228,0],[265,191.4,265,132,1],[165,192,165,132,1],[115,191.4,115,132,1],[266,192,275.1,217,0],[114,192,110.46,195.54,0],[312,72,314.5,72,0],[262,18.5,261.7,14.85,0],[261.7,14.85,260.79,11.31,0],[260.79,11.31,259.31,7.96,0],[259.31,7.96,257.3,4.91,0],[257.3,4.91,254.81,2.23,0],[254.81,2.23,251.91,0,0],[178.09,0,175.19,2.23,0],[175.19,2.23,172.7,4.91,0],[172.7,4.91,170.69,7.96,0],[170.69,7.96,169.21,11.31,0],[169.21,11.31,168.3,14.85,0],[168.3,14.85,168,18.5,0],[115.94,191.89,115.76,191.67,0],[115.76,191.67,115.52,191.5,0],[115.52,191.5,115.24,191.41,0],[115.24,191.41,114.95,191.41,0],[114.95,191.41,114.67,191.48,0],[114.67,191.48,114.42,191.64,0],[265.94,191.89,265.76,191.67,0],[265.76,191.67,265.52,191.5,0],[265.52,191.5,265.24,191.41,0],[265.24,191.41,264.95,191.41,0],[264.95,191.41,264.67,191.48,0],[264.67,191.48,264.42,191.64,0]]},{"key":"hexagonal","code":"ECMA F30.51","title":"Prisma Hexagonal Estrutural","subtitle":"Geometria poligonal de 6 faces + tampa recuada","dims":{"L":173,"W":87,"D":150},"bbox":{"x":0,"y":0,"w":577.42,"h":509.5},"box":[-3,-3,583.42,515.5],"thickness":0.5,"axis":"z","yaw":-0.52,"pitch":0.42,"panelCount":25,"segCount":119,"panels":[{"id":"p25","nome":"Painel 25","pts":[[448.011,509.502],[404.712,434.502],[447.726,359.501],[534.403,359.501],[577.416,434.502],[534.115,509.502]],"parent":null,"hinge":null,"ref":null,"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p20","nome":"Painel 20","pts":[[448.011,159.002],[534.115,159.002],[534.115,359.001],[534.403,359.501],[447.726,359.501],[448.011,359.001]],"parent":"p25","hinge":[[447.726,359.501],[534.403,359.501]],"ref":[491.0645,359.45099999999996],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p17","nome":"Painel 17","pts":[[361.411,159.002],[448.011,159.002],[448.011,359.001],[361.411,359.001]],"parent":"p20","hinge":[[448.011,159.002],[448.011,359.001]],"ref":[447.961,259.00149999999996],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":60},{"id":"p14","nome":"Painel 14","pts":[[274.807,159.002],[361.411,159.002],[361.411,359.001],[274.807,359.001],[274.807,329.002],[286.459,329.002],[289.048,328.661],[291.459,327.662],[293.531,326.073],[295.12,324.002],[296.119,321.59],[296.458,319.001],[296.458,229.003],[274.807,242.335],[274.807,222.335],[296.458,209.003],[296.458,199.002],[296.117,196.413],[295.118,194.002],[293.529,191.93],[291.458,190.341],[289.046,189.342],[286.459,189],[274.807,189]],"parent":"p17","hinge":[[361.411,159.002],[361.411,359.001]],"ref":[361.361,259.00149999999996],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":60},{"id":"p9","nome":"Painel 9","pts":[[274.807,159.002],[274.807,149.001],[275.093,148.501],[361.411,148.501],[361.411,159.002]],"parent":"p14","hinge":[[274.807,159.002],[361.411,159.002]],"ref":[318.10900000000004,158.952],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p23","nome":"Painel 23","pts":[[274.807,359.001],[361.411,359.001],[317.609,434.502]],"parent":"p14","hinge":[[274.807,359.001],[361.411,359.001]],"ref":[318.10900000000004,359.051],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p10","nome":"Painel 10","pts":[[361.411,159.002],[361.411,148.501],[447.728,148.501],[448.011,149.001],[448.011,159.002]],"parent":"p17","hinge":[[361.411,159.002],[448.011,159.002]],"ref":[404.711,158.952],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p5","nome":"Painel 5","pts":[[317.609,74.002],[361.411,74.002],[361.411,148.501],[275.093,148.501]],"parent":"p9","hinge":[[275.093,148.501],[361.411,148.501]],"ref":[318.252,148.451],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p6","nome":"Painel 6","pts":[[361.411,148.501],[361.411,74.002],[405.212,74.002],[447.728,148.501]],"parent":"p10","hinge":[[361.411,148.501],[447.728,148.501]],"ref":[404.5695,148.451],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p12","nome":"Painel 12","pts":[[448.011,159.002],[448.011,149.001],[534.115,149.001],[534.115,159.002]],"parent":"p20","hinge":[[448.011,159.002],[534.115,159.002]],"ref":[491.063,158.952],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p1","nome":"Painel 1","pts":[[405.212,74.002],[448.223,0],[481.063,0],[482.403,5],[486.063,8.661],[491.063,10],[496.063,8.661],[499.723,5],[501.063,0],[533.903,0],[576.916,74.002],[534.115,149.001],[448.011,149.001]],"parent":"p12","hinge":[[448.011,149.001],[534.115,149.001]],"ref":[491.063,148.951],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p21","nome":"Painel 21","pts":[[188.205,359.001],[188.205,329.002],[274.807,329.002],[274.807,359.001],[275.09,359.501],[187.922,359.501]],"parent":"p14","hinge":[[274.807,329.002],[274.807,359.001]],"ref":[274.757,344.00149999999996],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":60},{"id":"p24","nome":"Painel 24","pts":[[145.404,434.502],[187.922,359.501],[275.09,359.501],[317.609,434.502],[274.596,509.002],[188.416,509.002]],"parent":"p21","hinge":[[187.922,359.501],[275.09,359.501]],"ref":[231.50599999999997,359.551],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p19","nome":"Painel 19","pts":[[101.603,359.001],[101.603,159.002],[188.205,159.002],[188.205,189],[176.554,189],[173.966,189.341],[171.554,190.34],[169.483,191.929],[167.894,194],[166.895,196.412],[166.555,199.002],[166.555,289.001],[188.205,275.668],[188.205,295.668],[166.555,309.002],[166.555,319.001],[166.895,321.59],[167.894,324.001],[169.483,326.073],[171.555,327.662],[173.966,328.661],[176.554,329.002],[188.205,329.002],[188.205,359.001]],"parent":"p21","hinge":[[188.205,329.002],[188.205,359.001]],"ref":[188.155,344.00149999999996],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":60},{"id":"p16","nome":"Painel 16","pts":[[15,159.002],[101.603,159.002],[101.603,359.001],[15,359.001]],"parent":"p19","hinge":[[101.603,159.002],[101.603,359.001]],"ref":[101.553,259.00149999999996],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":60},{"id":"p15","nome":"Painel 15","pts":[[15,159.002],[15,359.001],[0,354.982],[0,163.021]],"parent":"p16","hinge":[[15,159.002],[15,359.001]],"ref":[14.95,259.00149999999996],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p7","nome":"Painel 7","pts":[[15,159.002],[15,149.001],[15.285,148.501],[101.603,148.501],[101.603,159.002]],"parent":"p16","hinge":[[15,159.002],[101.603,159.002]],"ref":[58.3015,158.952],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p8","nome":"Painel 8","pts":[[101.603,159.002],[101.603,148.501],[187.92,148.501],[188.205,149.001],[188.205,159.002]],"parent":"p19","hinge":[[101.603,159.002],[188.205,159.002]],"ref":[144.904,158.952],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p22","nome":"Painel 22","pts":[[101.603,359.001],[188.205,359.001],[145.404,434.502]],"parent":"p19","hinge":[[101.603,359.001],[188.205,359.001]],"ref":[144.904,359.051],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p3","nome":"Painel 3","pts":[[15.285,148.501],[57.801,74.002],[101.603,74.002],[101.603,148.501]],"parent":"p7","hinge":[[15.285,148.501],[101.603,148.501]],"ref":[58.443999999999996,148.451],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p4","nome":"Painel 4","pts":[[101.603,148.501],[101.603,74.002],[145.404,74.002],[187.92,148.501]],"parent":"p8","hinge":[[101.603,148.501],[187.92,148.501]],"ref":[144.76149999999998,148.451],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p13","nome":"Painel 13","pts":[[188.205,159.002],[274.807,159.002],[274.807,189],[188.205,189]],"parent":"p14","hinge":[[274.807,159.002],[274.807,189]],"ref":[274.757,174.001],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":60},{"id":"p11","nome":"Painel 11","pts":[[188.205,159.002],[188.205,149.001],[274.807,149.001],[274.807,159.002]],"parent":"p13","hinge":[[188.205,159.002],[274.807,159.002]],"ref":[231.50600000000003,158.952],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p2","nome":"Painel 2","pts":[[145.404,74.002],[188.416,0],[221.506,0],[222.846,5],[226.506,8.661],[231.506,10],[236.506,8.661],[240.167,5],[241.506,0],[274.596,0],[317.609,74.002],[274.807,149.001],[188.205,149.001]],"parent":"p11","hinge":[[188.205,149.001],[274.807,149.001]],"ref":[231.50600000000003,148.951],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p18","nome":"Painel 18","pts":[[188.205,295.668],[188.205,275.668],[274.807,222.335],[274.807,242.335]],"parent":"p14","hinge":[[274.807,222.335],[274.807,242.335]],"ref":[274.757,232.335],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90}],"segs":[[361.41,359,274.81,359,1],[274.81,359,274.81,329,1],[274.81,242.34,274.81,222.34,1],[274.81,189,274.81,159,1],[188.21,359,101.6,359,1],[188.21,159,188.21,189,1],[188.21,275.67,188.21,295.67,1],[188.21,329,188.21,359,1],[274.81,159,188.21,159,1],[274.81,159,274.81,149,0],[361.41,159,274.81,159,1],[188.21,149,188.21,159,0],[188.21,159,101.6,159,1],[101.6,359,15,359,0],[101.6,159,101.6,359,1],[448.01,359,361.41,359,0],[361.41,359,361.41,159,1],[534.12,159,534.12,359,0],[448.01,359,448.01,159,1],[15,159,15,149,0],[101.6,149,101.6,159,0],[101.6,159,15,159,1],[361.41,159,361.41,149,0],[448.01,159,361.41,159,1],[448.01,159,448.01,149,0],[534.12,149,534.12,159,0],[534.12,159,448.01,159,1],[274.81,149,317.61,74,0],[317.61,74,361.41,74,0],[361.41,74,361.41,149,0],[275.09,148.5,361.41,148.5,1],[448.01,149,405.21,74,0],[405.21,74,361.41,74,0],[361.41,74,361.41,149,0],[447.73,148.5,361.41,148.5,1],[188.21,149,145.4,74,0],[145.4,74,101.6,74,0],[101.6,74,101.6,149,0],[187.92,148.5,101.6,148.5,1],[15,149,57.8,74,0],[57.8,74,101.6,74,0],[101.6,74,101.6,149,0],[15.29,148.5,101.6,148.5,1],[15,359,15,159,1],[15,159,0,163.02,0],[0,163.02,0,354.98,0],[0,354.98,15,359,0],[176.55,329,286.46,329,0],[166.56,319,166.56,309,0],[296.46,319,296.46,229,0],[166.56,309,296.46,229,0],[286.46,189,176.55,189,0],[296.46,199,296.46,209,0],[166.56,199,166.56,289,0],[296.46,209,166.56,289,0],[274.81,359,317.61,434.5,0],[317.61,434.5,274.6,509,0],[274.6,509,188.42,509,0],[188.42,509,145.4,434.5,0],[145.4,434.5,188.21,359,0],[275.09,359.5,187.92,359.5,1],[534.12,359,577.42,434.5,0],[577.42,434.5,534.12,509.5,0],[534.12,509.5,448.01,509.5,0],[448.01,509.5,404.71,434.5,0],[404.71,434.5,448.01,359,0],[534.4,359.5,447.73,359.5,1],[361.41,359,317.61,434.5,0],[101.6,359,145.4,434.5,0],[188.21,149,145.4,74,0],[145.4,74,188.42,0,0],[188.42,0,221.51,0,0],[241.51,0,274.6,0,0],[274.6,0,317.61,74,0],[317.61,74,274.81,149,0],[188.21,149,274.81,149,1],[448.01,149,405.21,74,0],[405.21,74,448.22,0,0],[448.22,0,481.06,0,0],[501.06,0,533.9,0,0],[533.9,0,576.92,74,0],[576.92,74,534.12,149,0],[448.01,149,534.12,149,1],[481.06,0,482.4,5,0],[482.4,5,486.06,8.66,0],[486.06,8.66,491.06,10,0],[491.06,10,496.06,8.66,0],[496.06,8.66,499.72,5,0],[499.72,5,501.06,0,0],[166.56,319,166.9,321.59,0],[166.9,321.59,167.89,324,0],[167.89,324,169.48,326.07,0],[169.48,326.07,171.56,327.66,0],[171.56,327.66,173.97,328.66,0],[173.97,328.66,176.56,329,0],[286.46,329,289.05,328.66,0],[289.05,328.66,291.46,327.66,0],[291.46,327.66,293.53,326.07,0],[293.53,326.07,295.12,324,0],[295.12,324,296.12,321.59,0],[296.12,321.59,296.46,319,0],[296.46,199,296.12,196.41,0],[296.12,196.41,295.12,194,0],[295.12,194,293.53,191.93,0],[293.53,191.93,291.46,190.34,0],[291.46,190.34,289.05,189.34,0],[289.05,189.34,286.46,189,0],[176.55,189,173.97,189.34,0],[173.97,189.34,171.55,190.34,0],[171.55,190.34,169.48,191.93,0],[169.48,191.93,167.89,194,0],[167.89,194,166.9,196.41,0],[166.9,196.41,166.55,199,0],[221.51,0,222.85,5,0],[222.85,5,226.51,8.66,0],[226.51,8.66,231.51,10,0],[231.51,10,236.51,8.66,0],[236.51,8.66,240.17,5,0],[240.17,5,241.51,0,0]]},{"key":"pillow","code":"ECMA F70.01","title":"Pillow Pack — Vinco Curvo","subtitle":"Malha subdividida com abaulamento Newton-Raphson","dims":{"L":135,"W":12,"D":150},"bbox":{"x":0,"y":0,"w":281.5,"h":177},"box":[-3,-3,287.5,183],"thickness":0.45,"axis":"z","yaw":-0.55,"pitch":0.32,"panelCount":7,"segCount":78,"panels":[{"id":"p3","nome":"Painel 3","pts":[[12,13.5],[33.841,20.956],[56.471,25.482],[79.5,27],[102.529,25.482],[125.159,20.956],[147,13.5],[147,163.5],[125.159,156.043],[102.529,151.517],[79.5,150],[56.471,151.517],[33.841,156.043],[12,163.5]],"parent":null,"hinge":null,"ref":null,"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0],"quando":1,"interno":false,"layer":0,"angle":90,"arch":{"o":[12,0],"e":[1,0],"w":135,"alpha":0.37298829690066493}},{"id":"p4","nome":"Painel 4","pts":[[147,13.5],[168.754,20.956],[191.302,25.482],[214.249,27],[237.196,25.482],[259.744,20.956],[281.499,13.5],[281.499,163.5],[259.745,156.044],[237.197,151.517],[214.25,150],[191.303,151.517],[168.755,156.044],[147,163.5]],"parent":"p3","hinge":[[147,13.5],[147,163.5]],"ref":[147.05,88.5],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":180,"arch":{"o":[147,0],"e":[1,0],"w":134.49900000000002,"alpha":0.37298829690066493}},{"id":"p5","nome":"Painel 5","pts":[[12,13.5],[12,163.5],[0,151.5],[0,25.5]],"parent":"p3","hinge":[[12,13.5],[12,163.5]],"ref":[11.95,88.5],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":158.63},{"id":"p7","nome":"Painel 7","pts":[[12,163.5],[33.841,156.043],[56.471,151.517],[79.5,150],[102.529,151.517],[125.159,156.043],[147,163.5],[138.305,166.723],[129.457,169.499],[120.479,171.82],[111.395,173.679],[102.227,175.073],[93,175.998],[88.735,174.009],[84.189,172.791],[79.5,172.381],[74.812,172.791],[70.265,174.009],[66,175.998],[56.773,175.073],[47.605,173.679],[38.521,171.819],[29.543,169.499],[20.695,166.723]],"parent":"p3","hinge":[[147,163.5],[12,163.5]],"ref":[67.98878655022803,150.80839186895275],"curve":{"h0":[147,163.5],"h1":[12,163.5],"e":[-1,0],"nIn":[0,1],"len":135,"pts":[[0,0],[0.16178518518518514,-7.456999999999994],[0.3294148148148148,-11.983000000000004],[0.5,-13.5],[0.6705851851851852,-11.983000000000004],[0.8382148148148147,-7.456999999999994],[1,0]],"maxSag":-13.5},"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":1,"angle":90,"pillowCap":{"dMax":[3.223000000000013,7.919499290325529,9.839998580651063,14.081497870976595,15.908799999999989,18.8928,21.411800000000007,22.53680000000001,24.51584706239958,24.88638529679968,25.25692353119978,25.62746176559989,24.008999999999986,25.62746176559989,25.25692353119978,24.88638529679968,24.51584706239958,22.536800000000007,21.411800000000007,18.892799999999998,15.90779999999998,14.080497870976584,9.839998580651061,7.9194992903255255,3.223000000000013]}},{"id":"p1","nome":"Painel 1","pts":[[12,13.5],[20.695,10.276],[29.543,7.501],[38.521,5.18],[47.605,3.32],[56.773,1.926],[66,1.002],[70.265,2.991],[74.812,4.209],[79.5,4.619],[84.189,4.209],[88.735,2.991],[93,1.002],[102.227,1.926],[111.395,3.32],[120.479,5.18],[129.457,7.501],[138.305,10.277],[147,13.5],[125.159,20.956],[102.529,25.482],[79.5,27],[56.471,25.482],[33.841,20.956]],"parent":"p3","hinge":[[147,13.5],[12,13.5]],"ref":[67.98878870733844,26.191108273190416],"curve":{"h0":[147,13.5],"h1":[12,13.5],"e":[-1,0],"nIn":[0,-1],"len":135,"pts":[[0,0],[0.16178518518518514,-7.4559999999999995],[0.3294148148148148,-11.982],[0.5,-13.5],[0.6705851851851852,-11.982],[0.8382148148148147,-7.4559999999999995],[1,0]],"maxSag":-13.5},"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":1,"angle":90,"pillowCap":{"dMax":[3.2230000000000008,7.919241747172748,9.839483494345497,14.080725241518248,15.907800000000002,18.8928,21.4118,22.5368,24.5148700334361,24.885652525077077,25.25643501671805,25.627217508359024,24.009,25.627217508359024,25.25643501671805,24.885652525077077,24.514870033436104,22.5368,21.4118,18.8928,15.907799999999998,14.080725241518243,9.839483494345497,7.919241747172745,3.224]}},{"id":"p6","nome":"Painel 6","pts":[[147,163.5],[168.755,156.044],[191.303,151.517],[214.25,150],[237.197,151.517],[259.745,156.044],[281.499,163.5],[259.744,170.956],[237.196,175.482],[214.249,177],[191.302,175.482],[168.754,170.956]],"parent":"p4","hinge":[[281.499,163.5],[147,163.5]],"ref":[248.46115782147348,153.82952174539787],"curve":{"h0":[281.499,163.5],"h1":[147,163.5],"e":[-1,0],"nIn":[0,1],"len":134.49900000000002,"pts":[[0,0],[0.16174097948683644,-7.455999999999989],[0.32938534858995244,-11.983000000000004],[0.49999628250024175,-13.5],[0.670607216410531,-11.983000000000004],[0.838251585513647,-7.455999999999989],[1,0]],"maxSag":-13.5},"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.62,0.88],"quando":3,"interno":true,"layer":0,"angle":90,"pillowCap":{"dMax":[0,1.9207665716649767,11.297533143329943,13.21829971499492,15.045011242682254,16.17016087346991,21.82131050425758,22.946460135045236,24.00010380441888,24.3705861169216,26.259068429424325,26.629550741927048,26.99996694557023,26.629484633067506,26.259002320564782,24.37052000806206,24.000037695559335,22.94625936335817,21.821109732570513,16.16996010178285,15.044810470995188,13.21803484256491,11.297356561709938,1.9206782808549718,0]}},{"id":"p2","nome":"Painel 2","pts":[[147,13.5],[168.755,6.044],[191.303,1.517],[214.25,0],[237.197,1.517],[259.745,6.044],[281.499,13.5],[259.744,20.956],[237.196,25.482],[214.249,27],[191.302,25.482],[168.754,20.956]],"parent":"p4","hinge":[[281.499,13.5],[147,13.5]],"ref":[248.46015991136554,23.16997783505734],"curve":{"h0":[281.499,13.5],"h1":[147,13.5],"e":[-1,0],"nIn":[0,-1],"len":134.49900000000002,"pts":[[0,0],[0.161748414486353,-7.4559999999999995],[0.3293927835894692,-11.982],[0.5000037174997585,-13.5],[0.6706146514100477,-11.982],[0.8382590205131638,-7.4559999999999995],[1,0]],"maxSag":-13.5},"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.62,0.88],"quando":3,"interno":true,"layer":0,"angle":90,"pillowCap":{"dMax":[0,1.9206782808549763,11.297356561709954,13.21803484256493,15.044781133581694,16.169682222370056,21.821583311158417,22.946484399946776,24.000060792260424,24.37078732514054,26.258513858020656,26.62924039090077,26.999966923780885,26.629306543339,26.258580010458886,24.37085347757877,24.000126944698653,22.946685127284017,21.821784038495657,16.169882949707294,15.04498186091893,13.218299714994949,11.297533143329968,1.9207665716649815,0]}}],"segs":[[281.5,13.5,281.5,163.5,0],[147,163.5,147,13.5,1],[12,163.5,12,13.5,1],[12,13.5,0,25.5,0],[0,25.5,0,151.5,0],[0,151.5,12,163.5,0],[66,1,70.27,2.99,0],[70.27,2.99,74.81,4.21,0],[74.81,4.21,79.5,4.62,0],[79.5,4.62,84.19,4.21,0],[84.19,4.21,88.74,2.99,0],[88.74,2.99,93,1,0],[12,13.5,20.7,10.28,0],[20.7,10.28,29.54,7.5,0],[29.54,7.5,38.52,5.18,0],[38.52,5.18,47.61,3.32,0],[47.61,3.32,56.77,1.93,0],[56.77,1.93,66,1,0],[93,1,102.23,1.93,0],[102.23,1.93,111.4,3.32,0],[111.4,3.32,120.48,5.18,0],[120.48,5.18,129.46,7.5,0],[129.46,7.5,138.31,10.28,0],[138.31,10.28,147,13.5,0],[66,176,70.27,174.01,0],[70.27,174.01,74.81,172.79,0],[74.81,172.79,79.5,172.38,0],[79.5,172.38,84.19,172.79,0],[84.19,172.79,88.74,174.01,0],[88.74,174.01,93,176,0],[12,163.5,20.7,166.72,0],[20.7,166.72,29.54,169.5,0],[29.54,169.5,38.52,171.82,0],[38.52,171.82,47.61,173.68,0],[47.61,173.68,56.77,175.07,0],[56.77,175.07,66,176,0],[93,176,102.23,175.07,0],[102.23,175.07,111.4,173.68,0],[111.4,173.68,120.48,171.82,0],[120.48,171.82,129.46,169.5,0],[129.46,169.5,138.31,166.72,0],[138.31,166.72,147,163.5,0],[147,13.5,168.76,6.04,0],[168.76,6.04,191.3,1.52,0],[191.3,1.52,214.25,0,0],[214.25,0,237.2,1.52,0],[237.2,1.52,259.75,6.04,0],[259.75,6.04,281.5,13.5,0],[281.5,163.5,259.74,170.96,0],[259.74,170.96,237.2,175.48,0],[237.2,175.48,214.25,177,0],[214.25,177,191.3,175.48,0],[191.3,175.48,168.75,170.96,0],[168.75,170.96,147,163.5,0],[281.5,13.5,259.74,20.96,1],[259.74,20.96,237.2,25.48,1],[237.2,25.48,214.25,27,1],[214.25,27,191.3,25.48,1],[191.3,25.48,168.75,20.96,1],[168.75,20.96,147,13.5,1],[147,163.5,168.76,156.04,1],[168.76,156.04,191.3,151.52,1],[191.3,151.52,214.25,150,1],[214.25,150,237.2,151.52,1],[237.2,151.52,259.75,156.04,1],[259.75,156.04,281.5,163.5,1],[147,13.5,125.16,20.96,1],[125.16,20.96,102.53,25.48,1],[102.53,25.48,79.5,27,1],[79.5,27,56.47,25.48,1],[56.47,25.48,33.84,20.96,1],[33.84,20.96,12,13.5,1],[12,163.5,33.84,156.04,1],[33.84,156.04,56.47,151.52,1],[56.47,151.52,79.5,150,1],[79.5,150,102.53,151.52,1],[102.53,151.52,125.16,156.04,1],[125.16,156.04,147,163.5,1]]},{"key":"gable","code":"ECMA A20.75","title":"Maleta Gable-Top com Trava","subtitle":"Fechamento estrutural superior + 20 painéis","dims":{"L":90,"W":60,"D":151},"bbox":{"x":0,"y":0,"w":311.5,"h":353.88},"box":[-3,-3,317.5,359.88],"thickness":0.55,"axis":"z","yaw":-0.6,"pitch":0.34,"panelCount":20,"segCount":78,"panels":[{"id":"p16","nome":"Painel 16","pts":[[162,132.882],[252,132.882],[252,283.382],[162,283.382]],"parent":null,"hinge":null,"ref":null,"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p15","nome":"Painel 15","pts":[[102,132.882],[162,132.882],[162,282.882],[102,282.882]],"parent":"p16","hinge":[[162,132.882],[162,282.882]],"ref":[161.95,207.882],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p14","nome":"Painel 14","pts":[[252,132.882],[311.499,132.882],[311.499,282.882],[252,282.882]],"parent":"p16","hinge":[[252,132.882],[252,282.882]],"ref":[252.05,207.882],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p13","nome":"Painel 13","pts":[[12,282.882],[12,132.882],[102,132.882],[102,282.882]],"parent":"p15","hinge":[[102,132.882],[102,282.882]],"ref":[101.95,207.882],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p12","nome":"Painel 12","pts":[[0,132.882],[12,132.882],[12,282.882],[0,279.667]],"parent":"p13","hinge":[[12,132.882],[12,282.882]],"ref":[11.95,207.882],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p3","nome":"Painel 3","pts":[[162,132.882],[162,52.882],[162.29,52.382],[251.709,52.382],[252,52.882],[252,132.882]],"parent":"p16","hinge":[[162,132.882],[252,132.882]],"ref":[207,132.832],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p19","nome":"Painel 19","pts":[[162,283.382],[252,283.382],[252,342.632],[243,342.632],[243,341.882],[171,341.882],[171,342.632],[162,342.632]],"parent":"p16","hinge":[[162,283.382],[252,283.382]],"ref":[207,283.432],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p8","nome":"Painel 8","pts":[[12,52.882],[102,52.882],[102,132.882],[12,132.882]],"parent":"p13","hinge":[[12,132.882],[102,132.882]],"ref":[57,132.832],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p1","nome":"Painel 1","pts":[[185.5,12.382],[191.049,5.792],[198.515,1.493],[207,0],[215.485,1.493],[222.95,5.792],[228.5,12.382],[251.709,52.382],[162.29,52.382]],"parent":"p3","hinge":[[162.29,52.382],[251.709,52.382]],"ref":[206.9995,52.332],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p5","nome":"Painel 5","pts":[[162,132.882],[132,52.882],[162,52.882]],"parent":"p3","hinge":[[162,52.882],[162,132.882]],"ref":[161.95,92.882],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p9","nome":"Painel 9","pts":[[102,132.882],[132,52.882],[162,132.882]],"parent":"p5","hinge":[[132,52.882],[162,132.882]],"ref":[146.95318354112155,92.89955617207943],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":180},{"id":"p4","nome":"Painel 4","pts":[[102,132.882],[102,52.882],[132,52.882]],"parent":"p9","hinge":[[102,132.882],[132,52.882]],"ref":[116.95318354112155,92.86444382792058],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":180},{"id":"p6","nome":"Painel 6","pts":[[252,132.882],[252,52.882],[282.001,52.882]],"parent":"p3","hinge":[[252,52.882],[252,132.882]],"ref":[252.05,92.882],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0,0.45],"quando":1,"interno":false,"layer":0,"angle":90},{"id":"p10","nome":"Painel 10","pts":[[252,132.882],[282.001,52.882],[311.499,131.549],[311.499,132.882]],"parent":"p6","hinge":[[252,132.882],[282.001,52.882]],"ref":[267.04731626648004,92.89955668513335],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p2","nome":"Painel 2","pts":[[311.499,52.882],[311.499,131.549],[282.001,52.882]],"parent":"p10","hinge":[[282.001,52.882],[311.499,131.549]],"ref":[296.79681687463915,92.19794493665572],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":180},{"id":"p7","nome":"Painel 7","pts":[[12,52.882],[12,132.882],[0,100.882],[0,52.882]],"parent":"p8","hinge":[[12,52.882],[12,132.882]],"ref":[11.95,92.882],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.72,1],"quando":4,"interno":false,"layer":0,"angle":90},{"id":"p20","nome":"Painel 20","pts":[[162.5,342.632],[171,342.632],[171,341.882],[243,341.882],[243,342.632],[251.5,342.632],[251.194,344.887],[250.526,347.062],[249.516,349.1],[248.188,350.948],[246.579,352.556],[244.731,353.882],[169.269,353.882],[167.42,352.556],[165.811,350.948],[164.484,349.1],[163.473,347.062],[162.806,344.887]],"parent":"p19","hinge":[[171,341.882],[243,341.882]],"ref":[207,341.932],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.62,0.88],"quando":3,"interno":true,"layer":2,"angle":90},{"id":"p18","nome":"Painel 18","pts":[[252,282.882],[311.499,282.882],[311.499,289.882],[309.499,291.882],[302.4,318.382],[257,318.382],[255,285.883]],"parent":"p14","hinge":[[252,282.882],[311.499,282.882]],"ref":[281.7495,282.932],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.62,0.88],"quando":3,"interno":true,"layer":2,"angle":90},{"id":"p17","nome":"Painel 17","pts":[[102.75,282.882],[162,282.882],[159,285.883],[157,318.382],[111.851,318.382],[104.75,291.882],[102.75,289.882]],"parent":"p15","hinge":[[102.75,282.882],[162,282.882]],"ref":[132.375,282.932],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":90},{"id":"p11","nome":"Painel 11","pts":[[0,132.882],[0,100.882],[12,132.882]],"parent":"p7","hinge":[[0,100.882],[12,132.882]],"ref":[5.953183541121548,116.89955617207943],"curve":null,"tear":false,"zipStrip":false,"zipAfter":false,"tearAngle":-105,"stage":[0.45,0.68],"quando":2,"interno":true,"layer":2,"angle":180}],"segs":[[12,282.88,102,282.88,0],[102,282.88,102,132.88,1],[162,132.88,162,282.88,1],[252,282.88,252,132.88,1],[311.5,132.88,311.5,282.88,0],[12,282.88,12,132.88,1],[0,132.88,0,279.67,0],[0,279.67,12,282.88,0],[257,318.38,302.4,318.38,0],[302.4,318.38,309.5,291.88,0],[309.5,291.88,311.5,289.88,0],[311.5,289.88,311.5,282.88,0],[311.5,282.88,311.5,282.88,0],[311.5,282.88,252,282.88,1],[252,282.88,255,285.88,0],[255,285.88,257,318.38,0],[157,318.38,111.85,318.38,0],[111.85,318.38,104.75,291.88,0],[104.75,291.88,102.75,289.88,0],[102.75,289.88,102.75,282.88,0],[102,282.88,102.75,282.88,0],[102.75,282.88,162,282.88,1],[162,282.88,159,285.88,0],[159,285.88,157,318.38,0],[162,282.88,162,341.88,0],[252,341.88,252,282.88,0],[252,283.38,162,283.38,1],[162,341.88,162,342.63,0],[162,342.63,171,342.63,0],[171,342.63,171,340.38,0],[252,341.88,252,342.63,0],[252,342.63,243,342.63,0],[243,342.63,243,340.38,0],[171,341.88,243,341.88,1],[169.27,353.88,244.73,353.88,0],[311.5,282.88,311.5,282.88,0],[311.5,132.88,311.5,52.88,0],[311.5,52.88,252,52.88,0],[252,132.88,311.5,132.88,1],[252,132.88,252,52.88,1],[162,132.88,252,132.88,1],[162,132.88,162,52.88,1],[162,52.88,102,52.88,0],[102,132.88,162,132.88,1],[102,132.88,102,52.88,1],[102,52.88,12,52.88,0],[12,132.88,102,132.88,1],[12,132.88,12,52.88,1],[12,52.88,0,52.88,0],[0,52.88,0,132.88,0],[0,132.88,12,132.88,1],[252,132.88,282,52.88,1],[162,132.88,132,52.88,1],[102,132.88,132,52.88,1],[12,132.88,0,100.88,1],[34.5,92.88,79.5,92.88,0],[252,52.88,228.5,12.38,0],[185.5,12.38,162,52.88,0],[251.71,52.38,162.29,52.38,1],[282,52.88,311.5,131.55,1],[162.5,342.63,162.81,344.89,0],[162.81,344.89,163.47,347.06,0],[163.47,347.06,164.48,349.1,0],[164.48,349.1,165.81,350.95,0],[165.81,350.95,167.42,352.56,0],[167.42,352.56,169.27,353.88,0],[251.5,342.63,251.19,344.89,0],[251.19,344.89,250.53,347.06,0],[250.53,347.06,249.52,349.1,0],[249.52,349.1,248.19,350.95,0],[248.19,350.95,246.58,352.56,0],[246.58,352.56,244.73,353.88,0],[228.5,12.38,222.95,5.79,0],[222.95,5.79,215.49,1.49,0],[215.49,1.49,207,0,0],[207,0,198.52,1.49,0],[198.52,1.49,191.05,5.79,0],[191.05,5.79,185.5,12.38,0]]}];
