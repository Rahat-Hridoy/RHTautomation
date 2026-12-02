import { connectTester, deviceTopics, loadConfig, publishCommand } from './client.js';

const [, , chArg, stateArg] = process.argv;

if (!chArg || !stateArg) {
  console.error('Usage: npm run relay -- <ch 1-4> <on|off>');
  process.exit(1);
}

const ch = Number.parseInt(chArg, 10);
if (!Number.isInteger(ch) || ch < 1 || ch > 4) {
  console.error(`Invalid channel "${chArg}". Must be an integer 1..4.`);
  process.exit(1);
}

const normalized = stateArg.trim().toLowerCase();
let on;
if (['on', 'true', '1'].includes(normalized)) {
  on = true;
} else if (['off', 'false', '0'].includes(normalized)) {
  on = false;
} else {
  console.error(`Invalid state "${stateArg}". Use "on" or "off".`);
  process.exit(1);
}

const cfg = loadConfig();
const topics = deviceTopics(cfg.deviceId);
const { client, clientId } = await connectTester(cfg);

try {
  const body = await publishCommand(client, topics.cmd, { v: 1, ch, on });
  console.log(`[${clientId}] Published to ${topics.cmd}: ${body}`);
} finally {
  client.end();
}
