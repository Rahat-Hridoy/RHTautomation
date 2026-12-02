import { connectTester, deviceTopics, loadConfig, publishCommand } from './client.js';

const [, , keyArg, valArg] = process.argv;

if (!keyArg || valArg === undefined) {
  console.error('Usage:');
  console.error('  npm run cfg -- gas_threshold <100-1000>');
  console.error('  npm run cfg -- gas_calibrate <true|false>');
  process.exit(1);
}

let payload;
if (keyArg === 'gas_threshold') {
  const threshold = Number.parseInt(valArg, 10);
  if (!Number.isInteger(threshold) || threshold < 100 || threshold > 1000) {
    console.error(`Invalid gas_threshold "${valArg}". Must be an integer 100..1000.`);
    process.exit(1);
  }
  payload = { v: 1, gas_threshold: threshold };
} else if (keyArg === 'gas_calibrate') {
  const normalized = valArg.trim().toLowerCase();
  if (normalized !== 'true' && normalized !== 'false') {
    console.error(`Invalid gas_calibrate "${valArg}". Use "true" or "false".`);
    process.exit(1);
  }
  payload = { v: 1, gas_calibrate: normalized === 'true' };
} else {
  console.error(`Unknown config key "${keyArg}". Supported: gas_threshold, gas_calibrate.`);
  process.exit(1);
}

const cfg = loadConfig();
const topics = deviceTopics(cfg.deviceId);
const { client, clientId } = await connectTester(cfg);

try {
  const body = await publishCommand(client, topics.cfg, payload);
  console.log(`[${clientId}] Published to ${topics.cfg}: ${body}`);
} finally {
  client.end();
}
