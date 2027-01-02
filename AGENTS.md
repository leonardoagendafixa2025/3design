---
summary: Regras permanentes de arquitetura, segurança, linguagem e orquestração do Squad VEXOR 3D.
---

# VEXOR 3D — Constituição do Projeto & Squad de Agentes

Este arquivo orienta todos os agentes, subagentes e skills que atuarem neste repositório (`VEXOR 3D` — `https://vexor3d.vercel.app/`).

## 1. Arquitetura Real do Sistema
- **Home / Vitrine 3D**: `index.html` + `vexor-engine.js` (WebGL PBR Showcase + Simulador de Imposição + Planos + PWA).
- **Estúdio CAD/3D (Protegido Server-Side)**: `api/studio.js` valida acesso/IP no servidor e injeta `window.__VEXOR_BOOT_ACCESS__` em `api/_studio.html` (~370 KB). Bibliotecas pesadas (`pdf.min.js`, `pdf.worker.min.js`, `dwg.min.js`, `libredwg.wasm.gz`) ficam em `libs/` com lazy-load sob demanda e cache de 1 ano.
- **Painel Admin (Command Center)**: `admin.html` + `api/admin.js` (auth HMAC-SHA256 12h + cookie `HttpOnly` + rate-limit) + `api/_supabase.js` (Zero-DDL, registro sentinela `00000000-0000-4000-8000-000000000001`).
- **APIs de Controle e Telemetria**: `api/verify-ip.js`, `api/heartbeat.js`, `api/public-config.js`, `api/keepalive.js`.
- **Biblioteca ECMA**: `ecma/catalogo.json` + 1.782 geometrias em `ecma/modelos/*.json` + miniaturas em `ecma/thumbs/` e gerador SVG 3D+2D sob demanda.
- **Plugin Adobe Illustrator (CEP)**: `illustrator-plugin/` (`index.html`, `jsx/hostscript.jsx`, `CSXS/manifest.xml`) empacotado em `Plugin_VEXOR3D_Illustrator.zip`.
- **PWA**: `manifest.webmanifest`, `sw.js`, `pwa.js`, `offline.html`, `icons/`.

## 2. Regras Inegociáveis (NUNCA quebrar)
1. **NUNCA rode `python build.py`** — ele sobrescreve o `index.html` da Home com um HTML legado.
2. **NUNCA exponha `api/_studio.html` ou `dist/` publicamente** — o `/studio` deve sempre passar por `api/studio.js`.
3. **NUNCA apague ou corrompa os clientes reais** em `public.tenants` / `public.tenant_ips` no Supabase.
4. **Linguagem de produto (pt-BR)**: interface limpa, direta e sem jargões técnicos para o cliente final (evitar termos como "provisionar estação IP", "multi-tenant", "node-lock" em textos voltados ao cliente).
5. **WhatsApp oficial**: `5531975385879` (`(31) 97538-5879`). Planos com 70% OFF (`R$ 59 / R$ 104 / R$ 149`).
6. **Shaders WebGL mobile-safe**: sempre usar `#ifdef GL_FRAGMENT_PRECISION_HIGH / precision highp float` e hashes sem overflow de 16 bits (`mediump`).
7. **Sempre validar sintaxe JS/JSON antes de commitar** e publicar alterações prontas no Git (`origin main`).

## 3. Squad Permanente de Skills (`.agents/skills/`)
Sempre ative a skill correspondente antes de atuar em cada frente:
- **Motor CAD/3D, Shaders PBR e Imposição**: `.agents/skills/vexor-cad-3d-engine/SKILL.md`
- **UX/UI, Mobile/PWA e Conversão**: `.agents/skills/vexor-ux-conversion/SKILL.md`
- **Plugin Adobe Illustrator (CEP/JSX)**: `.agents/skills/vexor-illustrator-cep/SKILL.md`
- **QA, Testes Automatizados e Regressão**: `.agents/skills/vexor-qa-automation/SKILL.md`
- **Orquestração Multi-Agente do Squad**: `.agents/skills/vexor-squad-orchestrator/SKILL.md`
