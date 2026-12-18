# RHT Automation — Phase 2: Supabase ও NestJS Backend সেটআপ ও API গাইড

Phase 2-এর আর্কিটেকচার:
`ESP8266 Device <-> EMQX Cloud (TLS 8883) <-> NestJS Backend <-> Supabase (Postgres + Auth + Realtime) <-> Expo Push / Mobile App`

---

## ১. Supabase সেটআপ (ধাপে ধাপে)

1. **প্রজেক্ট তৈরি:**
   - [Supabase Dashboard](https://supabase.com/dashboard)-এ লগ-ইন করে **New Project** ক্লিক করুন (নাম দিন `rht-automation`, কাছাকাছি Region যেমন Singapore সিলেক্ট করুন, একটি শক্ত Database Password সেভ করে রাখুন)।
2. **SQL টেবিল ও RLS পলিসি রান করা:**
   - বাম পাশের মেনু থেকে **SQL Editor -> New query** খুলুন।
   - প্রথমে [001_initial_schema.sql](../supabase/migrations/001_initial_schema.sql)-এর পুরো SQL কপি করে **Run** দিন।
   - এরপর নতুন query খুলে [002_rls_and_realtime.sql](../supabase/migrations/002_rls_and_realtime.sql)-এর পুরো SQL কপি করে **Run** দিন।
3. **আপনার প্রথম ডিভাইস (`rht-dev-001`) প্রোভিজন করা:**
   - পিসিতে নিচের কমান্ডটি চালিয়ে একটি র‍্যান্ডম Product Key ও তার নিরাপদ SQL তৈরি করুন:
     ```powershell
     cd h:\RHTautomation\backend
     npm run seed:sql -- rht-dev-001
     ```
   - টার্মিনালে প্রিন্ট হওয়া `Product Key` (যেমন `RHT-XXXXXX-YYYYYY`) নোট করে রাখুন এবং নিচের SQL অংশটুকু Supabase **SQL Editor**-এ Run করুন।
4. **API Keys কপি করা:**
   - Supabase Dashboard -> **Project Settings -> API** থেকে:
     - **Project URL** (`SUPABASE_URL`)
     - **`service_role` secret key** (`SUPABASE_SERVICE_ROLE_KEY` — এটি **শুধু `backend/.env`-এ থাকবে, মোবাইল অ্যাপে কখনোই দেবেন না!**)

---

## ২. NestJS Backend চালানো (`backend/`)

1. `.env` তৈরি করুন:
   ```powershell
   cd h:\RHTautomation\backend
   Copy-Item .env.example .env
   ```
2. `backend/.env`-এ EMQX (`MQTT_URL`, `MQTT_USER`, `MQTT_PASS`) এবং Supabase (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) তথ্য বসান।
3. ডেভেলপমেন্ট মোডে চালু করুন:
   ```powershell
   npm run start:dev
   ```
   টার্মিনালে `MQTT bridge connected` ও `RHT Automation backend listening on http://localhost:3000/api` দেখাবে।

---

## ৩. REST API রেফারেন্স (`/api`)

`GET /api/health` ছাড়া সব এন্ডপয়েন্টে Supabase User JWT দরকার:  
`Authorization: Bearer <SUPABASE_ACCESS_TOKEN>`

| Method | Endpoint | Body / Query | কাজ |
|---|---|---|---|
| `GET` | `/api/health` | — | সার্ভার ও MQTT ব্রিজ স্ট্যাটাস (`{ ok, mqttConnected }`) |
| `POST` | `/api/devices/claim` | `{"deviceId","productKey","name?"}` | Product Key যাচাই করে ডিভাইসের মালিকানা নেওয়া |
| `POST` | `/api/devices/:deviceId/unclaim` | — | ডিভাইসের মালিকানা ছাড়া |
| `GET` | `/api/devices` | — | ইউজারের সব ডিভাইস + সর্বশেষ state + ৪টি চ্যানেলের নাম |
| `GET` | `/api/devices/:deviceId` | — | একটি ডিভাইসের বিস্তারিত |
| `PATCH` | `/api/devices/:deviceId` | `{"name"}` | ডিভাইসের নাম পরিবর্তন |
| `PATCH` | `/api/devices/:deviceId/channels/:channel` | `{"label"}` | ১–৪ চ্যানেলের নাম পরিবর্তন (যেমন `Light`, `Fan`) |
| `POST` | `/api/devices/:deviceId/cmd` | `{"ch":1,"on":true}` অথবা `{"mute_s":600}` | MQTT `cmd` টপিকে কমান্ড পাঠানো (non-retained) |
| `POST` | `/api/devices/:deviceId/cfg` | `{"gas_threshold":800}` / `{"gas_calibrate":true}` | MQTT `cfg` টপিকে কনফিগ পাঠানো |
| `GET` | `/api/devices/:deviceId/events` | `?limit=50` | নিরাপত্তা ও বুট ইভেন্টের হিস্ট্রি |
| `GET` | `/api/devices/:deviceId/telemetry` | `?limit=50` | গ্যাস, RSSI, আপটাইম ও হিপ হিস্ট্রি |
| `POST` | `/api/push/register` | `{"token","platform"}` | Expo Push Token রেজিস্টার (`gas_alert` ও মোটর অ্যালার্টের জন্য) |
| `DELETE` | `/api/push/unregister` | `{"token"}` | Push Token মুছে ফেলা |
