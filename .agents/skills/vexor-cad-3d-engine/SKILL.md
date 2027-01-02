---
name: vexor-cad-3d-engine
description: >-
  Use when inspecting, fixing, or evolving the VEXOR 3D CAD geometry engine,
  3D folding solver, 1,782 ECMA models, WebGL PBR special finishes (Holographic,
  Hot Stamping, Spot UV, Emboss/Deboss), 3D polygon holes, tear-out animations,
  or sheet imposition (SVG/DXF/PDF 1:1) in api/_studio.html and vexor-engine.js.
---

# VEXOR 3D — Especialista em Motor CAD/3D, Shaders PBR e Imposição

## Escopo Técnico
- **Motor do Estúdio**: `api/_studio.html` (`Viewer3D`, `Leitores`, `reconhecer`, `Imposicao`, `projetoHTML`).
- **Motor da Vitrine (Home)**: `vexor-engine.js`.
- **Catálogo ECMA**: `ecma/catalogo.json`, `ecma/modelos/*.json`.

## Regras de Engenharia CAD/3D
1. **Solucionadores Geométricos em `reconhecer()`**:
   - Poligonais regulares 3..12 lados (`360° / N`), inclusive cônicas e cintas sem tampa poligonal.
   - Pontes de chanfro `45° + 45° = 90°` (multipacks/mangas Série E).
   - Trapézios isósceles de 4 paredes via `arccos(|a - b| / 2s)`.
   - Antiprismas N-gonais (base regular cercada por triângulos) via normais 3D exatas (`phi`, `psi`).
   - Furos geométricos reais (`bridgarFuros` + `triangular`) para berços/recortes internos com abas dobráveis (`holes`) e tiras destacáveis (`tear: true`).
2. **Shaders WebGL PBR (Desktop + Mobile)**:
   - Sempre manter `highp` condicional no fragment shader e `h2()` mobile-safe (sem `* 43758.5453`).
   - Manter paridade entre os acabamentos no Studio, em montagens multi-peça (`setExtras`) e no HTML 3D exportado (`projetoHTML()`).
3. **Validação Obrigatória**:
   - Sempre testar alterações em `reconhecer()` contra os modelos de referência (`ecma_a2120`, `ecma_c1040_20`, `ecma_c1040`, `ecma_c2040`, `ecma_e1220`, `ecma_e2210`, `ecma_f6082`, `ecma_f8013`, `ecma_x14`) e rodar varredura nos 1.782 modelos via Node.
