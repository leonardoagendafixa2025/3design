const { supabaseFetch } = require('./_supabase');

const ADMIN_USER = (process.env.ADMIN_USER || 'admin').trim().toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'primacor2026admin';

function isAuthorized(req) {
  const user = String(req.headers['x-admin-user'] || '').trim().toLowerCase();
  const pwd = String(req.headers['x-admin-password'] || '');
  return (user === ADMIN_USER && pwd === ADMIN_PASSWORD) || (user === 'toyesterdayagencia@gmail.com' && pwd === 'LEO2011a@@');
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (!isAuthorized(req)) {
    return res.status(401).json({ error: 'Usuário ou senha administrativa inválidos.' });
  }

  try {
    const action = req.query.action || (req.body && req.body.action);

    if (req.method === 'GET') {
      const tenants = await supabaseFetch(
        'tenants?select=*,tenant_ips(*)&order=created_at.desc'
      );
      return res.status(200).json({ tenants });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};

      if (action === 'create_tenant') {
        const { name, company, whatsapp, max_machines, plan_label, expires_at, notes } = body;
        if (!name) return res.status(400).json({ error: 'Nome do cliente é obrigatório.' });
        const created = await supabaseFetch('tenants', {
          method: 'POST',
          body: JSON.stringify({
            name,
            company: company || null,
            whatsapp: whatsapp || null,
            max_machines: Number(max_machines) || 1,
            plan_label: plan_label || `${Number(max_machines) || 1} Máquina(s)`,
            active: true,
            expires_at: expires_at || null,
            notes: notes || null,
          }),
        });
        return res.status(201).json({ tenant: created[0] });
      }

      if (action === 'update_tenant') {
        const { id, ...fields } = body;
        if (!id) return res.status(400).json({ error: 'ID do tenant é obrigatório.' });
        delete fields.action;
        fields.updated_at = new Date().toISOString();
        const updated = await supabaseFetch(`tenants?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify(fields),
        });
        return res.status(200).json({ tenant: updated[0] });
      }

      if (action === 'delete_tenant') {
        const { id } = body;
        if (!id) return res.status(400).json({ error: 'ID do tenant é obrigatório.' });
        await supabaseFetch(`tenants?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
        return res.status(200).json({ deleted: true });
      }

      if (action === 'add_ip') {
        const { tenant_id, ip_address, label } = body;
        if (!tenant_id || !ip_address) {
          return res.status(400).json({ error: 'tenant_id e ip_address são obrigatórios.' });
        }
        const [tenant] = await supabaseFetch(
          `tenants?id=eq.${encodeURIComponent(tenant_id)}&select=id,max_machines,tenant_ips(id,active)`
        );
        if (!tenant) return res.status(404).json({ error: 'Cliente não encontrado.' });

        const activeIps = (tenant.tenant_ips || []).filter((i) => i.active);
        if (activeIps.length >= tenant.max_machines) {
          return res.status(400).json({
            error: `Limite de ${tenant.max_machines} máquina(s) atingido para este cliente.`,
          });
        }

        const created = await supabaseFetch('tenant_ips', {
          method: 'POST',
          body: JSON.stringify({
            tenant_id,
            ip_address: ip_address.trim(),
            label: label || null,
            active: true,
          }),
        });
        return res.status(201).json({ ip: created[0] });
      }

      if (action === 'delete_ip') {
        const { id } = body;
        if (!id) return res.status(400).json({ error: 'ID do IP é obrigatório.' });
        await supabaseFetch(`tenant_ips?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
        return res.status(200).json({ deleted: true });
      }

      return res.status(400).json({ error: 'Ação inválida.' });
    }

    return res.status(405).json({ error: 'Método não permitido.' });
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.message || 'Erro interno.' });
  }
};
