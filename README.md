# SKYHELP — AI · 3D Drone Control Station

A real-time web Ground Control Station featuring a **zero-dependency WebGL 3D holographic terrain engine** (styled directly after the SKYHELP pitch slides), **strict SHA-256 passcode authentication**, **autonomous + manual drone flight**, and **SKYHELP AI Commander** fleet orchestration in English and Hinglish.

> **Transparency Note:**
> - **Flight Simulation vs Real Drones:** This browser app runs on its built-in `SimulationAdapter` (no physical drone connected). To connect real hardware (Pixhawk / ArduPilot / PX4 via MAVLink or MQTT), configure your WebSocket gateway under **Admin/Link**. Real flights in India require DGCA / Drone Rules 2021 compliance, Digital Sky registration, airspace permissions, and certified Remote Pilot Certificate holders.
> - **Client-Side Auth:** Passcodes are hashed with Web Crypto `SHA-256` inside the browser for demonstration. For production multi-user security, replace the demo directory with server-side authentication (e.g. Firebase Auth / OAuth + JWT).
> - **Resolution Scaling:** `HD`, `2K`, `4K`, and `8K` profiles render anti-aliased GLSL topographic contours supersampled cleanly up to your GPU's `MAX_RENDERBUFFER_SIZE` (and the `Save PNG` button exports a clamped high-resolution snapshot). Actual live display sharpness also depends on your screen's physical resolution.
> - **Local AI Engine:** **SKYHELP AI Commander** runs a deterministic local NLP + autonomous fleet heuristic orchestrator offline (no API key required; ready to swap in an LLM / computer-vision backend).

## Demo Credentials

- **Authorised Operator:** `OP-BR-042` / `skyhelp-op`
- **Admin (adds/revokes operators):** `ADMIN-01` / `skyhelp-admin`

*(Unauthenticated visitors stay in strictly read-only Viewer mode.)*

## What's Included

- **WebGL 3D Holographic Terrain (`terrain3d.js`)**
  - **Cyan Twin** theme (Slide 2): luminous cyan/cobalt/emerald wireframe topographic contour mesh with animated radar sweep.
  - **Bihar Relief** theme (Slide 5): glowing emerald-green extruded 3D relief slab bisected by a bright electric-cyan river with regional hub arcs.
  - Drag to orbit, scroll to zoom, toggle **3D Orbit / Top-Down**, switch **Patna / Gaya / Muzaffarpur**, pick **HD / 2K / 4K / 8K**, and export high-resolution PNG snapshots.
- **Strict Authentication & RBAC**
  - Every mutating action (`AUTO` / `MANUAL` / `RTH`, `Takeoff`, `Hover Hold`, `Land`, `Resume Patrol`, `Recharge`, waypoints, `Go-To`, `+ Test Hazard`, `Inspect`, `Verify`, `Dismiss`, `Pause`, `E-STOP`, and AI dispatch commands) requires valid authentication.
  - 3 failed logins trigger a 15-second cooldown; sessions auto-lock after 10 minutes of inactivity.
  - **Admin** users unlock the **Access Manager** to add or revoke operator accounts in session.
- **SKYHELP AI Commander**
  - Continuous **AI Autopilot Orchestrator** automatically dispatches specialized drones (`DRONE-2` Thermal & Fire, `DRONE-3` Env. Relay) to detected hazards and monitors battery reserves.
  - Understands English & Hinglish commands (`"sabhi drone ka status"`, `"fire ke paas drone bhejo"`, `"drone 1 manual karo"`, `"4k relief"`, `"8k mode"`, `"thermal camera"`, `"safety check"`, `"rth all"`, `"patrol all"`, `"e-stop"`).
- **Live Synthetic RGB / Thermal Camera & Manual Flight Controls**
  - Real-time drone-perspective camera canvas + dual virtual joysticks (`ALT/YAW`, `PITCH/ROLL`), `WASD` / Arrow keys, `Q/E` yaw, `R/F` altitude, `Space` hover hold, speed limit & gimbal sliders.

## Files

```text
SKYHELP/
├── index.html     # Full-viewport 3-pane GCS shell, AI drawer & auth modal
├── styles.css     # Midnight navy / cyan / emerald / amber dark-aerospace theme
├── terrain3d.js   # Zero-dependency WebGL 3D holographic terrain & PNG snapshot engine
├── script.js      # Flight physics, RBAC auth, AI Commander, camera HUD & WebSocket adapter
└── README.md
```

*(Earlier versions are preserved in git history: `0c73e20` pitch deck, `8fec04b` initial 2D/3D GCS.)*