# SKYHELP

**Intelligent Assistance Through AI, Drones and 3D Technology**

> **Concept Prototype · Not Yet Operational:** SKYHELP is a student-led innovation concept and software prototype. All dashboard metrics, GPS coordinates, live camera feeds, alerts, and 30-drone fleet figures represent simulated or conceptual planning data. Real drone operations require qualified operators, DGCA / Drone Rules 2021 compliance, legal permissions, and safety assessments.

## What's Inside

Built with pure HTML, Vanilla CSS, and Vanilla JavaScript (zero build step) following the midnight-navy (`#050b1f`), electric-cyan (`#19e3ff`), and emerald-green (`#2ee59d`) visual system of the SKYHELP pitch presentation:

- **Hero Cover** — Full-bleed dark aerospace quadcopter showcase with overview metadata and quick navigation to the interactive demo or Pitch Mode.
- **01 · Problem Identification** — Asymmetric split section with connected vertical timeline bullets that highlight pinned callouts (`Possible smoke signal` and `Remote village · exact location unclear`) on the aerial twilight village scene.
- **02 · Proposed Solution – SKYHELP** — Interactive 6-step pipeline (`Data Collection` → `GPS Location` → `3D Map` → `AI Analysis` → `Alert` → `Human Verification`), interactive monitoring dashboard (`Live 3D map`, `Drones`, `Sensors`, `Alerts`, `Reports`), Bihar sector switcher (`Patna`, `Gaya`, `Muzaffarpur`), clickable `DRONE-1/2/3` telemetry popovers, working hazard verification/dismiss/reset flow, client-side JSON report export, Core Technologies grid, and simulated Live Feed panel.
- **03 · What Makes SKYHELP Unique?** — Five core capabilities timeline alongside the `Automatic Mode` vs `Manual Control Mode` comparison and an interactive simulated Operator Authorisation Gate modal (enforcing read-only blocking for `Viewer` and audit-logging handovers).
- **04 · Potential Impact & Beneficiaries** — Rural mesh-network farmland visual, 3×2 beneficiary grid, and 3×2 app feature pills.
- **05 · Feasibility & Future Scope** — Stage 1 & Stage 2 roadmap timeline, interactive 5-hub conceptual Bihar 3D network map, and interactive proportional stacked bar chart for the conceptual **30-drone long-term vision** (`12` Mapping & Monitoring, `6` Fire & Emergency Monitoring, `6` Agricultural Monitoring, `3` Future Medical & Logistics Pilot Concepts, `3` Training & Backup).
- **06 · Technical Blueprint & Responsible Innovation** — Tabbed summary covering the planned software stack (`Cesium + Unity + Unreal later`, `Python/OpenCV`, `Flutter`, `Firebase`, `MQTT`, offline caching), prototype cost estimate tiers (INR), safety & compliance (`Drone Rules 2021`, human-in-the-loop AI, RBAC), and student-founder journey (`Bihar Start-Up Policy 2022` context).
- **Interactive Pitch Mode** — Fullscreen 6-slide presentation overlay navigable with `←`, `→`, and `Esc`.

## Project Structure

```text
SKYHELP/
├── index.html
├── styles.css
├── script.js
├── README.md
└── assets/
    ├── hero-drone.jpg
    ├── problem-village.jpg
    ├── bihar-3d-map.jpg
    ├── unique-drone.jpg
    ├── impact-agriculture.jpg
    └── bihar-network-map.jpg
```

## Running Locally

Open `index.html` directly in any modern browser, or serve the directory locally:

```bash
python3 -m http.server 8000
```