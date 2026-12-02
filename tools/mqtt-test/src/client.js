import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mqtt from 'mqtt';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

/**
 * Load and validate MQTT configuration from tools/mqtt-test/.env.
 */
export function loadConfig() {
  const required = ['MQTT_URL', 'MQTT_USER', 'MQTT_PASS', 'DEVICE_ID'];
  const missing = required.filter((k) => !process.env[k] || !process.env[k].trim());
  if (missing.length > 0) {
    console.error(
      `Missing required env var(s): ${missing.join(', ')}.\n` +
      'Copy tools/mqtt-test/.env.example to tools/mqtt-test/.env and fill in your credentials.'
    );
    process.exit(1);
  }

  return {
    url: process.env.MQTT_URL.trim(),
    username: process.env.MQTT_USER.trim(),
    password: process.env.MQTT_PASS,
    deviceId: process.env.DEVICE_ID.trim(),
  };
}

/**
 * Build canonical Phase 1 MQTT topic names for a device.
 */
export function deviceTopics(deviceId) {
  const base = `rht/${deviceId}`;
  return {
    base,
    all: `${base}/#`,
    cmd: `${base}/cmd`,
    cfg: `${base}/cfg`,
    state: `${base}/state`,
    telemetry: `${base}/telemetry`,
    event: `${base}/event`,
    status: `${base}/status`,
  };
}

/**
 * Connect to the MQTT broker using a unique tester Client ID ("rht-tester-<random>").
 */
export function connectTester(cfg) {
  const suffix = crypto.randomBytes(4).toString('hex');
  const clientId = `rht-tester-${suffix}`;

  return new Promise((resolve, reject) => {
    const client = mqtt.connect(cfg.url, {
      clientId,
      username: cfg.username,
      password: cfg.password,
      clean: true,
      connectTimeout: 10000,
      reconnectPeriod: 3000,
    });

    const onError = (err) => {
      client.removeListener('connect', onConnect);
      client.end(true);
      reject(err);
    };

    const onConnect = () => {
      client.removeListener('error', onError);
      resolve({ client, clientId });
    };

    client.once('error', onError);
    client.once('connect', onConnect);
  });
}

/**
 * Publish a JSON payload with QoS 1 and retain=false (mandatory for cmd/cfg).
 */
export function publishCommand(client, topic, payload) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    client.publish(topic, body, { qos: 1, retain: false }, (err) => {
      if (err) {
        reject(err);
      } else {
        resolve(body);
      }
    });
  });
}
