const {
  TELEMETRY_KEYS,
  getClientIp,
  getClientGeo,
  parseUserAgentShort,
  supabaseFetch,
  verifyAdminRequest,
  parseTenantMeta,
  isSentinelTenant,
  updateTenantAtomic,
  getSystemState,
} = require('./_supabase');

function buildApplicableAnnouncement(settings, isTrial) {
  const ann = settings?.studio_announcement;
  if (!ann || !ann.enabled || !ann.text) return null;
  if (ann.target === 'trial' && !isTrial) return null;
  if (ann.target === 'active' && isTrial) return null;
  return {
    level: ann.level || 'info',
    text: ann.text,
    link_label: ann.link_label || '',
    link_url: ann.link_url || '',
  };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const ip = getClientIp(req);
  const geo = getClientGeo(req);

  try {
    let body = {};
    if (req.body) {
      body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
    }

    const leaving = body.state === 'offline' || req.query?.state === 'offline';
    const modeHint = String(body.mode || body.device?.mode || 'web');
    const device = parseUserAgentShort(req, modeHint);
    if (body.device?.screen) {
      device.screen = String(body.device.screen).slice(0, 24);
    }

    const adminCheck = verifyAdminRequest(req);
    const isAdminSession = Boolean(adminCheck && adminCheck.ok);

    const [sysState, rows] = await Promise.all([
      getSystemState(),
      supabaseFetch(
        `tenant_ips?ip_address=eq.${encodeURIComponent(ip)}&select=id,active,last_seen_at,tenant:tenants(id,name,active,expires_at,notes,plan_label)`
      ),
    ]);

    const settings = sysState.settings;
    const isWhitelistedAdminIp = Array.isArray(settings.admin_whitelist_ips) && settings.admin_whitelist_ips.includes(ip);

    if (settings.maintenance_mode && !isAdminSession && !isWhitelistedAdminIp) {
      return res.status(200).json({
        ok: false,
        revoked: true,
        reason: 'MAINTENANCE',
        title: 'Estúdio em manutenção rápida',
        message: settings.maintenance_message,
        whatsapp_number: settings.whatsapp_number,
      });
    }

    const cleanRows = (Array.isArray(rows) ? rows : []).filter((r) => r.tenant && !isSentinelTenant(r.tenant));

    if (cleanRows.length === 0) {
      return res.status(200).json({
        ok: false,
        revoked: true,
        ip,
        reason: 'IP_REVOKED',
        title: 'Acesso desconectado',
        message: 'Este computador foi desconectado ou teve o IP atualizado no painel.',
        whatsapp_number: settings.whatsapp_number,
      });
    }

    const nowMs = Date.now();
    const valid = cleanRows.filter((r) => {
      if (!r.active) return false;
      const t = r.tenant;
      if (!t || !t.active) return false;
      if (t.expires_at && Date.parse(t.expires_at) <= nowMs) return false;
      return true;
    });

    if (!valid.length) {
      const wasTrial = cleanRows.every((r) => parseTenantMeta(r.tenant).kind === 'trial');
      return res.status(200).json({
        ok: false,
        revoked: true,
        expired: true,
        ip,
        reason: wasTrial ? 'TRIAL_EXPIRED' : 'TENANT_BLOCKED',
        title: wasTrial ? 'Seu período grátis terminou' : 'Acesso pausado ou vencido',
        message: wasTrial
          ? 'Seu teste gratuito chegou ao fim. Chame no WhatsApp para ativar seu plano.'
          : 'Sua assinatura precisa de renovação ou este acesso foi pausado pelo administrador.',
        whatsapp_number: settings.whatsapp_number,
      });
    }

    const primary = valid[0];
    const prevSeenMs = primary.last_seen_at ? Date.parse(primary.last_seen_at) : 0;
    const rawDeltaSec = prevSeenMs > 0 ? Math.round((nowMs - prevSeenMs) / 1000) : 0;
    const deltaSec = !leaving && rawDeltaSec > 0 && rawDeltaSec <= 120 ? rawDeltaSec : 0;

    // Sanitiza eventos de telemetria enviados pelo Estúdio
    const rawEvents = body.events && typeof body.events === 'object' ? body.events : {};
    let hasEvents = false;
    const safeIncrements = {};
    for (const key of TELEMETRY_KEYS) {
      const v = Math.min(50, Math.max(0, Math.floor(Number(rawEvents[key]) || 0)));
      if (v > 0) {
        safeIncrements[key] = v;
        hasEvents = true;
      }
    }

    const lastAction = body.last_action ? String(body.last_action).trim().slice(0, 80) : '';
    const lastModel = body.last_model ? String(body.last_model).trim().slice(0, 80) : '';

    // Se saiu da aba, recua 3 min para sair instantaneamente da lista "Usando agora" preservando histórico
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

    // Atualiza telemetria e dispositivo em `tenants.notes` quando há evento, ação nova, saída ou a cada ~65s
    const curMeta = parseTenantMeta(primary.tenant);
    const lastDevUpdateMs = Date.parse(curMeta.devices?.[ip]?.updated_at || 0) || 0;
    const shouldFlushMeta = hasEvents || Boolean(lastAction) || Boolean(lastModel) || leaving || (nowMs - lastDevUpdateMs >= 65000);

    let effectiveMeta = curMeta;
    if (shouldFlushMeta) {
      try {
        const updated = await updateTenantAtomic(primary.tenant.id, (_t, m) => {
          const tel = { ...m.telemetry };
          tel.seconds_online = (Number(tel.seconds_online) || 0) + deltaSec;
          tel.minutes_online = Math.floor(tel.seconds_online / 60);
          for (const [k, inc] of Object.entries(safeIncrements)) {
            tel[k] = (Number(tel[k]) || 0) + inc;
          }
          if (lastAction) {
            tel.last_action = lastAction;
            tel.last_action_at = new Date(nowMs).toISOString();
          }
          if (lastModel) {
            tel.last_model = lastModel;
          }
          const prevDev = m.devices?.[ip] || {};
          const nextDevices = {
            ...(m.devices || {}),
            [ip]: {
              ...prevDev,
              ...device,
              geo: geo || prevDev.geo || '',
              last_action: lastAction || prevDev.last_action || tel.last_action || '',
              updated_at: new Date(nowMs).toISOString(),
            },
          };
          return { nextMeta: { ...m, telemetry: tel, devices: nextDevices } };
        });
        effectiveMeta = updated.meta;
      } catch {}
    }

    const isTrial = effectiveMeta.kind === 'trial';
    const allowDxf = !isTrial
      ? true
      : typeof effectiveMeta.trial_allow_dxf_override === 'boolean'
        ? effectiveMeta.trial_allow_dxf_override
        : Boolean(settings.trial_allow_dxf);

    const msLeft = primary.tenant.expires_at
      ? Math.max(0, Date.parse(primary.tenant.expires_at) - nowMs)
      : null;

    return res.status(200).json({
      ok: true,
      revoked: false,
      online: !leaving,
      ts: stamp,
      days_left: msLeft !== null ? Math.max(1, Math.ceil(msLeft / 86400000)) : null,
      hours_left: msLeft !== null ? Math.max(1, Math.ceil(msLeft / 3600000)) : null,
      whatsapp_number: settings.whatsapp_number,
      policies: {
        allow_dxf: allowDxf,
        watermark_html: isTrial ? Boolean(settings.trial_watermark_html) : false,
      },
      announcement: buildApplicableAnnouncement(settings, isTrial),
    });
  } catch {
    return res.status(200).json({ ok: false });
  }
};
