const { supabaseFetch } = require('./_supabase');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  try {
    // Leitura leve (1 linha, apenas id) para registrar atividade real no PostgREST/Postgres
    // e evitar pausa por inatividade de 7 dias no plano Free do Supabase.
    const rows = await supabaseFetch('tenants?select=id&limit=1', {
      method: 'GET',
      prefer: 'count=none',
    });

    return res.status(200).json({
      ok: true,
      alive: Array.isArray(rows),
      ts: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: 'keepalive_failed',
      ts: new Date().toISOString(),
    });
  }
};
