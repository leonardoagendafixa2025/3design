const {
  SYSTEM_CONFIG_ID,
  getClientIp,
  getClientGeo,
  parseUserAgentShort,
  supabaseFetch,
  verifyAdminRequest,
  parseTenantMeta,
  serializeTenantMeta,
  isSentinelTenant,
  updateTenantAtomic,
  getSystemState,
  recordBlockedAttempt,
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

async function evaluateStudioAccess(req) {
  const ip = getClientIp(req);
  const geo = getClientGeo(req);
  const modeHint = String(req.query?.mode || req.headers['x-vexor-mode'] || (req.query?.cep === '1' ? 'cep' : 'web'));
  const device = parseUserAgentShort(req, modeHint);
  const adminCheck = verifyAdminRequest(req);
  const isAdminSession = Boolean(adminCheck && adminCheck.ok);

  const respond = (status, body) => ({ status, body });

  try {
    const [sysState, rows] = await Promise.all([
      getSystemState(),
      supabaseFetch(
        `tenant_ips?ip_address=eq.${encodeURIComponent(ip)}&select=id,ip_address,label,active,created_at,tenant:tenants(id,name,company,max_machines,plan_label,active,expires_at,notes)`
      ),
    ]);

    const settings = sysState.settings;
    const isWhitelistedAdminIp = Array.isArray(settings.admin_whitelist_ips) && settings.admin_whitelist_ips.includes(ip);

    // 0) Modo Manutenção Global (exceto IP na whitelist do Admin ou sessão Admin autenticada)
    if (settings.maintenance_mode && !isAdminSession && !isWhitelistedAdminIp) {
      return respond(503, {
        allowed: false,
        ip,
        reason: 'MAINTENANCE',
        title: 'Estúdio em manutenção rápida',
        message: settings.maintenance_message,
        whatsapp_number: settings.whatsapp_number,
      });
    }

    const cleanRows = (Array.isArray(rows) ? rows : []).filter((r) => r.tenant && !isSentinelTenant(r.tenant));

    // 1) Novo IP nunca visto
    if (cleanRows.length === 0) {
      if (!settings.auto_trial_enabled) {
        await recordBlockedAttempt({
          ip,
          reason: 'TRIAL_DISABLED',
          tenant: null,
          was_subscriber: false,
          device,
          geo,
        });
        return respond(403, {
          allowed: false,
          ip,
          reason: 'TRIAL_DISABLED',
          title: 'Acesso exclusivo para clientes',
          message: 'Os testes automáticos estão pausados no momento. Chame no WhatsApp para liberar seu acesso.',
          whatsapp_number: settings.whatsapp_number,
        });
      }

      const now = new Date();
      const trialHours = Math.max(1, Number(settings.trial_hours) || 72);
      const trialDays = Math.max(1, Math.ceil(trialHours / 24));
      const expiresAt = new Date(now.getTime() + trialHours * 60 * 60 * 1000).toISOString();

      const initialMeta = {
        kind: 'trial',
        note: '',
        telemetry: {
          sessions: 1,
          seconds_online: 0,
          minutes_online: 0,
          last_action: 'Iniciou teste grátis',
          last_action_at: now.toISOString(),
        },
        devices: {
          [ip]: {
            ...device,
            geo,
            last_action: 'Iniciou teste grátis',
            updated_at: now.toISOString(),
          },
        },
      };

      const planLabel = trialHours % 24 === 0
        ? `Teste Grátis (${trialDays} ${trialDays === 1 ? 'Dia' : 'Dias'})`
        : `Teste Grátis (${trialHours}h)`;

      const createdTenants = await supabaseFetch('tenants', {
        method: 'POST',
        body: JSON.stringify({
          name: `Teste Grátis (${ip})`,
          company: geo ? `Avaliação • ${geo}` : `Avaliação ${trialDays} Dias`,
          max_machines: 1,
          plan_label: planLabel,
          active: true,
          expires_at: expiresAt,
          notes: serializeTenantMeta(initialMeta),
        }),
      });

      let trialTenant = Array.isArray(createdTenants) ? createdTenants[0] : createdTenants;

      await supabaseFetch('tenant_ips', {
        method: 'POST',
        body: JSON.stringify({
          tenant_id: trialTenant.id,
          ip_address: ip,
          label: geo ? `Estação (${geo})` : 'Computador em Teste',
          active: true,
          last_seen_at: now.toISOString(),
        }),
      });

      // Anti-duplicidade sem recursão infinita
      const all = await supabaseFetch(
        `tenant_ips?ip_address=eq.${encodeURIComponent(ip)}&select=id,tenant_id,created_at,tenant:tenants(id,name,company,max_machines,plan_label,active,expires_at,notes)&order=created_at.asc,id.asc`
      );
      if (Array.isArray(all) && all.length > 1 && all[0].tenant_id !== trialTenant.id) {
        await supabaseFetch(`tenant_ips?tenant_id=eq.${encodeURIComponent(trialTenant.id)}`, { method: 'DELETE' }).catch(() => {});
        await supabaseFetch(`tenants?id=eq.${encodeURIComponent(trialTenant.id)}`, { method: 'DELETE' }).catch(() => {});
        if (all[0].tenant) trialTenant = all[0].tenant;
      }

      return respond(200, {
        allowed: true,
        is_trial: true,
        ip,
        days_left: trialDays,
        hours_left: trialHours,
        expires_at: trialTenant.expires_at || expiresAt,
        whatsapp_number: settings.whatsapp_number,
        policies: {
          allow_dxf: Boolean(settings.trial_allow_dxf),
          watermark_html: Boolean(settings.trial_watermark_html),
        },
        announcement: buildApplicableAnnouncement(settings, true),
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

    // 2) IP já registrado -> verifica se possui assinatura ou trial válido
    const nowMs = Date.now();
    const match = cleanRows.find((r) => {
      if (!r.active) return false;
      const t = r.tenant;
      if (!t || !t.active || t.id === SYSTEM_CONFIG_ID) return false;
      if (t.expires_at && Date.parse(t.expires_at) <= nowMs) return false;
      return true;
    });

    if (!match) {
      const refRow = cleanRows[0];
      const refTenant = refRow?.tenant || null;
      const wasTrial = cleanRows.every((r) => parseTenantMeta(r.tenant).kind === 'trial');
      const reason = wasTrial ? 'TRIAL_EXPIRED' : 'SUBSCRIPTION_INACTIVE_OR_EXPIRED';

      await recordBlockedAttempt({
        ip,
        reason,
        tenant: refTenant,
        was_subscriber: !wasTrial,
        device,
        geo,
      });

      if (wasTrial) {
        return respond(403, {
          allowed: false,
          ip,
          reason: 'TRIAL_EXPIRED',
          title: 'Seu período grátis terminou',
          message: 'Seu teste gratuito chegou ao fim neste computador. Chame no WhatsApp para escolher seu plano e continuar usando sem perder nada.',
          whatsapp_number: settings.whatsapp_number,
        });
      }

      return respond(403, {
        allowed: false,
        ip,
        reason: 'SUBSCRIPTION_INACTIVE_OR_EXPIRED',
        title: 'Plano vencido ou computador pausado',
        message: 'Sua assinatura precisa de renovação ou este computador foi pausado. Chame no WhatsApp para liberar na hora.',
        whatsapp_number: settings.whatsapp_number,
      });
    }

    const meta = parseTenantMeta(match.tenant);
    const isTrial = meta.kind === 'trial';
    const nowIso = new Date(nowMs).toISOString();

    // Atualiza presença e incrementa sessão antes de responder (evita corte de TCP na Vercel)
    await Promise.allSettled([
      supabaseFetch(`tenant_ips?id=eq.${encodeURIComponent(match.id)}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: JSON.stringify({ last_seen_at: nowIso }),
      }),
      updateTenantAtomic(match.tenant.id, (_cur, curMeta) => {
        const nextTel = { ...curMeta.telemetry };
        nextTel.sessions = (Number(nextTel.sessions) || 0) + 1;
        if (!nextTel.last_action) nextTel.last_action = 'Abriu o estúdio';
        nextTel.last_action_at = nowIso;
        const prevDev = curMeta.devices?.[ip] || {};
        const nextDevices = {
          ...(curMeta.devices || {}),
          [ip]: {
            ...prevDev,
            ...device,
            geo: geo || prevDev.geo || '',
            updated_at: nowIso,
          },
        };
        return { nextMeta: { ...curMeta, telemetry: nextTel, devices: nextDevices } };
      }),
    ]);

    const msLeft = match.tenant.expires_at
      ? Math.max(0, Date.parse(match.tenant.expires_at) - nowMs)
      : null;
    const hoursLeft = msLeft !== null ? Math.max(1, Math.ceil(msLeft / (1000 * 60 * 60))) : null;
    const daysLeft = msLeft !== null ? Math.max(1, Math.ceil(msLeft / (1000 * 60 * 60 * 24))) : null;

    const allowDxf = !isTrial
      ? true
      : typeof meta.trial_allow_dxf_override === 'boolean'
        ? meta.trial_allow_dxf_override
        : Boolean(settings.trial_allow_dxf);

    return respond(200, {
      allowed: true,
      is_trial: isTrial,
      ip,
      days_left: daysLeft,
      hours_left: hoursLeft,
      expires_at: match.tenant.expires_at,
      whatsapp_number: settings.whatsapp_number,
      policies: {
        allow_dxf: allowDxf,
        watermark_html: isTrial ? Boolean(settings.trial_watermark_html) : false,
      },
      announcement: buildApplicableAnnouncement(settings, isTrial),
      tenant: {
        id: match.tenant.id,
        name: match.tenant.name,
        company: match.tenant.company,
        plan_label: match.tenant.plan_label,
        max_machines: match.tenant.max_machines,
        expires_at: match.tenant.expires_at,
      },
    });
  } catch {
    return respond(500, {
      allowed: false,
      ip,
      reason: 'SERVER_ERROR',
      title: 'Erro ao verificar acesso',
      message: 'Não foi possível validar sua conexão neste instante. Atualize a página em alguns segundos.',
    });
  }
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const out = await evaluateStudioAccess(req);
  return res.status(out.status).json(out.body);
}
handler.evaluateStudioAccess = evaluateStudioAccess;
module.exports = handler;
