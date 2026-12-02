import { connectTester, deviceTopics, loadConfig, publishCommand } from './client.js';

const [, , secArg] = process.argv;

if (secArg === undefined) {
  console.error('Usage: npm run mute -- <seconds 0-1800>');
  process.exit(1);
}

const seconds = Number.parseInt(secArg, 10);
if (!Number.isInteger(seconds) || seconds < 0 || seconds > 1800) {
  console.error(`Invalid mute duration "${secArg}". Must be an integer 0..1800.`);
  process.exit(1);
}

const cfg = loadConfig();
const topics = deviceTopics(cfg.deviceId);
const { client, clientId } = await connectTester(cfg);

try {
  const body = await publishCommand(client, topics.cmd, { v: 1, mute_s: seconds });
  console.log(`[${clientId}] Published to ${topics.cmd}: ${body}`);
} finally {
  client.end();
}
