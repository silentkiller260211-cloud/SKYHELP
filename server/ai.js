'use strict';

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function summarizeLocalOps({ prompt, aircraft, incidents, missions, geofences, weather }) {
  const q = String(prompt || '').toLowerCase();
  const onlineCount = aircraft.length;
  const openIncidents = incidents.filter((i) => i.status === 'open' || i.status === 'dispatched');

  if (q.includes('weather') || q.includes('wind') || q.includes('mausam') || q.includes('go') || q.includes('fly')) {
    if (!weather || weather.wind_speed_ms == null) {
      return 'No live weather snapshot received yet. Pan the 3D globe or click Refresh Weather to query Open-Meteo atmospheric conditions.';
    }
    const gusts = Number(weather.wind_gusts_ms || weather.wind_speed_ms || 0);
    const rain = Number(weather.precipitation_mm || 0);
    let rating = 'NOMINAL (VFR)';
    if (gusts >= 14 || rain >= 2) rating = 'NO-GO (High wind/rain)';
    else if (gusts >= 9 || rain > 0.1) rating = 'CAUTION (Gusts/precip)';
    return `Flight Conditions: ${rating}. Temp ${weather.temperature_c}°C, Wind ${weather.wind_speed_ms} m/s (gusts ${gusts} m/s), Dir ${weather.wind_dir_deg}°, Humidity ${weather.humidity_pct}%, Precip ${rain} mm. Verify local DGCA Digital Sky airspace clearance before launch.`;
  }

  if (q.includes('incident') || q.includes('alert') || q.includes('fire') || q.includes('hazard') || q.includes('smoke')) {
    if (openIncidents.length === 0) {
      return 'No open incidents logged in the database. Operators can log verified field incidents from the Incidents panel or map coordinates.';
    }
    const lines = openIncidents.slice(0, 5).map(
      (i) => `#${i.id} [${i.severity.toUpperCase()}] ${i.title} (${i.category}) at ${Number(i.lat).toFixed(4)}, ${Number(i.lon).toFixed(4)} — ${i.status}`
    );
    return `Open Field Incidents (${openIncidents.length}):\n${lines.join('\n')}`;
  }

  if (q.includes('mission') || q.includes('distance') || q.includes('route') || q.includes('waypoint')) {
    if (missions.length === 0) {
      return 'No saved missions yet. Open Mission Planner, click real locations on the 3D globe to place waypoints, save to database, and export QGroundControl (.waypoints / .plan) or GeoJSON.';
    }
    const rows = missions.slice(0, 4).map((m) => {
      const wps = JSON.parse(m.waypoints_json || '[]');
      let km = 0;
      for (let i = 1; i < wps.length; i++) {
        km += haversineKm(wps[i - 1].lat, wps[i - 1].lon, wps[i].lat, wps[i].lon);
      }
      const mins = m.cruise_speed_ms > 0 ? ((km * 1000) / m.cruise_speed_ms / 60).toFixed(1) : '—';
      return `${m.name}: ${wps.length} WPs, ${km.toFixed(2)} km (~${mins} min @ ${m.cruise_speed_ms} m/s, ${m.default_alt_m}m AGL)`;
    });
    return `Saved Flight Missions (${missions.length}):\n${rows.join('\n')}`;
  }

  if (q.includes('nearest') && openIncidents.length > 0 && aircraft.length > 0) {
    const inc = openIncidents[0];
    const ranked = aircraft
      .map((a) => ({ id: a.id, km: haversineKm(a.lat, a.lon, inc.lat, inc.lon), batt: a.battery_pct }))
      .sort((x, y) => x.km - y.km);
    const best = ranked[0];
    return `Nearest live aircraft to incident #${inc.id} (${inc.title}) is ${best.id} at ${best.km.toFixed(2)} km (${best.batt != null ? `${Math.round(best.batt)}% battery` : 'battery N/A'}). Operator confirmation required before dispatch.`;
  }

  if (q.includes('dgca') || q.includes('rule') || q.includes('legal') || q.includes('airspace')) {
    return 'India Drone Rules 2021 Checklist: (1) Valid UIN & Digital Sky registration, (2) Green/Yellow/Red airspace permission check, (3) Remote Pilot Certificate holder supervising, (4) Visual line-of-sight or approved BVLOS waiver, (5) Active geofence & RTH failsafe verified.';
  }

  return [
    `SKYHELP Real-World Ops Summary:`,
    `• Connected Aircraft: ${onlineCount} ${onlineCount === 0 ? '(awaiting MAVLink/WebSocket or live device GPS uplink)' : `(${aircraft.map((a) => a.id).join(', ')})`}`,
    `• Open Incidents: ${openIncidents.length} | Saved Missions: ${missions.length} | Active Geofences: ${geofences.filter((g) => g.active).length}`,
    weather && weather.wind_speed_ms != null
      ? `• Local Weather: ${weather.temperature_c}°C, Wind ${weather.wind_speed_ms} m/s (gusts ${weather.wind_gusts_ms || weather.wind_speed_ms} m/s)`
      : `• Local Weather: Click Refresh Weather for live Open-Meteo telemetry.`,
    `Try asking: "weather go/no-go", "open incidents", "mission distances", or "dgca checklist".`
  ].join('\n');
}

async function runAiCommand(context) {
  const { prompt, aircraft, incidents, missions, geofences, weather } = context;
  const sysPrompt = `You are SKYHELP Operations Copilot for a real-world drone Ground Control Station in India.
Answer concisely and professionally. Never fabricate aircraft telemetry or sensor readings. Never authorise autonomous emergency dispatch without human operator review.
Live GCS state:
- Connected real aircraft (${aircraft.length}): ${JSON.stringify(aircraft)}
- Open incidents (${incidents.length}): ${JSON.stringify(incidents.slice(0, 10))}
- Saved missions (${missions.length}): ${JSON.stringify(missions.map((m) => ({ id: m.id, name: m.name, alt: m.default_alt_m, speed: m.cruise_speed_ms })))}
- Geofences (${geofences.length}): ${JSON.stringify(geofences.map((g) => ({ name: g.name, type: g.zone_type, maxAlt: g.max_alt_m })))}
- Current map weather: ${JSON.stringify(weather || null)}`;

  if (process.env.GEMINI_API_KEY) {
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sysPrompt }] },
        contents: [{ role: 'user', parts: [{ text: String(prompt) }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 420 }
      })
    });
    if (!resp.ok) throw new Error(`Gemini API HTTP ${resp.status}`);
    const data = await resp.json();
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response generated.';
    return { provider: `gemini:${model}`, reply };
  }

  if (process.env.OPENAI_API_KEY) {
    const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 420,
        messages: [
          { role: 'system', content: sysPrompt },
          { role: 'user', content: String(prompt) }
        ]
      })
    });
    if (!resp.ok) throw new Error(`OpenAI API HTTP ${resp.status}`);
    const data = await resp.json();
    const reply = data?.choices?.[0]?.message?.content || 'No response generated.';
    return { provider: `openai:${model}`, reply };
  }

  return {
    provider: 'local-ops',
    note: 'No LLM API key configured (set GEMINI_API_KEY or OPENAI_API_KEY in .env for generative AI planning).',
    reply: summarizeLocalOps(context)
  };
}

module.exports = { runAiCommand, haversineKm };
