---
name: vexor-ux-conversion
description: >-
  Use when auditing or improving UX/UI, mobile-first responsiveness, visual
  hierarchy, PWA behavior (sw.js, manifest.webmanifest, pwa.js), SEO/OpenGraph,
  or commercial conversion flows on index.html, api/_studio.html, and admin.html.
---

# VEXOR 3D — Especialista em UX/UI, Mobile/PWA e Conversão

## Escopo Técnico
- **Home**: `index.html`, `og-cover.jpg`, `robots.txt`, `sitemap.xml`.
- **PWA**: `manifest.webmanifest`, `sw.js`, `pwa.js`, `offline.html`.
- **Interfaces**: Estúdio (`api/_studio.html`) e Admin (`admin.html`).

## Princípios de Produto
1. **Mobile-First real**: zero overflow horizontal (`320px+`), controles tocáveis (`>= 40px`), textos concisos sem blocos cansativos.
2. **Identidade VEXOR 3D**: estética Obsidian Dark (`#06080D`) + Electric Blue (`#1E6BFF`) + Photon (`#7CC4FF`), hierarquia limpa sem excesso de cards ou texto redundante.
3. **Comunicação clara em pt-BR**: falar a língua de gráficas, designers e pré-impressão (sem jargões de infra/rede para clientes finais).
4. **Cache & PWA**: sempre incrementar `VERSION` em `sw.js` e query-strings (`?v=...`) quando atualizar `vexor-engine.js` ou assets estáticos; nunca cachear `/api/`, `/admin` ou `/studio`.
