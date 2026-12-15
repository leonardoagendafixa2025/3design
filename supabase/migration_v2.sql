-- VEXOR 3D — Migração Opcional de Índices de Performance (v2)
-- Nota: O motor Admin v2 já opera 100% com Zero-DDL sobre as tabelas atuais `tenants` e `tenant_ips`.
-- Execute este script no SQL Editor do Supabase quando desejar otimizar índices de leitura:
-- https://supabase.com/dashboard/project/ogukhtrgzbynxqancjmq/sql

CREATE INDEX IF NOT EXISTS idx_tenants_active_expires
  ON public.tenants (active, expires_at);

CREATE INDEX IF NOT EXISTS idx_tenant_ips_last_seen
  ON public.tenant_ips (last_seen_at DESC);
