import { connectTester, deviceTopics, loadConfig } from './client.js';

const cfg = loadConfig();
const topics = deviceTopics(cfg.deviceId);

const { client, clientId } = await connectTester(cfg);
console.log(`[${new Date().toISOString()}] Connected as ${clientId}`);
console.log(`Subscribing to ${topics.all} ... (Ctrl+C to stop)`);

client.subscribe(topics.all, { qos: 1 }, (err) => {
  if (err) {
    console.error('Subscribe failed:', err.message);
    process.exit(1);
  }
});

client.on('message', (topic, message, packet) => {
  const ts = new Date().toISOString();
  const raw = message.toString('utf8');
  const retainTag = packet.retain ? ' [RETAINED]' : '';

  let formatted = raw;
  try {
    const parsed = JSON.parse(raw);
    formatted = JSON.stringify(parsed, null, 2);
  } catch {
    // Plain-text payload (e.g., status "online" / "offline")
  }

  console.log(`\n[${ts}] ${topic}${retainTag}`);
  console.log(formatted);
});

client.on('error', (err) => {
  console.error(`[${new Date().toISOString()}] MQTT error:`, err.message);
});

process.on('SIGINT', () => {
  console.log('\nDisconnecting...');
  client.end(false, () => process.exit(0));
});
