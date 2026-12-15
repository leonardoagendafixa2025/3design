const { DEFAULT_SETTINGS, getSystemState } = require('./_supabase');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'public, s-maxage=20, stale-while-revalidate=120');

  try {
    const { settings } = await getSystemState();
    return res.status(200).json({
      ok: true,
      trial_days: settings.trial_days,
      trial_hours: settings.trial_hours,
      auto_trial_enabled: settings.auto_trial_enabled,
      maintenance_mode: settings.maintenance_mode,
      whatsapp_number: settings.whatsapp_number,
      pricing: settings.pricing,
      enterprise_label: settings.enterprise_label,
    });
  } catch {
    return res.status(200).json({
      ok: true,
      trial_days: DEFAULT_SETTINGS.trial_days,
      trial_hours: DEFAULT_SETTINGS.trial_hours,
      auto_trial_enabled: DEFAULT_SETTINGS.auto_trial_enabled,
      maintenance_mode: false,
      whatsapp_number: DEFAULT_SETTINGS.whatsapp_number,
      pricing: DEFAULT_SETTINGS.pricing,
      enterprise_label: DEFAULT_SETTINGS.enterprise_label,
    });
  }
};
