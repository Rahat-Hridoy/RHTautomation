const REQUIRED_ENV_VARS = [
  'MQTT_URL',
  'MQTT_USER',
  'MQTT_PASS',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
] as const;

export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const missing = REQUIRED_ENV_VARS.filter((key) => {
    const val = config[key];
    return typeof val !== 'string' || val.trim().length === 0;
  });

  if (missing.length > 0) {
    throw new Error(
      `Missing required backend environment variable(s): ${missing.join(', ')}. ` +
        'Copy backend/.env.example to backend/.env and fill in real credentials.',
    );
  }

  return config;
}
