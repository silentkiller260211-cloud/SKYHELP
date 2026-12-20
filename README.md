# SKYHELP — AI · 3D Drone Control Station

A real-time web Ground Control Station powered by your **exact presentation PDF 3D artwork** inside a **WebGL 3D holographic viewport**, **strict SHA-256 passcode authentication**, **autonomous + manual drone flight**, and **SKYHELP AI Commander** fleet orchestration in English and Hinglish.

> **Transparency Note:**
> - **Flight Simulation vs Real Drones:** This browser app runs on its built-in `SimulationAdapter` (no physical drone connected). To connect real hardware (Pixhawk / ArduPilot / PX4 via MAVLink or MQTT), configure your WebSocket gateway under **Admin/Link**. Real flights in India require DGCA / Drone Rules 2021 compliance, Digital Sky registration, airspace permissions, and certified Remote Pilot Certificate holders.
> - **Client-Side Auth:** Passcodes are hashed with Web Crypto `SHA-256` inside the browser for demonstration. For production multi-user security, replace the demo directory with server-side authentication (e.g. Firebase Auth / OAuth + JWT).
> - **Resolution Scaling:** `HD`, `2K`, `4K`, and `8K` profiles apply GLSL unsharp-mask clarity sharpening and supersampled WebGL rendering clamped safely to your GPU's `MAX_RENDERBUFFER_SIZE` (`Save PNG` exports a high-res snapshot). Actual sharpness on screen also depends on your display resolution and source texture dimensions (`1176×661` and `1680×944` extracted directly from the PDF).
> - **Local AI Engine:** **SKYHELP AI Commander** runs a deterministic local NLP + autonomous fleet heuristic orchestrator offline (no API key required; ready to swap in an LLM / computer-vision backend).

## Demo Credentials

- **Authorised Operator:** `OP-BR-042` / `skyhelp-op`
- **Admin (adds/revokes operators):** `ADMIN-01` / `skyhelp-admin`

*(Unauthenticated visitors stay in strictly read-only Viewer mode.)*

## What's Included

- **WebGL 3D Holographic Viewport (`terrain3d.js`) — Exact PDF Artwork**
  - **Cyan Twin** (`assets/map-cyan-twin.jpg`): river valley & cyan/emerald topographic contour 3D render.
  - **Bihar Relief** (`assets/map-bihar-relief.jpg`): extruded emerald-green Bihar relief map with glowing blue river.
  - **Agri Mesh** (`assets/map-agri-mesh.jpg`): twilight agricultural fields with solar-powered wireless relay mesh poles.
  - Interactive 3D perspective drag-to-orbit, scroll zoom, **`3D Orbit` / `Top-Down`**, **`HD` / `2K` / `4K` / `8K`**, GLSL unsharp clarity sharpening, animated radar sweep, shimmering glow, and **`Save PNG`** snapshot export.
- **Live Synthetic Drone Camera Feed (`RGB` / `THERMAL`)**
  - Uses your exact aerial flooded village & fire/smoke plume image (`assets/camera-village.jpg`), dynamically panned/zoomed/tilted by the selected drone's position, altitude, and gimbal angle, with false-color thermal infrared hotspot rendering.
- **Strict Authentication & RBAC**
  - Every mutating action (`AUTO` / `MANUAL` / `RTH`, `Takeoff`, `Hover Hold`, `Land`, `Resume Patrol`, `Recharge`, waypoints, `Go-To`, `+ Test Hazard`, `Inspect`, `Verify`, `Dismiss`, `Pause`, `E-STOP`, and AI dispatch commands) requires valid authentication.
  - Auth modal features your exact hovering matte-black quadcopter (`assets/drone-hero.jpg`).
  - 3 failed logins trigger a 15-second cooldown; sessions auto-lock after 10 minutes of inactivity. **Admin** unlocks the **Access Manager** to add/revoke operators in session.
- **SKYHELP AI Commander**
  - Continuous **AI Autopilot Orchestrator** dispatches specialized drones (`DRONE-2` Thermal & Fire, `DRONE-3` Env. Relay) to detected hazards and monitors battery reserves.
  - Understands English & Hinglish commands (`"sabhi drone ka status"`, `"fire ke paas drone bhejo"`, `"drone 1 manual karo"`, `"agri mesh"`, `"4k relief"`, `"8k mode"`, `"thermal camera"`, `"safety check"`, `"rth all"`, `"patrol all"`, `"e-stop"`).

## Files

```text
SKYHELP/
├── index.html
├── styles.css
├── terrain3d.js
├── script.js
├── README.md
└── assets/
    ├── map-cyan-twin.jpg
    ├── map-bihar-relief.jpg
    ├── map-agri-mesh.jpg
    ├── camera-village.jpg
    └── drone-hero.jpg
```

*(Earlier versions are preserved in git history: `0c73e20` pitch deck, `8fec04b` initial 2D/3D GCS, `374919c` procedural WebGL 3D + Auth + AI.)*