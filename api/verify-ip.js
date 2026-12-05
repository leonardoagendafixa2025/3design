const { getClientIp, supabaseFetch } = require('./_supabase');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const ip = getClientIp(req);

  try {
    const rows = await supabaseFetch(
      `tenant_ips?ip_address=eq.${encodeURIComponent(ip)}&active=eq.true&select=id,ip_address,label,tenant:tenants(id,name,company,max_machines,plan_label,active,expires_at)`
    );

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(403).json({
        allowed: false,
        ip,
        reason: 'IP_NOT_REGISTERED',
        message: 'Seu IP ainda não está liberado para acessar o sistema.',
      });
    }

    const match = rows.find((r) => {
      const t = r.tenant;
      if (!t || !t.active) return false;
      if (t.expires_at && new Date(t.expires_at) < new Date()) return false;
      return true;
    });

    if (!match) {
      return res.status(403).json({
        allowed: false,
        ip,
        reason: 'SUBSCRIPTION_INACTIVE_OR_EXPIRED',
        message: 'Assinatura inativa ou expirada. Entre em contato para renovar.',
      });
    }

    // Update last_seen_at asynchronously (best effort)
    supabaseFetch(`tenant_ips?id=eq.${match.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ last_seen_at: new Date().toISOString() }),
    }).catch(() => {});

    return res.status(200).json({
      allowed: true,
      ip,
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
      message: err.message || 'Erro ao verificar IP.',
    });
  }
};
