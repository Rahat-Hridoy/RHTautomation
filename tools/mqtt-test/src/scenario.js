import { connectTester, deviceTopics, loadConfig, publishCommand } from './client.js';

const includeMotor = process.argv.includes('--include-motor');
const TIMEOUT_MS = 3000;
const STATUS_TIMEOUT_MS = 10000;

if (includeMotor) {
  console.warn(
    'WARNING: --include-motor is enabled (relay 3). ' +
    'Ensure relay 3 is connected ONLY to a safe low-voltage test load (e.g. LED/12V bulb), NEVER a real AC motor on a breadboard!'
  );
} else {
  console.log('Note: Skipping relay 3 (motor) by default. Pass --include-motor to include it.');
}

const cfg = loadConfig();
const topics = deviceTopics(cfg.deviceId);
const { client, clientId } = await connectTester(cfg);
console.log(`Connected as ${clientId} for device "${cfg.deviceId}"`);

let latestStatus = null;
let latestState = null;
const waiters = [];

function notifyWaiters() {
  for (let i = waiters.length - 1; i >= 0; i -= 1) {
    const w = waiters[i];
    if (w.predicate()) {
      clearTimeout(w.timer);
      waiters.splice(i, 1);
      w.resolve();
    }
  }
}

function waitFor(description, predicate, timeoutMs) {
  if (predicate()) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const entry = {
      predicate,
      resolve,
      timer: setTimeout(() => {
        const idx = waiters.indexOf(entry);
        if (idx !== -1) waiters.splice(idx, 1);
        reject(new Error(`Timed out after ${timeoutMs}ms waiting for: ${description}`));
      }, timeoutMs),
    };
    waiters.push(entry);
  });
}

client.on('message', (topic, message) => {
  const raw = message.toString('utf8').trim();
  if (topic === topics.status) {
    latestStatus = raw;
    notifyWaiters();
  } else if (topic === topics.state) {
    try {
      latestState = JSON.parse(raw);
      notifyWaiters();
    } catch {
      // Ignore non-JSON state messages
    }
  }
});

await new Promise((resolve, reject) => {
  client.subscribe([topics.status, topics.state], { qos: 1 }, (err) => {
    if (err) reject(err);
    else resolve();
  });
});

const results = [];
function record(name, passed, detail = '') {
  results.push({ name, passed, detail });
  const tag = passed ? 'PASS' : 'FAIL';
  console.log(`[${tag}] ${name}${detail ? ` - ${detail}` : ''}`);
}

try {
  // 1. Verify retained device status is "online"
  try {
    await waitFor(
      'device status == "online"',
      () => latestStatus === 'online',
      STATUS_TIMEOUT_MS
    );
    record('Device status online', true, `status="${latestStatus}"`);
  } catch (err) {
    record('Device status online', false, `${err.message} (last="${latestStatus}")`);
  }

  // 2. Test each relay channel 1..4 (skipping 3 unless --include-motor)
  for (let ch = 1; ch <= 4; ch += 1) {
    if (ch === 3 && !includeMotor) {
      results.push({ name: 'Relay 3 (motor)', passed: true, detail: 'SKIPPED (use --include-motor)' });
      console.log('[SKIP] Relay 3 (motor) - skipped by default (pass --include-motor to test)');
      continue;
    }

    const idx = ch - 1;
    // Test ON
    try {
      await publishCommand(client, topics.cmd, { v: 1, ch, on: true });
      await waitFor(
        `relay ${ch} == 1`,
        () => Array.isArray(latestState?.relays) && latestState.relays[idx] === 1,
        TIMEOUT_MS
      );
      record(`Relay ${ch} ON`, true);
    } catch (err) {
      record(`Relay ${ch} ON`, false, err.message);
    }

    // Test OFF
    try {
      await publishCommand(client, topics.cmd, { v: 1, ch, on: false });
      await waitFor(
        `relay ${ch} == 0`,
        () => Array.isArray(latestState?.relays) && latestState.relays[idx] === 0,
        TIMEOUT_MS
      );
      record(`Relay ${ch} OFF`, true);
    } catch (err) {
      record(`Relay ${ch} OFF`, false, err.message);
    }
  }
} finally {
  client.end();
}

const failures = results.filter((r) => !r.passed);
console.log('\n=== SCENARIO REPORT ===');
console.log(`Checks: ${results.length}, Failed: ${failures.length}`);
console.log(`Overall: ${failures.length === 0 ? 'PASS' : 'FAIL'}`);
process.exit(failures.length === 0 ? 0 : 1);
