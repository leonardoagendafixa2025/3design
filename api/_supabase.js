const net = require('node:net');
const crypto = require('node:crypto');

function getSupabaseUrl() {
  return process.env.SUPABASE_URL || 'https://ogukhtrgzbynxqancjmq.supabase.co';
}

function getSupabaseKey() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || '';
}

// Registro sentinela determinístico por Primary Key UUID (Zero-DDL, O(1), sem race de duplicação).
// Coluna `notes` -> settings + audit_log (escrita exclusiva do Admin)
// Coluna `company` -> blocked_attempts (escrita isolada do verify-ip / limpeza do Admin)
const SYSTEM_CONFIG_ID = '00000000-0000-4000-8000-000000000001';
const SYSTEM_CONFIG_NAME = '__VEXOR_SYSTEM_CONFIG__';

const META_PREFIX = 'VEXOR_META_V1:';
const SYS_PREFIX = 'VEXOR_SYS_V1:';
const BLK_PREFIX = 'VEXOR_BLK_V1:';

const DEFAULT_SETTINGS = {
  trial_days: 3,
  trial_hours: 72,
  auto_trial_enabled: true,
  trial_allow_dxf: true,
  trial_watermark_html: true,
  maintenance_mode: false,
  maintenance_message: 'Estamos atualizando o motor 3D da VEXOR. Voltamos em alguns instantes.',
  studio_announcement: {
    enabled: false,
    level: 'info', // 'info' | 'success' | 'warn'
    target: 'all', // 'all' | 'trial' | 'active'
    text: '',
    link_label: '',
    link_url: '',
  },
  whatsapp_number: '5531975385879',
  pricing: {
    1: 59,
    2: 104,
    3: 149,
  },
  enterprise_label: 'Consultar valores',
  admin_whitelist_ips: [],
};

const TELEMETRY_KEYS = [
  'ecma_opens',
  'imports_pdf_ai',
  'imports_cad',
  'impositions',
  'exports_html3d',
  'exports_dxf',
  'exports_svg_png',
  'cep_illustrator',
];

function normalizeIp(raw) {
  if (!raw) return '';
  let s = String(raw).split(',')[0].trim();
  if (!s) return '';
  if (s.startsWith('[')) {
    const end = s.indexOf(']');
    if (end !== -1) s = s.slice(1, end);
  } else if (s.split(':').length === 2 && s.includes('.')) {
    s = s.split(':')[0];
  }
  const zoneIdx = s.indexOf('%');
  if (zoneIdx !== -1) s = s.slice(0, zoneIdx);
  if (/^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(s)) {
    s = s.slice(7);
  }
  const ver = net.isIP(s);
  if (ver === 6) {
    try {
      const h = new URL(`http://[${s}]/`).hostname;
      return h.slice(1, -1).toLowerCase();
    } catch {
      return s.toLowerCase();
    }
  }
  return ver === 4 ? s : '';
}

function inspectIp(raw) {
  const ip = normalizeIp(raw);
  const version = net.isIP(ip);
  if (!version) {
    return { valid: false, ip: '', version: 0, isPrivate: false, isCgnat: false, scope: 'invalid' };
  }
  if (version === 4) {
    const [a, b] = ip.split('.').map(Number);
    const isLoopback = a === 127;
    const isLan = a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
    const isLinkLocal = a === 169 && b === 254;
    const isZero = a === 0;
    const isCgnat = a === 100 && b >= 64 && b <= 127;
    const isPrivate = isLoopback || isLan || isLinkLocal || isZero;
    return {
      valid: true,
      ip,
      version: 4,
      isPrivate,
      isCgnat,
      scope: isLoopback ? 'loopback' : isLan ? 'lan' : isCgnat ? 'cgnat' : isPrivate ? 'reserved' : 'public',
    };
  }
  const isLoopback = ip === '::1' || ip === '::';
  const firstWord = parseInt(ip.split(':')[0] || '0', 16);
  const isUla = (firstWord & 0xfe00) === 0xfc00;
  const isLinkLocal = (firstWord & 0xffc0) === 0xfe80;
  const isPrivate = isLoopback || isUla || isLinkLocal;
  return {
    valid: true,
    ip,
    version: 6,
    isPrivate,
    isCgnat: false,
    scope: isLoopback ? 'loopback' : isUla ? 'lan' : isLinkLocal ? 'link-local' : 'public',
  };
}

function getClientIp(req) {
  const candidates = [
    req.headers['x-vercel-forwarded-for'],
    req.headers['x-real-ip'],
    req.headers['x-forwarded-for'],
    req.socket?.remoteAddress,
  ];
  for (const c of candidates) {
    if (!c) continue;
    const norm = normalizeIp(c);
    if (norm) return norm;
  }
  return 'unknown';
}

function getClientGeo(req) {
  try {
    const cityRaw = req.headers['x-vercel-ip-city'];
    const region = String(req.headers['x-vercel-ip-country-region'] || '').trim();
    const country = String(req.headers['x-vercel-ip-country'] || '').trim();
    const city = cityRaw ? decodeURIComponent(String(cityRaw)).trim() : '';
    const parts = [city, region || country].filter(Boolean);
    return parts.join('/').slice(0, 64);
  } catch {
    return '';
  }
}

function parseUserAgentShort(req, modeHint) {
  const ua = String(req.headers['user-agent'] || '');
  let os = 'Desktop';
  if (/Windows NT 10|Windows NT 11/i.test(ua)) os = 'Windows';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Navegador';
  if (/AdobeAIR|CEP|Illustrator|CEF/i.test(ua) || modeHint === 'cep') browser = 'Illustrator CEP';
  else if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\//i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  const mode = modeHint === 'cep' || browser === 'Illustrator CEP'
    ? 'cep'
    : modeHint === 'pwa'
      ? 'pwa'
      : 'web';

  return { os, browser, mode };
}

async function supabaseFetch(path, options = {}) {
  const serviceKey = getSupabaseKey();
  if (!serviceKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured');
  }
  const url = `${getSupabaseUrl()}/rest/v1/${path}`;
  const timeoutMs = options.timeoutMs || 9000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: options.method || 'GET',
      body: options.body,
      signal: controller.signal,
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: options.prefer || 'return=representation',
        ...(options.headers || {}),
      },
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (!res.ok) {
      const err = new Error(data?.message || data?.error || `Supabase error ${res.status}`);
      err.status = res.status;
      err.details = data;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// ==================== ADMIN AUTH & HMAC TOKEN ====================

function safeEqualStr(a, b) {
  const ha = crypto.createHash('sha256').update(String(a ?? ''), 'utf8').digest();
  const hb = crypto.createHash('sha256').update(String(b ?? ''), 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

function getAllowedAdminUsers() {
  const envUser = String(process.env.ADMIN_USER || '').trim().toLowerCase();
  return envUser ? [envUser] : ['toyesterdayagencia@gmail.com', 'admin'];
}

function getAdminTokenSecret() {
  const pwd = String(process.env.ADMIN_PASSWORD || '');
  const base = process.env.ADMIN_SESSION_SECRET || `${pwd}::${getSupabaseKey()}`;
  return crypto.createHmac('sha256', 'vexor-admin-session-v1').update(base).digest();
}

function issueAdminToken(user, ttlSeconds = 12 * 3600) {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    u: String(user).trim().toLowerCase(),
    iat: nowSec,
    exp: nowSec + ttlSeconds,
    v: 1,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getAdminTokenSecret()).update(payloadB64).digest('base64url');
  return { token: `${payloadB64}.${sig}`, expiresAtMs: payload.exp * 1000 };
}

function verifyAdminToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string' || rawToken.length > 2048) return null;
  const pwd = String(process.env.ADMIN_PASSWORD || '');
  if (!pwd) return null;
  const parts = rawToken.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getAdminTokenSecret()).update(payloadB64).digest('base64url');
  if (!safeEqualStr(sig, expectedSig)) return null;
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload || typeof payload.u !== 'string' || !Number.isInteger(payload.exp) || payload.exp <= nowSec) {
      return null;
    }
    const allowed = getAllowedAdminUsers();
    let okUser = false;
    for (const u of allowed) {
      if (safeEqualStr(payload.u, u)) okUser = true;
    }
    return okUser ? { user: payload.u, exp: payload.exp * 1000 } : null;
  } catch {
    return null;
  }
}

function verifyAdminRequest(req) {
  const pwd = String(process.env.ADMIN_PASSWORD || '');
  if (!pwd) {
    return { ok: false, status: 503, error: 'ADMIN_PASSWORD não está configurada nas variáveis da Vercel.' };
  }
  const authHeader = String(req.headers.authorization || '');
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  let cookieToken = '';
  const rawCookie = String(req.headers.cookie || '');
  if (rawCookie) {
    const m = rawCookie.match(/(?:^|;\s*)vexor_admin_token=([^;]+)/);
    if (m) cookieToken = decodeURIComponent(m[1]).trim();
  }
  const token = bearer || String(req.headers['x-admin-token'] || '').trim() || cookieToken;
  if (token) {
    const verified = verifyAdminToken(token);
    if (verified) return { ok: true, user: verified.user };
  }
  const hdrUser = String(req.headers['x-admin-user'] || '').trim().toLowerCase();
  const hdrPwd = String(req.headers['x-admin-password'] || '');
  if (hdrUser && hdrPwd) {
    const allowed = getAllowedAdminUsers();
    let userOk = false;
    for (const u of allowed) {
      if (safeEqualStr(hdrUser, u)) userOk = true;
    }
    const pwdOk = safeEqualStr(hdrPwd, pwd);
    if (userOk && pwdOk) return { ok: true, user: hdrUser };
  }
  return { ok: false, status: 401, error: 'Sessão expirada ou credenciais inválidas.' };
}

// ==================== TENANT METADATA & TELEMETRY (LOSSLESS ZERO-DDL) ====================

function emptyTelemetry() {
  return {
    sessions: 0,
    seconds_online: 0,
    minutes_online: 0,
    ecma_opens: 0,
    imports_pdf_ai: 0,
    imports_cad: 0,
    impositions: 0,
    exports_html3d: 0,
    exports_dxf: 0,
    exports_svg_png: 0,
    cep_illustrator: 0,
    last_action: null,
    last_action_at: null,
    last_model: null,
  };
}

function parseTenantMeta(tenant) {
  const raw = tenant && typeof tenant.notes === 'string' ? tenant.notes : '';
  const planLower = String(tenant?.plan_label || '').toLowerCase();
  const inferredKind = planLower.includes('teste') ? 'trial' : 'active';
  const base = {
    v: 1,
    _rev: 0,
    kind: inferredKind,
    converted_from_trial: false,
    converted_at: null,
    note: '',
    custom_price: null,
    tags: [],
    trial_allow_dxf_override: null,
    telemetry: emptyTelemetry(),
    devices: {},
    ip_history: [],
  };

  if (!raw) return base;

  if (raw.startsWith(META_PREFIX)) {
    try {
      const parsed = JSON.parse(raw.slice(META_PREFIX.length));
      if (parsed && typeof parsed === 'object') {
        return {
          ...base,
          ...parsed,
          kind: parsed.kind === 'trial' ? 'trial' : (planLower.includes('teste') && !parsed.kind ? 'trial' : 'active'),
          telemetry: { ...emptyTelemetry(), ...(parsed.telemetry || {}) },
          devices: parsed.devices && typeof parsed.devices === 'object' ? parsed.devices : {},
          ip_history: Array.isArray(parsed.ip_history) ? parsed.ip_history.slice(0, 20) : [],
          tags: Array.isArray(parsed.tags) ? parsed.tags.slice(0, 10) : [],
        };
      }
    } catch {
      // Fallback para texto livre caso corrompido
    }
  }

  if (raw === 'AUTO_TRIAL') {
    return { ...base, kind: 'trial' };
  }
  if (raw === 'CONVERTED_FROM_TRIAL') {
    return { ...base, kind: 'active', converted_from_trial: true };
  }

  // Texto livre antigo de clientes já cadastrados -> preservado integralmente em `note`
  return {
    ...base,
    kind: inferredKind,
    note: raw.slice(0, 2000),
  };
}

function serializeTenantMeta(meta) {
  const tel = { ...emptyTelemetry(), ...(meta?.telemetry || {}) };
  tel.minutes_online = Math.floor((Number(tel.seconds_online) || 0) / 60);

  // Limita devices aos 15 mais recentes
  const devEntries = Object.entries(meta?.devices || {})
    .sort((a, b) => Date.parse(b[1]?.updated_at || 0) - Date.parse(a[1]?.updated_at || 0))
    .slice(0, 15);

  const clean = {
    v: 1,
    _rev: Number(meta?._rev) || 0,
    kind: meta?.kind === 'trial' ? 'trial' : 'active',
    converted_from_trial: Boolean(meta?.converted_from_trial),
    converted_at: meta?.converted_at || null,
    note: String(meta?.note || '').slice(0, 2000),
    custom_price:
      meta?.custom_price !== null && meta?.custom_price !== undefined && meta?.custom_price !== '' && Number.isFinite(Number(meta.custom_price))
        ? Math.max(0, Math.round(Number(meta.custom_price)))
        : null,
    tags: Array.isArray(meta?.tags)
      ? meta.tags.map((t) => String(t).trim().slice(0, 24)).filter(Boolean).slice(0, 10)
      : [],
    trial_allow_dxf_override:
      typeof meta?.trial_allow_dxf_override === 'boolean' ? meta.trial_allow_dxf_override : null,
    telemetry: tel,
    devices: Object.fromEntries(devEntries),
    ip_history: Array.isArray(meta?.ip_history) ? meta.ip_history.slice(0, 20) : [],
  };

  return META_PREFIX + JSON.stringify(clean);
}

function isSentinelTenant(tenant) {
  if (!tenant) return false;
  return tenant.id === SYSTEM_CONFIG_ID || tenant.name === SYSTEM_CONFIG_NAME;
}

function isTrialTenant(tenant) {
  if (!tenant || isSentinelTenant(tenant)) return false;
  return parseTenantMeta(tenant).kind === 'trial';
}

async function updateTenantAtomic(tenantId, buildPatchFn, maxRetries = 4) {
  if (!tenantId || tenantId === SYSTEM_CONFIG_ID) {
    const err = new Error('Operação não permitida neste registro.');
    err.status = 400;
    throw err;
  }

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const rows = await supabaseFetch(`tenants?id=eq.${encodeURIComponent(tenantId)}&select=*`);
    const current = Array.isArray(rows) ? rows[0] : null;
    if (!current || isSentinelTenant(current)) {
      const err = new Error('Cliente não encontrado.');
      err.status = 404;
      throw err;
    }

    const meta = parseTenantMeta(current);
    const { columnsPatch = {}, nextMeta = meta } = await buildPatchFn(current, meta);

    const prevUpdated = current.updated_at;
    const nextMs = Math.max(Date.now(), (prevUpdated ? Date.parse(prevUpdated) : 0) + 1);
    const nextUpdated = new Date(nextMs).toISOString();

    nextMeta._rev = (Number(meta._rev) || 0) + 1;
    const payload = {
      ...columnsPatch,
      notes: serializeTenantMeta(nextMeta),
      updated_at: nextUpdated,
    };

    const filter = prevUpdated
      ? `tenants?id=eq.${encodeURIComponent(tenantId)}&updated_at=eq.${encodeURIComponent(prevUpdated)}`
      : `tenants?id=eq.${encodeURIComponent(tenantId)}`;

    const updated = await supabaseFetch(filter, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });

    if (Array.isArray(updated) && updated.length > 0) {
      return { tenant: updated[0], meta: parseTenantMeta(updated[0]) };
    }

    await new Promise((r) => setTimeout(r, 20 * (attempt + 1) + Math.floor(Math.random() * 25)));
  }

  const err = new Error('Conflito simultâneo ao salvar cliente. Tente novamente.');
  err.status = 409;
  throw err;
}

// ==================== SYSTEM CONFIG SENTINEL & BLOCKED ATTEMPTS ====================

function mergeSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const trialDays = Math.min(90, Math.max(1, Math.round(Number(s.trial_days) || DEFAULT_SETTINGS.trial_days)));
  const trialHours = s.trial_hours && Number(s.trial_hours) >= 1
    ? Math.min(2160, Math.max(1, Math.round(Number(s.trial_hours))))
    : trialDays * 24;

  const ann = s.studio_announcement && typeof s.studio_announcement === 'object' ? s.studio_announcement : {};
  let safeUrl = String(ann.link_url || '').trim().slice(0, 300);
  if (safeUrl && !/^(https?:\/\/|\/)/i.test(safeUrl)) {
    safeUrl = '';
  }

  const waDigits = String(s.whatsapp_number || DEFAULT_SETTINGS.whatsapp_number).replace(/\D/g, '');
  const safeWa = waDigits.length >= 10 && waDigits.length <= 15 ? waDigits : DEFAULT_SETTINGS.whatsapp_number;

  const pr = s.pricing && typeof s.pricing === 'object' ? s.pricing : {};
  const p1 = Math.max(1, Math.round(Number(pr[1] ?? pr['1']) || DEFAULT_SETTINGS.pricing[1]));
  const p2 = Math.max(1, Math.round(Number(pr[2] ?? pr['2']) || DEFAULT_SETTINGS.pricing[2]));
  const p3 = Math.max(1, Math.round(Number(pr[3] ?? pr['3']) || DEFAULT_SETTINGS.pricing[3]));

  const whitelist = Array.isArray(s.admin_whitelist_ips)
    ? Array.from(new Set(s.admin_whitelist_ips.map((ip) => normalizeIp(ip)).filter(Boolean))).slice(0, 25)
    : [];

  return {
    trial_days: Math.max(1, Math.ceil(trialHours / 24)),
    trial_hours: trialHours,
    auto_trial_enabled: s.auto_trial_enabled !== undefined ? Boolean(s.auto_trial_enabled) : true,
    trial_allow_dxf: s.trial_allow_dxf !== undefined ? Boolean(s.trial_allow_dxf) : true,
    trial_watermark_html: s.trial_watermark_html !== undefined ? Boolean(s.trial_watermark_html) : false,
    maintenance_mode: Boolean(s.maintenance_mode),
    maintenance_message: String(s.maintenance_message || DEFAULT_SETTINGS.maintenance_message).trim().slice(0, 280) || DEFAULT_SETTINGS.maintenance_message,
    studio_announcement: {
      enabled: Boolean(ann.enabled),
      level: ['info', 'success', 'warn'].includes(ann.level) ? ann.level : 'info',
      target: ['all', 'trial', 'active'].includes(ann.target) ? ann.target : 'all',
      text: String(ann.text || '').trim().slice(0, 240),
      link_label: String(ann.link_label || '').trim().slice(0, 40),
      link_url: safeUrl,
    },
    whatsapp_number: safeWa,
    pricing: { 1: p1, 2: p2, 3: p3 },
    enterprise_label: String(s.enterprise_label || DEFAULT_SETTINGS.enterprise_label).trim().slice(0, 60) || 'Consultar valores',
    admin_whitelist_ips: whitelist,
  };
}

function parseSentinelRow(row) {
  let settings = mergeSettings(DEFAULT_SETTINGS);
  let audit_log = [];
  let blocked_attempts = [];

  if (row && typeof row.notes === 'string' && row.notes.startsWith(SYS_PREFIX)) {
    try {
      const parsed = JSON.parse(row.notes.slice(SYS_PREFIX.length));
      settings = mergeSettings(parsed?.settings);
      audit_log = Array.isArray(parsed?.audit_log) ? parsed.audit_log.slice(0, 80) : [];
    } catch {}
  }

  if (row && typeof row.company === 'string' && row.company.startsWith(BLK_PREFIX)) {
    try {
      const parsed = JSON.parse(row.company.slice(BLK_PREFIX.length));
      blocked_attempts = Array.isArray(parsed?.blocked_attempts) ? parsed.blocked_attempts.slice(0, 60) : [];
    } catch {}
  }

  return { row, settings, audit_log, blocked_attempts };
}

async function ensureSentinelRow() {
  const rows = await supabaseFetch(`tenants?id=eq.${SYSTEM_CONFIG_ID}&select=*`);
  if (Array.isArray(rows) && rows.length > 0) return rows[0];

  const initialNotes = SYS_PREFIX + JSON.stringify({ v: 1, settings: DEFAULT_SETTINGS, audit_log: [] });
  const initialBlk = BLK_PREFIX + JSON.stringify({ v: 1, blocked_attempts: [] });

  try {
    const created = await supabaseFetch('tenants?on_conflict=id', {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates,return=representation',
      body: JSON.stringify({
        id: SYSTEM_CONFIG_ID,
        name: SYSTEM_CONFIG_NAME,
        company: initialBlk,
        whatsapp: null,
        max_machines: 1,
        plan_label: 'SYSTEM_INTERNAL',
        active: false,
        expires_at: null,
        notes: initialNotes,
      }),
    });
    if (Array.isArray(created) && created.length > 0) return created[0];
  } catch {}

  const retry = await supabaseFetch(`tenants?id=eq.${SYSTEM_CONFIG_ID}&select=*`);
  return Array.isArray(retry) ? retry[0] : null;
}

async function getSystemState() {
  try {
    const rows = await supabaseFetch(`tenants?id=eq.${SYSTEM_CONFIG_ID}&select=*`);
    const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    return parseSentinelRow(row);
  } catch {
    return parseSentinelRow(null);
  }
}

async function saveSystemNotesAtomic(mutatorFn) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const row = await ensureSentinelRow();
    if (!row) throw new Error('Falha ao inicializar configuração do sistema.');
    const state = parseSentinelRow(row);
    const { settings = state.settings, audit_log = state.audit_log } = mutatorFn(state);

    const prevUpdated = row.updated_at;
    const nextMs = Math.max(Date.now(), (prevUpdated ? Date.parse(prevUpdated) : 0) + 1);
    const payload = {
      notes: SYS_PREFIX + JSON.stringify({
        v: 1,
        settings: mergeSettings(settings),
        audit_log: audit_log.slice(0, 80),
      }),
      updated_at: new Date(nextMs).toISOString(),
    };

    const filter = prevUpdated
      ? `tenants?id=eq.${SYSTEM_CONFIG_ID}&updated_at=eq.${encodeURIComponent(prevUpdated)}`
      : `tenants?id=eq.${SYSTEM_CONFIG_ID}`;

    const updated = await supabaseFetch(filter, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });

    if (Array.isArray(updated) && updated.length > 0) {
      return parseSentinelRow(updated[0]);
    }
    await new Promise((r) => setTimeout(r, 20 * (attempt + 1)));
  }
  throw new Error('Conflito ao salvar configurações do sistema.');
}

async function appendAuditLog(entry) {
  try {
    const item = {
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      at: new Date().toISOString(),
      actor: String(entry.actor || 'admin').slice(0, 80),
      actor_ip: String(entry.actor_ip || '').slice(0, 64),
      action: String(entry.action || 'ACTION').slice(0, 40),
      target_id: entry.target_id ? String(entry.target_id) : null,
      target_name: String(entry.target_name || '').slice(0, 100),
      summary: String(entry.summary || '').slice(0, 240),
    };
    await saveSystemNotesAtomic((st) => ({
      settings: st.settings,
      audit_log: [item, ...st.audit_log].slice(0, 80),
    }));
  } catch {}
}

async function recordBlockedAttempt({ ip, reason, tenant, was_subscriber, device, geo }) {
  if (!ip || ip === 'unknown') return;
  try {
    const row = await ensureSentinelRow();
    if (!row) return;
    const state = parseSentinelRow(row);
    const list = [...state.blocked_attempts];
    const nowIso = new Date().toISOString();
    const idx = list.findIndex((x) => x.ip === ip);
    const devLabel = device ? `${device.os} • ${device.browser}` : '';

    if (idx >= 0) {
      const prev = list[idx];
      list.splice(idx, 1);
      list.unshift({
        ...prev,
        reason,
        tenant_id: tenant?.id || prev.tenant_id || null,
        tenant_name: tenant?.name ? String(tenant.name).slice(0, 100) : (prev.tenant_name || ''),
        was_subscriber: Boolean(was_subscriber ?? prev.was_subscriber),
        device: devLabel || prev.device || '',
        geo: geo || prev.geo || '',
        last_at: nowIso,
        count: (Number(prev.count) || 1) + 1,
      });
    } else {
      list.unshift({
        ip,
        reason,
        tenant_id: tenant?.id || null,
        tenant_name: tenant?.name ? String(tenant.name).slice(0, 100) : '',
        was_subscriber: Boolean(was_subscriber),
        device: devLabel,
        geo: geo || '',
        first_at: nowIso,
        last_at: nowIso,
        count: 1,
      });
    }

    // Escreve APENAS na coluna `company` do sentinela -> zero conflito com `notes` (settings/audit_log)!
    await supabaseFetch(`tenants?id=eq.${SYSTEM_CONFIG_ID}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: JSON.stringify({
        company: BLK_PREFIX + JSON.stringify({ v: 1, blocked_attempts: list.slice(0, 60) }),
      }),
      timeoutMs: 2500,
    });
  } catch {}
}

async function removeBlockedIps(ipsToClear, clearAll = false) {
  try {
    const row = await ensureSentinelRow();
    if (!row) return;
    const state = parseSentinelRow(row);
    const set = new Set((ipsToClear || []).map((x) => normalizeIp(x)).filter(Boolean));
    const next = clearAll ? [] : state.blocked_attempts.filter((item) => !set.has(item.ip));
    await supabaseFetch(`tenants?id=eq.${SYSTEM_CONFIG_ID}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: JSON.stringify({
        company: BLK_PREFIX + JSON.stringify({ v: 1, blocked_attempts: next }),
      }),
    });
  } catch {}
}

function normalizeBrazilExpiryDate(rawDate) {
  if (!rawDate) return null;
  const s = String(rawDate).trim();
  if (!s) return null;
  // Se vier YYYY-MM-DD de um <input type="date">, ancora no final do dia em Brasília (23:59:59.999-03:00)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return `${s}T23:59:59.999-03:00`;
  }
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

module.exports = {
  SYSTEM_CONFIG_ID,
  SYSTEM_CONFIG_NAME,
  DEFAULT_SETTINGS,
  TELEMETRY_KEYS,
  normalizeIp,
  inspectIp,
  getClientIp,
  getClientGeo,
  parseUserAgentShort,
  supabaseFetch,
  safeEqualStr,
  getAllowedAdminUsers,
  issueAdminToken,
  verifyAdminToken,
  verifyAdminRequest,
  parseTenantMeta,
  serializeTenantMeta,
  isSentinelTenant,
  isTrialTenant,
  updateTenantAtomic,
  mergeSettings,
  parseSentinelRow,
  getSystemState,
  saveSystemNotesAtomic,
  appendAuditLog,
  recordBlockedAttempt,
  removeBlockedIps,
  normalizeBrazilExpiryDate,
};
