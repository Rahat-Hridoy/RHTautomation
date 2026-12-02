#include "events.h"
#include <cstring>

namespace {
constexpr size_t EVENT_QUEUE_CAP = 8;
DeviceEvent queueBuf[EVENT_QUEUE_CAP];
size_t headIdx = 0;
size_t tailIdx = 0;
size_t count = 0;

void pushRaw(const DeviceEvent& ev) {
  if (count == EVENT_QUEUE_CAP) {
    // Drop the oldest event if offline buffer is full so newer alerts fit.
    headIdx = (headIdx + 1) % EVENT_QUEUE_CAP;
    --count;
  }
  queueBuf[tailIdx] = ev;
  tailIdx = (tailIdx + 1) % EVENT_QUEUE_CAP;
  ++count;
}
}  // namespace

void eventsInit() {
  headIdx = 0;
  tailIdx = 0;
  count = 0;
}

void eventsPushSimple(const char* type) {
  DeviceEvent ev{};
  strlcpy(ev.type, type ? type : "unknown", sizeof(ev.type));
  pushRaw(ev);
}

void eventsPushGas(const char* type, int gasValue) {
  DeviceEvent ev{};
  strlcpy(ev.type, type ? type : "unknown", sizeof(ev.type));
  ev.hasGas = true;
  ev.gas = gasValue;
  pushRaw(ev);
}

void eventsPushRejected(const char* reason) {
  DeviceEvent ev{};
  strlcpy(ev.type, "cmd_rejected", sizeof(ev.type));
  ev.hasReason = true;
  strlcpy(ev.reason, reason ? reason : "invalid", sizeof(ev.reason));
  pushRaw(ev);
}

bool eventsPop(DeviceEvent& out) {
  if (count == 0) {
    return false;
  }
  out = queueBuf[headIdx];
  headIdx = (headIdx + 1) % EVENT_QUEUE_CAP;
  --count;
  return true;
}
