import crypto from 'node:crypto';

const deviceId = process.argv[2] || 'rht-dev-001';
const rawProductKey =
  process.argv[3] ||
  `RHT-${crypto.randomBytes(3).toString('hex').toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

const hash = crypto.createHash('sha256').update(rawProductKey, 'utf8').digest('hex');

console.log('=== RHT Device Provisioning Seed ===');
console.log(`Device ID   : ${deviceId}`);
console.log(`Product Key : ${rawProductKey}   <-- Save this for the user to claim the device!`);
console.log(`SHA-256 Hash: ${hash}`);
console.log('\nRun this SQL in Supabase SQL Editor:\n');
console.log(`INSERT INTO public.devices (device_id, product_key_hash, name)
VALUES ('${deviceId}', '${hash}', 'RHT Smart Controller')
ON CONFLICT (device_id) DO UPDATE SET product_key_hash = EXCLUDED.product_key_hash;

INSERT INTO public.device_states (device_id)
VALUES ('${deviceId}')
ON CONFLICT (device_id) DO NOTHING;

INSERT INTO public.device_channels (device_id, channel, label, is_motor)
VALUES
  ('${deviceId}', 1, 'Light', false),
  ('${deviceId}', 2, 'Fan', false),
  ('${deviceId}', 3, 'Water Motor', true),
  ('${deviceId}', 4, 'Socket', false)
ON CONFLICT (device_id, channel) DO NOTHING;`);
