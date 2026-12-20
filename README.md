# SKYHELP — Ground Control Station (GCS)

A real-time web Ground Control Station built to operate autonomous drones automatically and switch any unit to authorised **Manual Control Mode** with live flight telemetry, synthetic RGB/thermal vision, safety interlocks, and a WebSocket hardware-bridge hook.

> **Important Note (Simulation vs Real Drones):** Right now, this web app runs on its built-in **SimulationAdapter** in the browser with no physical drone attached. To control real physical hardware (e.g., Pixhawk / ArduPilot / PX4 via MAVLink or MQTT), connect a local WebSocket telemetry gateway under the **Hardware Link** tab. Real drone flights in India require DGCA / Drone Rules 2021 compliance, Digital Sky registration, airspace permissions, and qualified Remote Pilot Certificate holders.

## Key Capabilities

- **Autonomous Mode (`AUTO`)**
  - Multi-drone fleet (`DRONE-1` Mapping & RGB, `DRONE-2` Thermal & Fire, `DRONE-3` Env. Relay) automatically patrols sector waypoints across **Patna**, **Gaya**, and **Muzaffarpur**.
  - Distance-driven sensor fusion updates `TEMP`, `SMOKE`, `GAS`, `FLAME`, and `WATER` readings continuously as drones fly near active hazards.
  - Autonomous hazard detection flags new anomalies (`+ Test Hazard` tool lets you test detection live) and routes alerts for human review (`Inspect`, `Verify`, `Dismiss`).
  - Built-in safety interlocks: **Auto-RTH below 20% battery**, **Geofence boundary clamp**, and **Human review for hazard alerts**.
- **Manual Control Mode (`MANUAL`)**
  - Protected by the **Operator Verification** access gate (`Viewer` is read-only and blocked; `Authorised Operator` / `Admin` unlock single-operator control).
  - Dual touch/mouse virtual joysticks (**ALT/YAW** & **PITCH/ROLL**), **WASD / Arrow keys**, `Q/E` yaw, `R/F` altitude, `Space` hover hold, max speed limit slider, gimbal pitch slider, and quick altitude/hold buttons.
  - One-click `Takeoff`, `Hover Hold`, `Land`, `RTH`, `Resume Patrol`, and `E-STOP ALL`.
- **Interactive 2D Map / 3D Tilt Canvas & Live Synthetic Camera Feed**
  - Real-time `<canvas>` tactical map with `2D Map` / `3D Tilt` projection, zoom controls, click-to-fly **Go-To**, **+ Waypoint** mission builder, **+ Test Hazard** spawner, flight trails, scan footprints, and altitude drop lines.
  - Real-time `<canvas>` live drone camera view (**RGB** & **THERMAL** false-color infrared modes) dynamically rendered from the selected drone's position, altitude, heading, and gimbal pitch.
- **Audit Logging & Hardware Adapter**
  - Every command, mode switch, blocked `Viewer` request, hazard detection, and E-Stop is recorded in the **Log** tab and exportable as JSON.
  - The **Hardware Link** tab provides a clean WebSocket adapter configuration (`ws://localhost:8080/skyhelp-telemetry`) and JSON command protocol schema for plugging in a real MAVLink/MQTT gateway later.

## Files

```text
SKYHELP/
├── index.html   # Full-viewport 3-pane GCS interface & auth modal
├── styles.css   # Midnight navy / cyan / emerald / amber GCS styling
├── script.js    # Flight physics, 2D/3D map, RGB/thermal camera, RBAC & WebSocket adapter
└── README.md
```

*(The previous static pitch-deck version is preserved in git history at commit `0c73e20`.)*

## Running Locally

Open `index.html` in a modern browser, or serve the folder locally:

```bash
python3 -m http.server 8000
```