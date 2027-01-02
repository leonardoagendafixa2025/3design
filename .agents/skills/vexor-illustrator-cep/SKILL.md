---
name: vexor-illustrator-cep
description: >-
  Use when inspecting, fixing, or upgrading the Adobe Illustrator CEP plugin
  (illustrator-plugin/index.html, jsx/hostscript.jsx, CSXS/manifest.xml,
  Instalar_Plugin_Illustrator.bat) or its postMessage bridge with api/_studio.html
  and Plugin_VEXOR3D_Illustrator.zip.
---

# VEXOR 3D — Especialista em Plugin Adobe Illustrator (CEP/JSX)

## Escopo Técnico
- `illustrator-plugin/index.html` (painel HTML/JS do CEP apontando para `https://vexor3d.vercel.app/studio?cep=1`).
- `illustrator-plugin/jsx/hostscript.jsx` (ExtendScript — **ATENÇÃO: ES3 estrito!** Nunca usar `let`, `const`, arrow functions, template literals, `Array.prototype.map/filter/includes` ou destructuring em `.jsx`).
- `illustrator-plugin/CSXS/manifest.xml` e `Instalar_Plugin_Illustrator.bat`.
- Pacote distribuído: `Plugin_VEXOR3D_Illustrator.zip` (sempre regerar com `Compress-Archive` após qualquer mudança).

## Fluxos Críticos do Plugin
1. **Faca → 3D**: `exportarFacaDocumento()` → `postMessage({ tipo: 'primacor-importar-faca' })`.
2. **3D → AI**: `primacor-pedir-faca` → `desenharFacaDocumento()` cria camadas `CORTE`, `VINCO`, `PICOTE` e `ARTWORK_EXTERNA`.
3. **Sincronizar Arte e Acabamento**: `#selLado` suporta `ext` (`ARTWORK_EXTERNA`), `int` (`ARTWORK_INTERNA`) e `fin` (`ACABAMENTO_HOT_UV`), exportando PNG24 alinhado ao bbox exato da faca.
4. **Compatibilidade**: manter nomes de eventos `primacor-*` na ponte `postMessage` para não quebrar plugins já instalados nos clientes.
