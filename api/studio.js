const fs = require('node:fs');
const path = require('node:path');
const { evaluateStudioAccess } = require('./verify-ip');

let cachedStudioHtml = null;

function getStudioTemplate() {
  if (cachedStudioHtml) return cachedStudioHtml;
  const p = path.join(__dirname, '_studio.html');
  cachedStudioHtml = fs.readFileSync(p, 'utf8');
  return cachedStudioHtml;
}

function escHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderBlockedPage(data) {
  const title = escHtml(data.title || 'Acesso não liberado');
  const message = escHtml(data.message || 'Seu computador ainda não está liberado para acessar o Estúdio.');
  const ip = escHtml(data.ip || '');
  const waNum = String(data.whatsapp_number || '5531975385879').replace(/\D/g, '') || '5531975385879';
  const waText = encodeURIComponent(
    `Olá! Quero liberar meu acesso ao VEXOR 3D.${data.ip ? ' Meu IP: ' + data.ip : ''}`
  );
  const waHref = `https://wa.me/${waNum}?text=${waText}`;
  const isMaint = data.reason === 'MAINTENANCE';
  const badgeText = isMaint ? 'MANUTENÇÃO PROGRAMADA' : 'VEXOR 3D • ACESSO PROTEGIDO';

  return `<!doctype html>
<html lang="pt-BR"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${title} — VEXOR 3D</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=3">
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:radial-gradient(ellipse 80% 50% at 50% 10%,rgba(30,107,255,.22),transparent 65%),#06080d;color:#f2f5fa;font:15px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
  .card{width:100%;max-width:460px;background:rgba(15,21,34,.92);border:1px solid rgba(148,163,184,.2);border-radius:20px;padding:32px 26px;text-align:center;box-shadow:0 24px 70px rgba(0,0,0,.65);backdrop-filter:blur(16px)}
  .logo{height:38px;width:auto;margin:0 auto 18px;display:block}
  .pill{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.12em;color:#7cc4ff;border:1px solid rgba(30,107,255,.4);background:rgba(30,107,255,.12);padding:5px 12px;border-radius:999px;margin-bottom:14px}
  h1{font-size:22px;font-weight:800;letter-spacing:-.02em;margin-bottom:10px}
  p{color:#9ba9bf;font-size:14.5px;margin-bottom:18px}
  .ip{font-family:ui-monospace,Consolas,monospace;font-size:13px;color:#7cc4ff;background:rgba(6,8,13,.85);border:1px solid rgba(148,163,184,.18);border-radius:10px;padding:10px 14px;margin-bottom:20px}
  .acts{display:flex;flex-direction:column;gap:10px}
  .btn{display:flex;align-items:center;justify-content:center;gap:8px;padding:12px 18px;border-radius:12px;font-weight:700;font-size:14px;text-decoration:none;transition:.16s}
  .btn-pri{background:linear-gradient(180deg,#2573ff,#0047d1);color:#fff;box-shadow:0 8px 24px rgba(30,107,255,.35)}
  .btn-pri:hover{filter:brightness(1.08)}
  .btn-sec{background:rgba(255,255,255,.05);color:#cbd5e1;border:1px solid rgba(148,163,184,.22)}
  .btn-sec:hover{background:rgba(255,255,255,.1)}
</style></head><body>
  <main class="card">
    <img class="logo" src="/logo-vexor.svg" alt="VEXOR 3D">
    <span class="pill">${badgeText}</span>
    <h1>${title}</h1>
    <p>${message}</p>
    ${ip ? `<div class="ip">Endereço deste computador: ${ip}</div>` : ''}
    <div class="acts">
      <a class="btn btn-pri" href="${waHref}" target="_blank" rel="noopener">Liberar Acesso via WhatsApp ↗</a>
      <a class="btn btn-sec" href="/">Ver Planos no Site VEXOR 3D</a>
    </div>
  </main>
</body></html>`;
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const out = await evaluateStudioAccess(req);

  if (out.status === 200 && out.body && out.body.allowed) {
    try {
      const html = getStudioTemplate();
      const safeJson = JSON.stringify(out.body).replace(/</g, '\\u003c');
      const injected = html.replace(
        '<!-- IP_GATE_START -->',
        () => `<script>window.__VEXOR_BOOT_ACCESS__=${safeJson};</script>\n<!-- IP_GATE_START -->`
      );
      return res.status(200).send(injected);
    } catch {
      return res.status(500).send(renderBlockedPage({
        title: 'Erro ao carregar o Estúdio',
        message: 'Não foi possível inicializar o Estúdio neste instante. Tente atualizar a página em alguns segundos.',
        ip: out.body.ip || '',
        whatsapp_number: out.body.whatsapp_number,
      }));
    }
  }

  return res.status(out.status === 503 ? 503 : out.status === 500 ? 500 : 403).send(renderBlockedPage(out.body || {}));
};
