const { getClientIp, supabaseFetch } = require('./_supabase');

const TRIAL_DAYS = 3;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const ip = getClientIp(req);

  try {
    // Busca todos os registros deste IP (inclusive inativos/expirados, para impedir recriação de trial)
    const rows = await supabaseFetch(
      `tenant_ips?ip_address=eq.${encodeURIComponent(ip)}&select=id,ip_address,label,active,created_at,tenant:tenants(id,name,company,max_machines,plan_label,active,expires_at,notes)`
    );

    // 1) Novo IP nunca visto -> libera Teste Gratuito automático por 3 dias
    if (!Array.isArray(rows) || rows.length === 0) {
      const now = new Date();
      const expiresAt = new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000).toISOString();

      const createdTenants = await supabaseFetch('tenants', {
        method: 'POST',
        body: JSON.stringify({
          name: `Teste Grátis (${ip})`,
          company: 'Avaliação 3 Dias',
          max_machines: 1,
          plan_label: 'Teste Grátis (3 Dias)',
          active: true,
          expires_at: expiresAt,
          notes: 'AUTO_TRIAL',
        }),
      });

      const trialTenant = Array.isArray(createdTenants) ? createdTenants[0] : createdTenants;

      await supabaseFetch('tenant_ips', {
        method: 'POST',
        body: JSON.stringify({
          tenant_id: trialTenant.id,
          ip_address: ip,
          label: 'Acesso Teste 3 Dias',
          active: true,
          last_seen_at: now.toISOString(),
        }),
      });

      // Anti-duplicidade: se duas requisições simultâneas criaram teste para o mesmo IP,
      // mantém só o registro mais antigo e apaga o meu.
      const all = await supabaseFetch(
        `tenant_ips?ip_address=eq.${encodeURIComponent(ip)}&select=id,tenant_id,created_at&order=created_at.asc,id.asc`
      );
      if (Array.isArray(all) && all.length > 1 && all[0].tenant_id !== trialTenant.id) {
        await supabaseFetch(`tenant_ips?tenant_id=eq.${trialTenant.id}`, { method: 'DELETE' }).catch(() => {});
        await supabaseFetch(`tenants?id=eq.${trialTenant.id}`, { method: 'DELETE' }).catch(() => {});
        return module.exports(req, res);
      }

      return res.status(200).json({
        allowed: true,
        is_trial: true,
        ip,
        days_left: TRIAL_DAYS,
        hours_left: TRIAL_DAYS * 24,
        expires_at: expiresAt,
        tenant: {
          id: trialTenant.id,
          name: trialTenant.name,
          company: trialTenant.company,
          plan_label: trialTenant.plan_label,
          max_machines: trialTenant.max_machines,
          expires_at: trialTenant.expires_at,
        },
      });
    }

    // 2) IP já registrado -> verifica se possui assinatura ou trial ainda válido
    const nowMs = Date.now();
    const match = rows.find((r) => {
      if (!r.active) return false;
      const t = r.tenant;
      if (!t || !t.active) return false;
      if (t.expires_at && new Date(t.expires_at).getTime() <= nowMs) return false;
      return true;
    });

    if (!match) {
      const wasTrial = rows.some(
        (r) =>
          r.tenant &&
          (r.tenant.notes === 'AUTO_TRIAL' ||
            String(r.tenant.plan_label || '').toLowerCase().includes('teste'))
      );

      if (wasTrial) {
        return res.status(403).json({
          allowed: false,
          ip,
          reason: 'TRIAL_EXPIRED',
          title: 'Período gratuito de 3 dias encerrado',
          message:
            'Seu teste grátis de 3 dias chegou ao fim neste IP. Fale conosco no WhatsApp para escolher seu plano e liberar o acesso definitivo.',
        });
      }

      return res.status(403).json({
        allowed: false,
        ip,
        reason: 'SUBSCRIPTION_INACTIVE_OR_EXPIRED',
        title: 'Assinatura inativa ou expirada',
        message: 'Sua assinatura está inativa ou expirada. Entre em contato no WhatsApp para renovar.',
      });
    }

    // Atualiza last_seen_at em background
    supabaseFetch(`tenant_ips?id=eq.${match.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ last_seen_at: new Date().toISOString() }),
    }).catch(() => {});

    const isTrial =
      match.tenant.notes === 'AUTO_TRIAL' ||
      String(match.tenant.plan_label || '').toLowerCase().includes('teste');

    const msLeft = match.tenant.expires_at
      ? Math.max(0, new Date(match.tenant.expires_at).getTime() - nowMs)
      : null;
    const hoursLeft = msLeft !== null ? Math.max(1, Math.ceil(msLeft / (1000 * 60 * 60))) : null;
    const daysLeft = msLeft !== null ? Math.max(1, Math.ceil(msLeft / (1000 * 60 * 60 * 24))) : null;

    return res.status(200).json({
      allowed: true,
      is_trial: isTrial,
      ip,
      days_left: daysLeft,
      hours_left: hoursLeft,
      expires_at: match.tenant.expires_at,
      tenant: {
        id: match.tenant.id,
        name: match.tenant.name,
        company: match.tenant.company,
        plan_label: match.tenant.plan_label,
        max_machines: match.tenant.max_machines,
        expires_at: match.tenant.expires_at,
      },
    });
  } catch (err) {
    return res.status(500).json({
      allowed: false,
      ip,
      reason: 'SERVER_ERROR',
      title: 'Erro ao verificar acesso',
      message: err.message || 'Erro ao verificar IP.',
    });
  }
};
