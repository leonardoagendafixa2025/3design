const {
  SYSTEM_CONFIG_ID,
  inspectIp,
  getClientIp,
  supabaseFetch,
  safeEqualStr,
  getAllowedAdminUsers,
  issueAdminToken,
  verifyAdminRequest,
  parseTenantMeta,
  serializeTenantMeta,
  isSentinelTenant,
  isTrialTenant,
  updateTenantAtomic,
  mergeSettings,
  parseSentinelRow,
  saveSystemNotesAtomic,
  appendAuditLog,
  removeBlockedIps,
  normalizeBrazilExpiryDate,
} = require('./_supabase');

function formatPlanLabel(maxMachines, isTrial) {
  if (isTrial) return 'Teste Grátis';
  const n = Math.max(1, Number(maxMachines) || 1);
  return n === 1 ? '1 Computador' : `${n} Computadores`;
}

async function resolveGlobalIpConflicts(targetIp, targetTenantId) {
  const existing = await supabaseFetch(
    `tenant_ips?ip_address=eq.${encodeURIComponent(targetIp)}&select=id,tenant_id,label,active,tenant:tenants(id,name,active,notes,plan_label,tenant_ips(id))`
  );
  if (!Array.isArray(existing) || existing.length === 0) return { mergedTelemetry: null };

  for (const row of existing) {
    if (row.tenant_id === targetTenantId) {
      const err = new Error(`O endereço ${targetIp} já está liberado neste cliente.`);
      err.status = 409;
      throw err;
    }
    const other = row.tenant;
    if (other && !isSentinelTenant(other) && !isTrialTenant(other)) {
      const err = new Error(`Conflito: o IP ${targetIp} já pertence ao assinante "${other.name}".`);
      err.status = 409;
      throw err;
    }
  }

  // Se existirem apenas auto-trials órfãos com este IP, resgata telemetria e limpa o trial órfão para não duplicar registros
  let mergedTelemetry = null;
  for (const row of existing) {
    const other = row.tenant;
    if (!other || isSentinelTenant(other)) continue;
    if (isTrialTenant(other)) {
      const otherMeta = parseTenantMeta(other);
      if (!mergedTelemetry) mergedTelemetry = otherMeta.telemetry;
      const ipCount = Array.isArray(other.tenant_ips) ? other.tenant_ips.length : 1;
      if (ipCount <= 1) {
        await supabaseFetch(`tenants?id=eq.${encodeURIComponent(other.id)}`, { method: 'DELETE' }).catch(() => {});
      } else {
        await supabaseFetch(`tenant_ips?id=eq.${encodeURIComponent(row.id)}`, { method: 'DELETE' }).catch(() => {});
      }
    }
  }

  return { mergedTelemetry };
}

function validateIpOrThrow(rawIp, allowPrivate = false) {
  const info = inspectIp(rawIp);
  if (!info.valid) {
    const err = new Error('Endereço IP inválido. Informe um IPv4 (ex: 177.55.224.155) ou IPv6 público.');
    err.status = 400;
    throw err;
  }
  if (info.isPrivate && !allowPrivate) {
    const err = new Error(
      `O endereço ${info.ip} é de rede interna/roteador (${info.scope.toUpperCase()}). Peça ao cliente o IP público que aparece na tela de bloqueio do /studio.`
    );
    err.status = 400;
    err.is_private_ip = true;
    throw err;
  }
  return info;
}

// Proteção contra força bruta no login administrativo (máx. 8 tentativas falhas em 15 min por IP)
const LOGIN_FAILS = new Map();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILS = 8;

function checkLoginRateLimit(ip) {
  const now = Date.now();
  const entry = LOGIN_FAILS.get(ip);
  if (!entry || now - entry.first > LOGIN_WINDOW_MS) {
    LOGIN_FAILS.delete(ip);
    return { blocked: false };
  }
  if (entry.count >= LOGIN_MAX_FAILS) {
    const waitMin = Math.max(1, Math.ceil((LOGIN_WINDOW_MS - (now - entry.first)) / 60000));
    return { blocked: true, waitMin };
  }
  return { blocked: false };
}

function recordLoginFailure(ip) {
  const now = Date.now();
  const entry = LOGIN_FAILS.get(ip);
  if (!entry || now - entry.first > LOGIN_WINDOW_MS) {
    LOGIN_FAILS.set(ip, { count: 1, first: now });
  } else {
    entry.count += 1;
  }
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  let body = {};
  if (req.body) {
    try {
      body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
    } catch {
      return res.status(400).json({ error: 'JSON inválido no corpo da requisição.' });
    }
  }

  const action = req.query?.action || body?.action || '';
  const callerIp = getClientIp(req);
  const isHttps = req.headers['x-forwarded-proto'] === 'https' || process.env.VERCEL === '1';
  const secFlag = isHttps ? '; Secure' : '';

  // Proteção básica contra CSRF em requisições mutáveis
  if (req.method !== 'GET' && req.headers.origin) {
    const host = String(req.headers.host || '').toLowerCase();
    try {
      const oHost = new URL(req.headers.origin).host.toLowerCase();
      if (host && oHost !== host) {
        return res.status(403).json({ error: 'Origem da requisição não autorizada.' });
      }
    } catch {
      return res.status(403).json({ error: 'Origem da requisição inválida.' });
    }
  }

  // 0) Logout (expira cookie HttpOnly imediatamente)
  if (req.method === 'POST' && action === 'logout') {
    res.setHeader('Set-Cookie', `vexor_admin_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secFlag}`);
    return res.status(200).json({ ok: true });
  }

  // 1) Endpoint de Login (emite token HMAC stateless de 12h sem trafegar senha nas próximas chamadas)
  if (req.method === 'POST' && action === 'login') {
    const rl = checkLoginRateLimit(callerIp);
    if (rl.blocked) {
      return res.status(429).json({
        error: `Muitas tentativas inválidas. Aguarde ${rl.waitMin} min antes de tentar novamente.`,
      });
    }
    const pwdSecret = String(process.env.ADMIN_PASSWORD || '');
    if (!pwdSecret) {
      return res.status(503).json({ error: 'ADMIN_PASSWORD não configurada nas variáveis de ambiente da Vercel.' });
    }
    const inputUser = String(body.user || '').trim().toLowerCase();
    const inputPwd = String(body.password || '');
    const allowedUsers = getAllowedAdminUsers();

    let userMatch = false;
    for (const u of allowedUsers) {
      if (safeEqualStr(inputUser, u)) userMatch = true;
    }
    const pwdMatch = safeEqualStr(inputPwd, pwdSecret);

    if (!userMatch || !pwdMatch) {
      recordLoginFailure(callerIp);
      return res.status(401).json({ error: 'Usuário ou senha administrativa inválidos.' });
    }

    LOGIN_FAILS.delete(callerIp);
    const { token, expiresAtMs } = issueAdminToken(inputUser, 12 * 3600);
    res.setHeader('Set-Cookie', `vexor_admin_token=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200${secFlag}`);
    return res.status(200).json({
      ok: true,
      token,
      user: inputUser,
      expires_at: expiresAtMs,
      admin_ip: callerIp,
    });
  }

  // 2) Verificação de Autenticação em todas as demais rotas
  const auth = verifyAdminRequest(req);
  if (!auth.ok) {
    return res.status(auth.status || 401).json({ error: auth.error || 'Não autorizado.' });
  }
  const actor = auth.user;

  try {
    // ==================== GET: SNAPSHOT COMPLETO DA CENTRAL DE COMANDO ====================
    if (req.method === 'GET') {
      const allRows = await supabaseFetch('tenants?select=*,tenant_ips(*)&order=created_at.desc');
      const rows = Array.isArray(allRows) ? allRows : [];
      const sentinelRow = rows.find((r) => isSentinelTenant(r)) || null;
      const sysState = parseSentinelRow(sentinelRow);

      const tenants = rows
        .filter((r) => !isSentinelTenant(r))
        .map((t) => ({
          ...t,
          meta: parseTenantMeta(t),
        }));

      return res.status(200).json({
        tenants,
        settings: sysState.settings,
        audit_log: sysState.audit_log,
        blocked_attempts: sysState.blocked_attempts,
        admin_ip: callerIp,
        server_time: new Date().toISOString(),
      });
    }

    // ==================== POST: OPERAÇÕES ADMINISTRATIVAS ATÔMICAS ====================
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Método não permitido.' });
    }

    // --- CRIAR CLIENTE (Opcionalmente já liberando o 1º IP em 1 passo único!) ---
    if (action === 'create_tenant') {
      const name = String(body.name || '').trim().slice(0, 120);
      if (!name || name === '__VEXOR_SYSTEM_CONFIG__') {
        return res.status(400).json({ error: 'Informe o nome do cliente.' });
      }
      const company = body.company ? String(body.company).trim().slice(0, 120) : null;
      const whatsapp = body.whatsapp ? String(body.whatsapp).trim().slice(0, 40) : null;
      const maxMachines = Math.min(500, Math.max(1, Math.round(Number(body.max_machines) || 1)));
      const kind = body.kind === 'trial' ? 'trial' : 'active';
      const planLabel = body.plan_label
        ? String(body.plan_label).trim().slice(0, 60)
        : formatPlanLabel(maxMachines, kind === 'trial');

      let expiresAt = null;
      if (body.days && Number(body.days) > 0) {
        const addDays = Math.min(3650, Math.round(Number(body.days)));
        const brt = new Date(Date.now() + addDays * 86400000 - 3 * 3600000);
        expiresAt = `${brt.toISOString().slice(0, 10)}T23:59:59.999-03:00`;
      } else if (body.expires_at) {
        expiresAt = normalizeBrazilExpiryDate(body.expires_at);
      }

      let validatedIp = null;
      if (body.initial_ip && String(body.initial_ip).trim()) {
        validatedIp = validateIpOrThrow(body.initial_ip, Boolean(body.allow_private));
      }

      let mergedTel = null;
      if (validatedIp) {
        const conflict = await resolveGlobalIpConflicts(validatedIp.ip, null);
        mergedTel = conflict.mergedTelemetry;
      }

      const meta = {
        kind,
        note: body.note ? String(body.note).trim().slice(0, 2000) : '',
        custom_price:
          body.custom_price !== undefined && body.custom_price !== null && body.custom_price !== ''
            ? Math.max(0, Math.round(Number(body.custom_price)))
            : null,
        tags: Array.isArray(body.tags) ? body.tags : [],
        telemetry: mergedTel || undefined,
      };

      const created = await supabaseFetch('tenants', {
        method: 'POST',
        body: JSON.stringify({
          name,
          company,
          whatsapp,
          max_machines: maxMachines,
          plan_label: planLabel,
          active: true,
          expires_at: expiresAt,
          notes: serializeTenantMeta(meta),
        }),
      });

      const tenant = created[0];
      let createdIp = null;

      if (validatedIp) {
        const ipRows = await supabaseFetch('tenant_ips', {
          method: 'POST',
          body: JSON.stringify({
            tenant_id: tenant.id,
            ip_address: validatedIp.ip,
            label: body.initial_ip_label ? String(body.initial_ip_label).trim().slice(0, 80) : 'Computador 01',
            active: true,
          }),
        });
        createdIp = ipRows[0] || null;
        await removeBlockedIps([validatedIp.ip]);
      }

      await appendAuditLog({
        actor,
        actor_ip: callerIp,
        action: 'CREATE_TENANT',
        target_id: tenant.id,
        target_name: name,
        summary: `Cadastrou cliente "${name}" (${planLabel})${validatedIp ? ` com IP ${validatedIp.ip}` : ''}`,
      });

      return res.status(201).json({ tenant: { ...tenant, meta: parseTenantMeta(tenant) }, ip: createdIp });
    }

    // --- ATUALIZAR / EDITAR / CONVERTER / BLOQUEAR CLIENTE (Allowlist + Merge CAS) ---
    if (action === 'update_tenant') {
      const id = String(body.id || '').trim();
      if (!id || id === SYSTEM_CONFIG_ID) {
        return res.status(400).json({ error: 'ID do cliente inválido.' });
      }

      const { tenant, meta } = await updateTenantAtomic(id, (current, curMeta) => {
        const columnsPatch = {};
        const nextMeta = { ...curMeta };

        if (body.name !== undefined) {
          const nm = String(body.name || '').trim().slice(0, 120);
          if (!nm || nm === '__VEXOR_SYSTEM_CONFIG__') throw new Error('Nome do cliente não pode ficar vazio.');
          columnsPatch.name = nm;
        }
        if (body.company !== undefined) {
          columnsPatch.company = body.company ? String(body.company).trim().slice(0, 120) : null;
        }
        if (body.whatsapp !== undefined) {
          columnsPatch.whatsapp = body.whatsapp ? String(body.whatsapp).trim().slice(0, 40) : null;
        }
        if (body.max_machines !== undefined) {
          columnsPatch.max_machines = Math.min(500, Math.max(1, Math.round(Number(body.max_machines) || 1)));
        }
        if (body.plan_label !== undefined) {
          columnsPatch.plan_label = String(body.plan_label || '').trim().slice(0, 60)
            || formatPlanLabel(columnsPatch.max_machines || current.max_machines, false);
        } else if (columnsPatch.max_machines !== undefined && nextMeta.kind === 'active') {
          columnsPatch.plan_label = formatPlanLabel(columnsPatch.max_machines, false);
        }
        if (body.active !== undefined) {
          columnsPatch.active = Boolean(body.active);
        }
        if (body.expires_at !== undefined) {
          if (body.expires_at) {
            const normExp = normalizeBrazilExpiryDate(body.expires_at);
            if (!normExp) {
              const err = new Error('Data de vencimento inválida.');
              err.status = 400;
              throw err;
            }
            columnsPatch.expires_at = normExp;
          } else {
            columnsPatch.expires_at = null;
          }
        }

        // Metadados preservando telemetria e histórico intactos
        if (body.kind === 'trial' || body.kind === 'active') {
          if (curMeta.kind === 'trial' && body.kind === 'active') {
            nextMeta.converted_from_trial = true;
            nextMeta.converted_at = new Date().toISOString();
          }
          nextMeta.kind = body.kind;
        }
        if (body.notes === 'CONVERTED_FROM_TRIAL' || body.converted_from_trial === true) {
          nextMeta.kind = 'active';
          nextMeta.converted_from_trial = true;
          nextMeta.converted_at = nextMeta.converted_at || new Date().toISOString();
        }
        if (body.note !== undefined) {
          nextMeta.note = String(body.note || '').slice(0, 2000);
        }
        if (body.custom_price !== undefined) {
          nextMeta.custom_price =
            body.custom_price === null || body.custom_price === ''
              ? null
              : Math.max(0, Math.round(Number(body.custom_price) || 0));
        }
        if (Array.isArray(body.tags)) {
          nextMeta.tags = body.tags;
        }
        if (typeof body.trial_allow_dxf_override === 'boolean' || body.trial_allow_dxf_override === null) {
          nextMeta.trial_allow_dxf_override = body.trial_allow_dxf_override;
        }

        return { columnsPatch, nextMeta };
      });

      // Se ativou/desbloqueou, limpa IPs deste cliente da lista de barrados
      if (tenant.active) {
        const ips = await supabaseFetch(`tenant_ips?tenant_id=eq.${encodeURIComponent(id)}&select=ip_address`);
        if (Array.isArray(ips) && ips.length) {
          await removeBlockedIps(ips.map((i) => i.ip_address));
        }
      }

      const logAction = body.notes === 'CONVERTED_FROM_TRIAL' || body.converted_from_trial
        ? 'CONVERT_TRIAL'
        : body.active !== undefined && Object.keys(body).length <= 4
          ? (tenant.active ? 'UNBLOCK_TENANT' : 'BLOCK_TENANT')
          : 'UPDATE_TENANT';

      await appendAuditLog({
        actor,
        actor_ip: callerIp,
        action: logAction,
        target_id: tenant.id,
        target_name: tenant.name,
        summary:
          logAction === 'CONVERT_TRIAL'
            ? `Converteu teste grátis em assinante "${tenant.name}" (${tenant.plan_label})`
            : logAction === 'BLOCK_TENANT'
              ? `Pausou acesso de "${tenant.name}"`
              : logAction === 'UNBLOCK_TENANT'
                ? `Liberou acesso de "${tenant.name}"`
                : `Atualizou cadastro de "${tenant.name}"`,
      });

      return res.status(200).json({ tenant: { ...tenant, meta } });
    }

    // --- RENOVAÇÃO RÁPIDA SEM ROUBAR DIAS PAGOS (+24h, +7d, +30d, +90d, +365d, Vitalício) ---
    if (action === 'renew_tenant') {
      const id = String(body.id || '').trim();
      if (!id || id === SYSTEM_CONFIG_ID) {
        return res.status(400).json({ error: 'ID do cliente inválido.' });
      }

      const preset = String(body.preset || '+30d');
      const hoursMap = { '+24h': 24, '+48h': 48 };
      const daysMap = { '+7d': 7, '+30d': 30, '+90d': 90, '+365d': 365 };

      const { tenant, meta } = await updateTenantAtomic(id, (current, curMeta) => {
        const nowMs = Date.now();
        const curExpMs = current.expires_at ? Date.parse(current.expires_at) : 0;
        const baseMs = curExpMs > nowMs ? curExpMs : nowMs;
        let nextExpires = null;

        if (preset === 'lifetime') {
          nextExpires = null;
        } else if (body.custom_date) {
          nextExpires = normalizeBrazilExpiryDate(body.custom_date);
        } else if (hoursMap[preset]) {
          nextExpires = new Date(baseMs + hoursMap[preset] * 3600000).toISOString();
        } else {
          const addDays = daysMap[preset] || Math.max(1, Math.round(Number(body.days) || 30));
          const brtDate = new Date(baseMs + addDays * 86400000 - 3 * 3600000);
          const ymd = brtDate.toISOString().slice(0, 10);
          nextExpires = `${ymd}T23:59:59.999-03:00`;
        }

        return {
          columnsPatch: {
            expires_at: nextExpires,
            active: body.reactivate !== false ? true : current.active,
          },
          nextMeta: curMeta,
        };
      });

      const ips = await supabaseFetch(`tenant_ips?tenant_id=eq.${encodeURIComponent(id)}&select=ip_address`);
      if (Array.isArray(ips) && ips.length) {
        await removeBlockedIps(ips.map((i) => i.ip_address));
      }

      await appendAuditLog({
        actor,
        actor_ip: callerIp,
        action: 'RENEW_TENANT',
        target_id: tenant.id,
        target_name: tenant.name,
        summary: `Renovou "${tenant.name}" (${preset}) -> ${tenant.expires_at ? new Date(tenant.expires_at).toLocaleDateString('pt-BR') : 'Sem validade'}`,
      });

      return res.status(200).json({ tenant: { ...tenant, meta } });
    }

    // --- EXCLUIR CLIENTE ---
    if (action === 'delete_tenant') {
      const id = String(body.id || '').trim();
      if (!id || id === SYSTEM_CONFIG_ID) {
        return res.status(400).json({ error: 'ID inválido.' });
      }
      const rows = await supabaseFetch(`tenants?id=eq.${encodeURIComponent(id)}&select=id,name`);
      const targetName = rows?.[0]?.name || id;
      await supabaseFetch(`tenants?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });

      await appendAuditLog({
        actor,
        actor_ip: callerIp,
        action: 'DELETE_TENANT',
        target_id: id,
        target_name: targetName,
        summary: `Excluiu registro "${targetName}"`,
      });

      return res.status(200).json({ deleted: true });
    }

    // --- LIMPEZA EM LOTE DE TESTES GRÁTIS VENCIDOS / DUPLICADOS ---
    if (action === 'cleanup_expired_trials') {
      const olderThanDays = Math.max(0, Number(body.older_than_days) || 0);
      const cutoffMs = Date.now() - olderThanDays * 86400000;
      const all = await supabaseFetch('tenants?select=id,name,active,expires_at,notes,plan_label');
      const toDelete = (Array.isArray(all) ? all : []).filter((t) => {
        if (isSentinelTenant(t)) return false;
        if (!isTrialTenant(t)) return false;
        const expMs = t.expires_at ? Date.parse(t.expires_at) : 0;
        const isExpired = !t.active || (expMs > 0 && expMs <= cutoffMs);
        return isExpired;
      });

      for (const t of toDelete) {
        await supabaseFetch(`tenants?id=eq.${encodeURIComponent(t.id)}`, { method: 'DELETE' }).catch(() => {});
      }

      if (toDelete.length > 0) {
        await appendAuditLog({
          actor,
          actor_ip: callerIp,
          action: 'CLEANUP_TRIALS',
          target_name: `${toDelete.length} testes vencidos`,
          summary: `Limpou ${toDelete.length} registro(s) de teste grátis vencidos/bloqueados`,
        });
      }

      return res.status(200).json({ deleted_count: toDelete.length });
    }

    // --- ADICIONAR COMPUTADOR (IP) COM VALIDAÇÃO + AUTO-UPGRADE OPCIONAL ---
    if (action === 'add_ip') {
      const tenantId = String(body.tenant_id || '').trim();
      if (!tenantId || tenantId === SYSTEM_CONFIG_ID || !body.ip_address) {
        return res.status(400).json({ error: 'Cliente e endereço IP são obrigatórios.' });
      }

      const info = validateIpOrThrow(body.ip_address, Boolean(body.allow_private));

      const [tenant] = await supabaseFetch(
        `tenants?id=eq.${encodeURIComponent(tenantId)}&select=id,name,max_machines,plan_label,notes,tenant_ips(id,active)`
      );
      if (!tenant || isSentinelTenant(tenant)) {
        return res.status(404).json({ error: 'Cliente não encontrado.' });
      }

      const activeIps = (tenant.tenant_ips || []).filter((i) => i.active);
      if (activeIps.length >= tenant.max_machines) {
        if (body.auto_upgrade) {
          const nextMax = activeIps.length + 1;
          await updateTenantAtomic(tenantId, (_c, m) => ({
            columnsPatch: {
              max_machines: nextMax,
              plan_label: formatPlanLabel(nextMax, m.kind === 'trial'),
            },
            nextMeta: m,
          }));
        } else {
          return res.status(400).json({
            error: `Limite de ${tenant.max_machines} computador(es) atingido. Use "Trocar IP" em um computador existente ou aumente o plano.`,
            limit_reached: true,
            current_max: tenant.max_machines,
          });
        }
      }

      await resolveGlobalIpConflicts(info.ip, tenantId);

      const label = body.label ? String(body.label).trim().slice(0, 80) : null;
      const created = await supabaseFetch('tenant_ips', {
        method: 'POST',
        body: JSON.stringify({
          tenant_id: tenantId,
          ip_address: info.ip,
          label,
          active: true,
        }),
      });

      await removeBlockedIps([info.ip]);
      await appendAuditLog({
        actor,
        actor_ip: callerIp,
        action: 'ADD_IP',
        target_id: tenantId,
        target_name: tenant.name,
        summary: `Liberou IP ${info.ip}${label ? ` (${label})` : ''} para "${tenant.name}"`,
      });

      return res.status(201).json({ ip: created[0] });
    }

    // --- TROCA ATÔMICA DE IP EM 1 CLIQUE (Quando a internet do cliente muda de IP!) ---
    if (action === 'replace_ip') {
      const ipId = String(body.ip_id || '').trim();
      const tenantId = String(body.tenant_id || '').trim();
      if (!ipId || !tenantId || !body.new_ip) {
        return res.status(400).json({ error: 'Dados incompletos para troca de IP.' });
      }

      const info = validateIpOrThrow(body.new_ip, Boolean(body.allow_private));

      const rows = await supabaseFetch(
        `tenant_ips?id=eq.${encodeURIComponent(ipId)}&tenant_id=eq.${encodeURIComponent(tenantId)}&select=*`
      );
      const oldRow = Array.isArray(rows) ? rows[0] : null;
      if (!oldRow) {
        return res.status(404).json({ error: 'Computador não encontrado neste cliente.' });
      }

      const nextLabel = body.label !== undefined
        ? (body.label ? String(body.label).trim().slice(0, 80) : null)
        : oldRow.label;

      if (oldRow.ip_address !== info.ip) {
        await resolveGlobalIpConflicts(info.ip, tenantId);
      }

      const updatedRows = await supabaseFetch(`tenant_ips?id=eq.${encodeURIComponent(ipId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ip_address: info.ip,
          label: nextLabel,
          active: true,
        }),
      });

      const { tenant } = await updateTenantAtomic(tenantId, (_cur, curMeta) => {
        const nextHistory = oldRow.ip_address !== info.ip
          ? [
              {
                old_ip: oldRow.ip_address,
                new_ip: info.ip,
                label: nextLabel || '',
                at: new Date().toISOString(),
                by: actor,
              },
              ...(curMeta.ip_history || []),
            ].slice(0, 20)
          : curMeta.ip_history;

        const nextDevices = { ...(curMeta.devices || {}) };
        if (oldRow.ip_address !== info.ip && nextDevices[oldRow.ip_address] && !nextDevices[info.ip]) {
          nextDevices[info.ip] = nextDevices[oldRow.ip_address];
          delete nextDevices[oldRow.ip_address];
        }

        return {
          nextMeta: {
            ...curMeta,
            ip_history: nextHistory,
            devices: nextDevices,
          },
        };
      });

      await removeBlockedIps([info.ip, oldRow.ip_address]);
      await appendAuditLog({
        actor,
        actor_ip: callerIp,
        action: 'REPLACE_IP',
        target_id: tenantId,
        target_name: tenant.name,
        summary: `Trocou IP ${oldRow.ip_address} -> ${info.ip}${nextLabel ? ` (${nextLabel})` : ''} em "${tenant.name}"`,
      });

      return res.status(200).json({ ip: updatedRows[0] });
    }

    // --- EDITAR NOME / PAUSAR OU REATIVAR UM COMPUTADOR INDIVIDUAL ---
    if (action === 'update_ip') {
      const id = String(body.id || '').trim();
      if (!id) return res.status(400).json({ error: 'ID do computador é obrigatório.' });
      const patch = {};
      if (body.label !== undefined) patch.label = body.label ? String(body.label).trim().slice(0, 80) : null;
      if (body.active !== undefined) patch.active = Boolean(body.active);

      const updated = await supabaseFetch(`tenant_ips?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      return res.status(200).json({ ip: updated[0] });
    }

    // --- REMOVER COMPUTADOR (IP) ---
    if (action === 'delete_ip') {
      const id = String(body.id || '').trim();
      if (!id) return res.status(400).json({ error: 'ID do computador é obrigatório.' });
      const rows = await supabaseFetch(
        `tenant_ips?id=eq.${encodeURIComponent(id)}&select=ip_address,label,tenant:tenants(id,name)`
      );
      const info = rows?.[0];
      await supabaseFetch(`tenant_ips?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });

      if (info) {
        await appendAuditLog({
          actor,
          actor_ip: callerIp,
          action: 'DELETE_IP',
          target_id: info.tenant?.id || null,
          target_name: info.tenant?.name || '',
          summary: `Removeu computador ${info.ip_address}${info.label ? ` (${info.label})` : ''} de "${info.tenant?.name || ''}"`,
        });
      }

      return res.status(200).json({ deleted: true });
    }

    // --- SALVAR CONFIGURAÇÕES GLOBAIS DO PRODUTO & PLANOS ---
    if (action === 'update_settings') {
      const rawSettings = body.settings && typeof body.settings === 'object' ? body.settings : body;

      // Se ativou modo manutenção, garante que o IP atual do Admin esteja protegido na whitelist!
      if (rawSettings.maintenance_mode && callerIp && callerIp !== 'unknown') {
        const list = Array.isArray(rawSettings.admin_whitelist_ips) ? [...rawSettings.admin_whitelist_ips] : [];
        if (!list.includes(callerIp)) list.push(callerIp);
        rawSettings.admin_whitelist_ips = list;
      }

      const saved = await saveSystemNotesAtomic((st) => {
        const merged = mergeSettings({ ...st.settings, ...rawSettings });
        const logItem = {
          id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          at: new Date().toISOString(),
          actor,
          actor_ip: callerIp,
          action: 'UPDATE_SETTINGS',
          target_id: null,
          target_name: 'Sistema VEXOR 3D',
          summary: `Atualizou configurações (Teste: ${merged.auto_trial_enabled ? merged.trial_hours + 'h' : 'Pausado'} • Planos: R$${merged.pricing[1]}/${merged.pricing[2]}/${merged.pricing[3]}${merged.maintenance_mode ? ' • MANUTENÇÃO ATIVA' : ''})`,
        };
        return {
          settings: merged,
          audit_log: [logItem, ...st.audit_log].slice(0, 80),
        };
      });

      return res.status(200).json({ settings: saved.settings, audit_log: saved.audit_log });
    }

    // --- LIMPAR TENTATIVAS BARRADAS ---
    if (action === 'clear_blocked_attempts') {
      if (body.all) {
        await removeBlockedIps([], true);
      } else if (body.ip) {
        await removeBlockedIps([body.ip], false);
      }
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'Ação administrativa inválida.' });
  } catch (err) {
    return res.status(err.status || 500).json({
      error: err.message || 'Erro interno no servidor.',
      is_private_ip: Boolean(err.is_private_ip),
    });
  }
};
