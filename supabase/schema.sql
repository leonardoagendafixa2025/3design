-- Multi-Tenant IP Access Control Schema for PRIMACOR CAD 3D
-- Run this in Supabase SQL Editor: https://supabase.com/dashboard/project/ogukhtrgzbynxqancjmq/sql

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Tenants (Clientes / Empresas assinantes)
CREATE TABLE IF NOT EXISTS public.tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  company TEXT,
  whatsapp TEXT,
  max_machines INTEGER NOT NULL DEFAULT 1 CHECK (max_machines >= 1),
  plan_label TEXT NOT NULL DEFAULT '1 Máquina',
  active BOOLEAN NOT NULL DEFAULT true,
  expires_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- IPs autorizados por Tenant
CREATE TABLE IF NOT EXISTS public.tenant_ips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  ip_address TEXT NOT NULL,
  label TEXT, -- Ex: "PC Criação 01", "Notebook Diretoria"
  active BOOLEAN NOT NULL DEFAULT true,
  last_seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, ip_address)
);

CREATE INDEX IF NOT EXISTS idx_tenant_ips_ip ON public.tenant_ips(ip_address);
CREATE INDEX IF NOT EXISTS idx_tenant_ips_tenant_id ON public.tenant_ips(tenant_id);

-- Habilita RLS (apenas service_role via API Vercel acessa diretamente)
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_ips ENABLE ROW LEVEL SECURITY;
