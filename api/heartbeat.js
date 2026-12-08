const { getClientIp, supabaseFetch } = require('./_supabase');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const ip = getClientIp(req);

  try {
    let body = {};
    if (req.body) {
      body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
    }

    const leaving = body.state === 'offline' || req.query?.state === 'offline';

    const rows = await supabaseFetch(
      `tenant_ips?ip_address=eq.${encodeURIComponent(ip)}&active=eq.true&select=id,tenant:tenants(id,active,expires_at)`
    );

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(200).json({ ok: false });
    }

    const nowMs = Date.now();
    const valid = rows.filter((r) => {
      const t = r.tenant;
      if (!t || !t.active) return false;
      if (t.expires_at && new Date(t.expires_at).getTime() <= nowMs) return false;
      return true;
    });

    if (!valid.length) {
      return res.status(200).json({ ok: false, expired: true });
    }

    // Se o usuário fechou a aba, recua last_seen_at em 3 minutos para sair da lista "Online agora" na hora,
    // preservando o registro histórico do último dia/horário de uso.
    const stamp = leaving
      ? new Date(nowMs - 3 * 60 * 1000).toISOString()
      : new Date(nowMs).toISOString();

    await Promise.all(
      valid.map((r) =>
        supabaseFetch(`tenant_ips?id=eq.${encodeURIComponent(r.id)}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: JSON.stringify({ last_seen_at: stamp }),
        }).catch(() => {})
      )
    );

    return res.status(200).json({ ok: true, online: !leaving, ts: stamp });
  } catch (err) {
    return res.status(200).json({ ok: false });
  }
};
