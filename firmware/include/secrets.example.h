#pragma once

// Copy this file to firmware/include/secrets.h and fill in your real values.
// NEVER commit firmware/include/secrets.h to version control.

#define WIFI_SSID  "Cloud Network"
#define WIFI_PASS  "073566JR"

// HiveMQ Cloud (or other TLS MQTT broker) settings
#define MQTT_HOST  "your-cluster.s1.eu.hivemq.cloud"
#define MQTT_PORT  8883
#define MQTT_USER  "your_mqtt_username"
#define MQTT_PASS  "your_mqtt_password"

// Unique device identifier used in MQTT Client ID ("rht-<DEVICE_ID>")
// and base topic ("rht/<DEVICE_ID>/...").
#define DEVICE_ID  "rht-dev-001"
