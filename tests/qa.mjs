#!/usr/bin/env node
/**
 * VEXOR 3D — Suíte Automatizada de QA, Segurança & Regressão CAD (1.782 modelos)
 * Uso: node tests/qa.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
let passed = 0;

function check(label, fn) {
  try {
    fn();
    passed++;
    console.log(`  [OK] ${label}`);
  } catch (err) {
    console.error(`  [FAIL] ${label}: ${err.message}`);
    process.exitCode = 1;
  }
}

console.log('\n=== 1. SINTAXE JS / JSON / HTML ===');
for (const jf of ['vercel.json', 'manifest.webmanifest', 'ecma/catalogo.json']) {
  check(`JSON válido: ${jf}`, () => JSON.parse(fs.readFileSync(path.join(ROOT, jf), 'utf8')));
}
for (const jsf of ['sw.js', 'pwa.js', 'vexor-engine.js', 'api/_supabase.js', 'api/admin.js', 'api/verify-ip.js', 'api/studio.js', 'api/heartbeat.js', 'api/public-config.js', 'api/keepalive.js', 'illustrator-plugin/jsx/hostscript.jsx']) {
  check(`Sintaxe JS: ${jsf}`, () => new Function(fs.readFileSync(path.join(ROOT, jsf), 'utf8')));
}
for (const hf of ['index.html', 'admin.html', 'api/_studio.html', 'illustrator-plugin/index.html']) {
  check(`Scripts inline HTML: ${hf}`, () => {
    const html = fs.readFileSync(path.join(ROOT, hf), 'utf8');
    const re = /<script(?![^>]*\bsrc=)(?![^>]*\btype=["'](?!text\/javascript|module))[^>]*>([\s\S]*?)<\/script>/gi;
    let m, count = 0;
    while ((m = re.exec(html)) !== null) { count++; new Function(m[1]); }
    assert.ok(count >= 1, 'Nenhum bloco <script> encontrado');
  });
}

console.log('\n=== 2. COMPATIBILIDADE ES3 DO PLUGIN ILLUSTRATOR ===');
check('hostscript.jsx estritamente ES3 (sem let/const/arrow/template/includes)', () => {
  const jsx = fs.readFileSync(path.join(ROOT, 'illustrator-plugin/jsx/hostscript.jsx'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').replace(/'[^']*'/g, "''").replace(/"[^"]*"/g, '""');
  assert.ok(!/\b(let|const)\s+[a-zA-Z_$]/.test(jsx), 'Encontrado let/const em ExtendScript');
  assert.ok(!/=>/.test(jsx), 'Encontrada arrow function em ExtendScript');
  assert.ok(!/`/.test(jsx), 'Encontrado template literal em ExtendScript');
  assert.ok(!/\.includes\(/.test(jsx), 'Encontrado .includes() em ExtendScript');
});
check('illustrator-plugin/index.html valida e.origin', () => {
  const p = fs.readFileSync(path.join(ROOT, 'illustrator-plugin/index.html'), 'utf8');
  assert.ok(p.includes("e.origin !== 'https://vexor3d.vercel.app'"));
});
check('_isFinishLayerName não captura "Luva" nem "Photo"', () => {
  const jsx = fs.readFileSync(path.join(ROOT, 'illustrator-plugin/jsx/hostscript.jsx'), 'utf8');
  const fn = new Function(jsx + '\nreturn _isFinishLayerName;')();
  assert.equal(fn('Luva'), false);
  assert.equal(fn('Photo'), false);
  assert.equal(fn('ACABAMENTO_HOT_UV'), true);
  assert.equal(fn('Hot Stamping'), true);
  assert.equal(fn('Verniz UV'), true);
});

console.log('\n=== 3. SEGURANÇA, SERVER-SIDE GATE & DEPLOY ===');
check('Contratos vercel.json + api/studio.js + api/_studio.html', () => {
  const v = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  assert.equal(v.functions?.['api/studio.js']?.includeFiles, 'api/_studio.html');
  assert.ok(fs.readFileSync(path.join(ROOT, 'api/_studio.html'), 'utf8').includes('<!-- IP_GATE_START -->'));
  assert.equal(fs.existsSync(path.join(ROOT, 'studio.html')), false, 'studio.html não deve existir na raiz pública');
  const studioMod = require(path.join(ROOT, 'api/studio.js'));
  const verifyMod = require(path.join(ROOT, 'api/verify-ip.js'));
  assert.equal(typeof studioMod, 'function');
  assert.equal(typeof verifyMod.evaluateStudioAccess, 'function');
});
check('.vercelignore protege dist, .agents, AGENTS.md e tests', () => {
  const ig = fs.readFileSync(path.join(ROOT, '.vercelignore'), 'utf8');
  for (const item of ['dist', '.agents', 'AGENTS.md', 'tests']) {
    assert.ok(ig.split(/\r?\n/).includes(item), `Faltando ${item} no .vercelignore`);
  }
});
check('api/_supabase.js sem bypass x-admin-password e trial_watermark_html=true', () => {
  const sb = fs.readFileSync(path.join(ROOT, 'api/_supabase.js'), 'utf8');
  assert.ok(!sb.includes("x-admin-password"), 'Header legado x-admin-password ainda presente');
  assert.ok(!sb.includes('trial_watermark_html !== undefined ? Boolean(s.trial_watermark_html) : false'));
});
check('sw.js nunca faz cache de /studio, /vinco, /admin ou /api/', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("'/studio'") && sw.includes("'/vinco'") && sw.includes('!res.redirected'));
});

console.log('\n=== 4. REGRESSÃO CAD NOS 1.782 MODELOS ECMA ===');
const studioHtml = fs.readFileSync(path.join(ROOT, 'api/_studio.html'), 'utf8');
const s1 = studioHtml.indexOf('function bridgarFuros(');
const e1 = studioHtml.indexOf('function clipHalf(', s1);
const { triangular } = new Function(studioHtml.slice(s1, e1) + '\nreturn { triangular };')();
const s2 = studioHtml.indexOf('function reconhecer(');
const e2 = studioHtml.indexOf('\n}', studioHtml.indexOf('return { paineis, furos:', s2)) + 2;
const { reconhecer } = new Function(studioHtml.slice(s2, e2) + '\nreturn { reconhecer };')();

const loadModel = file => {
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'ecma/modelos', file), 'utf8'));
  const segs = d.s.map(([x0, y0, x1, y1, t]) => ({ a: [x0, y0], b: [x1, y1], t: t === 0 ? 'cut' : (t === 2 ? 'perf' : 'crease') }));
  return reconhecer(segs, 1.5);
};

check('Varredura completa nos 1.782 modelos (0 r.erro, 0 vazios)', () => {
  const files = fs.readdirSync(path.join(ROOT, 'ecma/modelos')).filter(f => f.endsWith('.json'));
  assert.equal(files.length, 1782);
  let errs = 0;
  for (const f of files) {
    const r = loadModel(f);
    if (r.erro || !r.paineis || r.paineis.length === 0) errs++;
  }
  assert.equal(errs, 0, `${errs} modelos falharam em reconhecer()`);
});

check('Modelos de referência (Hexagonal, Chanfro 45°, Trapézio, Antiprisma, Berço 3D, Picote 3D)', () => {
  // Retangular padrão
  assert.equal(loadModel('ecma_a2120.json').paineis.every(p => p.angle === 90), true);
  // Hexagonal 60°
  assert.equal(loadModel('ecma_c1040_20.json').paineis.filter(p => p.angle === 60).length, 6);
  assert.equal(loadModel('ecma_c1040.json').paineis.filter(p => p.angle === 60).length, 6);
  assert.equal(loadModel('ecma_c2040.json').paineis.filter(p => p.angle === 60).length, 6);
  // Chanfro 45°
  assert.equal(loadModel('ecma_e1220.json').paineis.filter(p => p.angle === 45).length, 10);
  // Trapézio isósceles
  const e2210 = loadModel('ecma_e2210.json');
  assert.ok(e2210.paineis.some(p => p.angle === 104.48) && e2210.paineis.some(p => p.angle === 75.52));
  // Antiprisma hexagonal
  const f6082 = loadModel('ecma_f6082.json');
  assert.ok(f6082.paineis.some(p => p.angle === 74.46) && f6082.paineis.some(p => p.angle === 42.94));
  // Berço vazado com furos 3D + abas
  const f8013 = loadModel('ecma_f8013.json');
  assert.ok(f8013.paineis.length >= 26 && f8013.paineis.some(p => p.holes?.length === 2));
  assert.ok(loadModel('ecma_f8001.json').paineis.length >= 5);
  // Picote destacável 3D
  const x14 = loadModel('ecma_x14.json');
  assert.ok(x14.paineis.some(p => p.tear === true));
  // Triangulação exata dos furos do X14 e F8013
  const polyArea = pts => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  for (const r of [f8013, x14]) {
    const host = r.paineis.find(p => p.holes?.length);
    const tris = triangular(host.pts, host.holes);
    let ta = 0;
    for (let i = 0; i < tris.length; i += 3) {
      const [a, b, c] = [tris[i], tris[i + 1], tris[i + 2]];
      ta += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    }
    const exp = polyArea(host.pts) - host.holes.reduce((s, h) => s + polyArea(h), 0);
    assert.ok(Math.abs(ta - exp) < 1, `Erro de triangulação de furo: ${Math.abs(ta - exp)}`);
  }
});

console.log(`\nResumo QA: ${passed} verificações passaram${process.exitCode ? ' (COM FALHAS)' : ' — 100% VERDE!'}\n`);
