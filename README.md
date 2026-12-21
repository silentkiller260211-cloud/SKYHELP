# SKYHELP — Real-World 3D Drone Ground Control Station

A full-stack, real-world **3D World Globe Ground Control Station** built with **MapLibre GL JS v6**, **real DEM 3D elevation**, **satellite imagery**, **3D extruded buildings**, a **Node.js 22 + SQLite backend**, **server-side RBAC authentication**, a **WebSocket MAVLink telemetry/command gateway**, **QGroundControl mission planning**, **live atmospheric weather**, and a **real AI Operations Copilot**.

No simulated drones or static picture maps are shown by default — when no physical aircraft is connected, SKYHELP honestly reports `0 AIRCRAFT ONLINE` and awaits a real telemetry uplink or live browser GPS stream.

## Architecture

- **Real 3D World Globe & Terrain (`public/app.js`, bundled `public/vendor/maplibre-gl.*`)**
  - **Satellite 3D:** Esri World Imagery + AWS Terrarium global 3D DEM terrain (`1.5x` / `2.5x` exaggeration or flat).
  - **Dark Tactical:** OpenFreeMap Dark vector tiles + real 3D terrain.
  - **3D Buildings:** OpenFreeMap Liberty vector tiles + extruded OpenStreetMap 3D buildings + real 3D terrain.
  - **Globe / Flat** projection toggle, `World / India / Patna / Gaya / Himalayas` jumps, and **Nominatim** place/coordinate search (supports pasting `lat, lon`).
- **Real Server-Side Auth & Admin User System (`server/auth.js`, `server/db.js`)**
  - Persistent **SQLite** database (`node:sqlite` in `data/skyhelp.db`, gitignored).
  - **Zero hardcoded passwords.** On first launch, click **Setup Admin** to create your protected Admin account (salted `crypto.scryptSync` + `HttpOnly; SameSite=Lax` sessions + IP login rate-limiting).
  - **Roles:** `admin` (user CRUD, hardware device tokens, lock overrides), `operator` (missions, incidents, telemetry GPS share, aircraft lock & commands), `viewer` (read-only).
  - Immutable append-only **`audit_logs`** table recording logins, user/token edits, missions, incidents, locks, commands, and AI queries.
- **Real Hardware Telemetry & MAVLink Bridge (`server/index.js`, `bridge/mavlink_bridge.py`)**
  - Authenticated `/ws/telemetry` WebSocket endpoint accepts real telemetry using Admin-issued **`sk_drone_...`** device tokens (SHA-256 hashed in SQLite).
  - Included Python bridge (`bridge/mavlink_bridge.py`) connects Pixhawk / ArduPilot / PX4 controllers via serial or UDP MAVLink.
  - Authenticated operators can also click **Share GPS** in the top bar to stream real device coordinates (`navigator.geolocation`) directly onto the 3D globe.
- **Mission Planner & Field Incidents**
  - Click real coordinates on the 3D globe to build flight plans with real Haversine distance (km) and estimated time.
  - Save missions to SQLite and export **QGroundControl / Mission Planner `.waypoints` (`QGC WPL 110`)**, **`.plan`**, or **`.geojson`**.
  - Log, verify, and resolve persistent field incidents on real GPS coordinates.
- **Live Weather & Two AI Assistants (`server/ai.js`)**
  - Real-time **Open-Meteo** weather proxy (`/api/weather`) computing `VFR NOMINAL / CAUTION / NO-GO` flight status from actual wind gusts and precipitation.
  - **Ops AI** (`/api/ai/command`): technical queries on weather, incidents, mission distances, and DGCA compliance (uses `GEMINI_API_KEY` or `OPENAI_API_KEY` when set in `.env`, or real SQLite/weather local fallback).
  - **Audio AI Voice Assistant** (`/api/ai/assistant`, **Voice AI** button): second dedicated AI chat using browser **Web Speech API** (`SpeechRecognition` + `speechSynthesis`) supporting **Hinglish/Hindi (`hi-IN`)** and **English (`en-IN`)**, auto-speak toggle, and strict flight-safety refusal (voice never triggers `ARM`, `TAKEOFF`, `LAND`, `RTL`, or `E-STOP` without UI confirmation).
- **Fleet Hub, Drone Manual Inspector & Team Comms**
  - **Fleet Hub** (3×3 dark grid inspired by UAV fleet consoles): real SQLite aircraft inventory (`fleet_registry`), maintenance tracker (`maintenance_items`), B+C Alert Centre (live weather + incidents + low battery + due maintenance), command logs, and performance metrics.
  - **Inspector**: per-aircraft diagnostics with live progress gauges, heading & live wind vector **SVG compass**, **real Open-Meteo terrain elevation profile** (`/api/elevation`, meters MSL), and precision authenticated manual flight commands (`LOCK`, `ARM`, `DISARM`, `TAKEOFF`, `HOLD`, `RTL`, `LAND`, `GOTO`, `E-STOP`).
  - **Comms**: real-time WebSocket + SQLite team messaging channel (`#ops`) for signed-in operators and admins.

## Quick Start

```bash
npm install
cp .env.example .env   # Optional: set GEMINI_API_KEY or OPENAI_API_KEY
npm start
```

Open `http://localhost:3000`, click **Setup Admin**, and create your real Admin account.

### Connect a Real MAVLink Drone (Pixhawk / ArduPilot / PX4 / SITL)

1. Sign in as **Admin**, open the **Admin** tab, and issue a **Hardware Bridge Token** for your aircraft ID (e.g. `DRONE-1`).
2. Install bridge dependencies and run:

```bash
pip install -r bridge/requirements.txt
export SKYHELP_WS_URL="ws://<server-host>:3000/ws/telemetry"
export SKYHELP_DEVICE_TOKEN="sk_drone_..."
export MAVLINK_CONN="/dev/ttyACM0"   # or udp:127.0.0.1:14550
export AIRCRAFT_ID="DRONE-1"
python3 bridge/mavlink_bridge.py
```

## Regulatory & Safety Notice

Real drone operations in India require compliance with **Drone Rules 2021**, **DGCA / Digital Sky** registration and airspace permissions, qualified Remote Pilot Certificate holders, and active hardware failsafes. Set `COOKIE_SECURE=true` and deploy behind HTTPS in production.

*(Previous prototypes remain available in git history: `0c73e20` pitch deck, `8fec04b` initial simulation GCS, `374919c` procedural WebGL, `8078624` PDF texture prototype.)*