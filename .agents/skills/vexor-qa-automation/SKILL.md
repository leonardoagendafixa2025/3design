---
name: vexor-qa-automation
description: >-
  Use when running validation, automated regression sweeps across the 1,782 ECMA
  models, JavaScript/JSON syntax verification, server-side security checks, or
  end-to-end QA before deploying VEXOR 3D changes.
---

# VEXOR 3D — Especialista em QA e Testes Automatizados

## Checklist de Validação Obrigatória
1. **Sintaxe JS/JSON**: validar `vercel.json`, `sw.js`, `vexor-engine.js`, `api/*.js`, `index.html`, `admin.html`, `api/_studio.html`, `illustrator-plugin/index.html` e compatibilidade ES3 de `illustrator-plugin/jsx/hostscript.jsx`.
2. **Smoke Test Server-Side**: verificar `require('./api/verify-ip.js')` e `require('./api/studio.js')`, presença do marcador `<!-- IP_GATE_START -->` em `api/_studio.html` e integridade de `vercel.json` (`includeFiles: "api/_studio.html"`).
3. **Varredura de Regressão CAD (1.782 modelos)**: testar `reconhecer()` e `triangular()` nos modelos de `ecma/modelos/*.json`, conferindo erros, painéis inválidos, furos geométricos (`diff === 0`) e fechamento 3D.
4. **Higiene de Deploy**: confirmar que `.vercelignore` bloqueia `dist`, `.agents`, `AGENTS.md`, `src`, `vendor` e arquivos legados.
