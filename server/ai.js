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

function buildLocalVoiceReply({ prompt, lang, aircraft, incidents, missions, maintenance, fleet, weather, selectedAircraftId }) {
  const q = String(prompt || '').toLowerCase();
  const hi = lang === 'hi-IN' || /kya|hai|kaun|batao|kitna|mausam|suno|karo|thik|wapas|bhejo|mera/.test(q);
  const openInc = incidents.filter((i) => i.status === 'open' || i.status === 'dispatched');
  const dueMaint = (maintenance || []).filter((m) => m.status === 'due_soon');
  const sel = selectedAircraftId ? aircraft.find((a) => a.id === selectedAircraftId) : aircraft[0];

  if (/arm|takeoff|land|rtl|estop|e-stop|disarm|udao|utaro/.test(q)) {
    return hi
      ? 'Suraksha ke liye voice command se seedha flight action trigger nahi hota. Kripya authenticated Drone Inspector panel mein button se confirm karein.'
      : 'For flight safety, voice commands never trigger arm, takeoff, land, RTL, or e-stop directly. Please confirm the action using the authenticated Drone Inspector controls.';
  }

  if (/weather|wind|mausam|hawa|barish|rain|fly|go/.test(q)) {
    if (!weather || weather.wind_speed_ms == null) {
      return hi ? 'Abhi live weather data load nahi hua hai. Kripya Weather tab mein Refresh dabaiye.' : 'Live weather data is not loaded yet. Please refresh the Weather panel.';
    }
    const gusts = Number(weather.wind_gusts_ms || weather.wind_speed_ms || 0);
    const rain = Number(weather.precipitation_mm || 0);
    const go = gusts >= 14 || rain >= 2 ? (hi ? 'NO-GO' : 'no-go') : gusts >= 9 || rain > 0.1 ? (hi ? 'CAUTION' : 'caution') : (hi ? 'VFR nominal, udane ke liye sahi' : 'nominal VFR conditions');
    return hi
      ? `Abhi ka mausam: temperature ${weather.temperature_c} degree, hawa ${weather.wind_speed_ms} meter per second, gusts ${gusts}. Status: ${go}. Flight se pehle Digital Sky clearance zaroor check karein.`
      : `Current conditions at map center: ${weather.temperature_c} degrees Celsius, wind ${weather.wind_speed_ms} meters per second with gusts to ${gusts}, precipitation ${rain} millimeters. Flight status is ${go}. Verify Digital Sky airspace before launch.`;
  }

  if (/inspect|drone|telemetry|battery|altitude|speed|height|gps/.test(q)) {
    if (!sel) {
      return hi
        ? `Abhi koi real drone online nahi hai. Registered drones: ${(fleet || []).length}. Telemetry ke liye MAVLink bridge ya Share GPS chalu karein.`
        : `No live aircraft is currently connected. You have ${(fleet || []).length} aircraft registered. Connect your MAVLink bridge or use Share GPS to inspect live telemetry.`;
    }
    const alt = Math.round(sel.alt_agl || sel.alt_msl || 0);
    const batt = sel.battery_pct == null ? (hi ? 'available nahi' : 'unavailable') : `${Math.round(sel.battery_pct)} percent`;
    return hi
      ? `${sel.id} mode ${sel.mode}, altitude ${alt} meter, speed ${sel.speed_ms.toFixed(1)} meter per second, battery ${batt}.`
      : `${sel.id} is in ${sel.mode} mode at ${alt} meters altitude, speed ${sel.speed_ms.toFixed(1)} meters per second, battery ${batt}.`;
  }

  if (/maint|service|repair|rotor|camera|check/.test(q)) {
    if (!dueMaint.length) {
      return hi
        ? `Abhi koi maintenance due soon nahi hai. Total logged tasks: ${(maintenance || []).length}.`
        : `No maintenance tasks are marked due soon. Total logged maintenance records: ${(maintenance || []).length}.`;
    }
    return hi
      ? `${dueMaint.length} maintenance item due soon hain: ${dueMaint.map((m) => `${m.aircraft_id} ${m.task}`).join(', ')}.`
      : `${dueMaint.length} maintenance items are due soon: ${dueMaint.map((m) => `${m.aircraft_id} ${m.task}`).join(', ')}.`;
  }

  if (/incident|alert|fire|smoke|flood|aag|dhua/.test(q)) {
    if (!openInc.length) {
      return hi ? 'Abhi database mein koi open incident nahi hai.' : 'There are no open incidents recorded in the database.';
    }
    const top = openInc[0];
    return hi
      ? `Total ${openInc.length} open incidents hain. Latest: ${top.title}, severity ${top.severity}, category ${top.category}.`
      : `There are ${openInc.length} open incidents. Latest is ${top.title}, severity ${top.severity}, category ${top.category}.`;
  }

  if (/mission|route|plan|waypoint/.test(q)) {
    if (!missions.length) {
      return hi ? 'Abhi koi mission saved nahi hai. Mission tab se map par click karke waypoints bana sakte hain.' : 'No missions are saved yet. Open the Mission tab to plot real waypoints on the 3D globe.';
    }
    return hi
      ? `Aapke paas ${missions.length} saved missions hain. Latest mission: ${missions[0].name}.`
      : `You have ${missions.length} saved missions. Latest mission is ${missions[0].name}.`;
  }

  return hi
    ? `SKYHELP Voice Assistant tayyar hai. Online aircraft: ${aircraft.length}, registered fleet: ${(fleet || []).length}, open incidents: ${openInc.length}, due maintenance: ${dueMaint.length}. Aap mausam, drone inspection, incidents, maintenance, ya missions pooch sakte hain.`
    : `SKYHELP Voice Assistant ready. Online aircraft: ${aircraft.length}, registered fleet: ${(fleet || []).length}, open incidents: ${openInc.length}, due maintenance: ${dueMaint.length}. Ask me about weather, drone telemetry, incidents, maintenance, or saved missions.`;
}

async function runVoiceAssistant(context) {
  const { prompt, lang, aircraft, incidents, missions, maintenance, fleet, weather, selectedAircraftId } = context;
  const speakLang = lang === 'hi-IN' ? 'Hinglish / simple Hindi in Latin script' : 'clear concise English';
  const sysPrompt = `You are SKYHELP Audio Voice Assistant for a real-world drone Ground Control Station.
Respond in 1 to 3 short spoken-friendly sentences in ${speakLang}. Do not use markdown, bullet lists, or code blocks. Never fabricate telemetry or execute flight commands without human UI confirmation.
Live context:
- Selected aircraft: ${selectedAircraftId || 'none'}
- Live aircraft (${aircraft.length}): ${JSON.stringify(aircraft)}
- Fleet registry (${(fleet || []).length}): ${JSON.stringify((fleet || []).slice(0, 12))}
- Due maintenance: ${JSON.stringify((maintenance || []).filter((m) => m.status !== 'completed').slice(0, 8))}
- Open incidents: ${JSON.stringify(incidents.slice(0, 8))}
- Saved missions: ${JSON.stringify(missions.slice(0, 6).map((m) => m.name))}
- Weather: ${JSON.stringify(weather || null)}`;

  if (process.env.GEMINI_API_KEY) {
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sysPrompt }] },
        contents: [{ role: 'user', parts: [{ text: String(prompt) }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 200 }
      })
    });
    if (!resp.ok) throw new Error(`Gemini API HTTP ${resp.status}`);
    const data = await resp.json();
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response generated.';
    return { provider: `gemini:${model}`, reply: reply.replace(/[*_`#]/g, '') };
  }

  if (process.env.OPENAI_API_KEY) {
    const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model, temperature: 0.3, max_tokens: 200,
        messages: [{ role: 'system', content: sysPrompt }, { role: 'user', content: String(prompt) }]
      })
    });
    if (!resp.ok) throw new Error(`OpenAI API HTTP ${resp.status}`);
    const data = await resp.json();
    const reply = data?.choices?.[0]?.message?.content || 'No response generated.';
    return { provider: `openai:${model}`, reply: reply.replace(/[*_`#]/g, '') };
  }

  return {
    provider: 'local-voice',
    reply: buildLocalVoiceReply(context)
  };
}

module.exports = { runAiCommand, runVoiceAssistant, haversineKm };
