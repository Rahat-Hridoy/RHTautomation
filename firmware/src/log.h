#pragma once

#include <Arduino.h>

// Simple serial logging helpers at 115200 baud.
// All messages are prefixed with uptime in ms and log level.

#define LOG_LEVEL_ERROR 1
#define LOG_LEVEL_WARN  2
#define LOG_LEVEL_INFO  3
#define LOG_LEVEL_DEBUG 4

#ifndef CURRENT_LOG_LEVEL
#define CURRENT_LOG_LEVEL LOG_LEVEL_INFO
#endif

#define LOG_FMT(level, fmt, ...) \
  Serial.printf("[%lu][" level "] " fmt "\n", millis(), ##__VA_ARGS__)

#if CURRENT_LOG_LEVEL >= LOG_LEVEL_ERROR
  #define LOG_ERROR(fmt, ...) LOG_FMT("ERR", fmt, ##__VA_ARGS__)
#else
  #define LOG_ERROR(fmt, ...) ((void)0)
#endif

#if CURRENT_LOG_LEVEL >= LOG_LEVEL_WARN
  #define LOG_WARN(fmt, ...) LOG_FMT("WRN", fmt, ##__VA_ARGS__)
#else
  #define LOG_WARN(fmt, ...) ((void)0)
#endif

#if CURRENT_LOG_LEVEL >= LOG_LEVEL_INFO
  #define LOG_INFO(fmt, ...) LOG_FMT("INF", fmt, ##__VA_ARGS__)
#else
  #define LOG_INFO(fmt, ...) ((void)0)
#endif

#if CURRENT_LOG_LEVEL >= LOG_LEVEL_DEBUG
  #define LOG_DEBUG(fmt, ...) LOG_FMT("DBG", fmt, ##__VA_ARGS__)
#else
  #define LOG_DEBUG(fmt, ...) ((void)0)
#endif
