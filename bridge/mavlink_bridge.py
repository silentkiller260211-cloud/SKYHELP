#!/usr/bin/env python3
"""
SKYHELP MAVLink Hardware Bridge
Connects a real Pixhawk / ArduPilot / PX4 flight controller (serial or UDP)
to the SKYHELP GCS WebSocket telemetry & command gateway (/ws/telemetry).

Usage:
  export SKYHELP_WS_URL="ws://localhost:3000/ws/telemetry"
  export SKYHELP_DEVICE_TOKEN="sk_drone_..."
  export MAVLINK_CONN="udp:127.0.0.1:14550"   # or /dev/ttyACM0
  python3 bridge/mavlink_bridge.py
"""
import asyncio
import json
import os
import time
from pymavlink import mavutil
import websockets

WS_URL = os.environ["SKYHELP_WS_URL"]
TOKEN = os.environ["SKYHELP_DEVICE_TOKEN"]
MAVLINK_CONN = os.environ.get("MAVLINK_CONN", "udp:127.0.0.1:14550")
AIRCRAFT_ID = os.environ.get("AIRCRAFT_ID", "DRONE-1")


async def run_bridge():
    print(f"[SKYHELP Bridge] Connecting MAVLink: {MAVLINK_CONN}")
    master = mavutil.mavlink_connection(MAVLINK_CONN)
    master.wait_heartbeat()
    print(f"[SKYHELP Bridge] Heartbeat from system {master.target_system}")

    state = {
        "lat": None, "lon": None, "alt_msl": 0.0, "alt_agl": 0.0,
        "heading": 0.0, "speed_ms": 0.0, "battery_pct": None,
        "satellites": None, "mode": "UNKNOWN", "armed": False
    }

    headers = {"Authorization": f"Bearer {TOKEN}"}
    async with websockets.connect(WS_URL, additional_headers=headers) as ws:
        print(f"[SKYHELP Bridge] Connected to {WS_URL}")

        async def recv_commands():
            async for raw in ws:
                msg = json.loads(raw)
                if msg.get("type") != "COMMAND":
                    continue
                cmd = msg.get("command")
                params = msg.get("params") or {}
                print(f"[CMD] {cmd} {params}")
                if cmd == "ARM":
                    master.arducopter_arm()
                elif cmd == "DISARM":
                    master.arducopter_disarm()
                elif cmd == "RTL":
                    master.set_mode_rtl()
                elif cmd == "LAND":
                    master.set_mode_apm("LAND")
                elif cmd == "HOLD":
                    master.set_mode_apm("LOITER")
                elif cmd == "TAKEOFF":
                    alt = float(params.get("alt_m", 15))
                    master.mav.command_long_send(
                        master.target_system, master.target_component,
                        mavutil.mavlink.MAV_CMD_NAV_TAKEOFF, 0,
                        0, 0, 0, 0, 0, 0, alt
                    )
                await ws.send(json.dumps({"type": "ACK", "command": cmd, "status": "FORWARDED"}))

        recv_task = asyncio.create_task(recv_commands())
        last_send = 0.0
        try:
            while True:
                pkt = master.recv_match(blocking=False)
                if pkt:
                    t = pkt.get_type()
                    if t == "GLOBAL_POSITION_INT":
                        state["lat"] = pkt.lat / 1e7
                        state["lon"] = pkt.lon / 1e7
                        state["alt_msl"] = pkt.alt / 1000.0
                        state["alt_agl"] = pkt.relative_alt / 1000.0
                        state["heading"] = (pkt.hdg / 100.0) if pkt.hdg != 65535 else state["heading"]
                    elif t == "VFR_HUD":
                        state["speed_ms"] = float(pkt.groundspeed)
                    elif t == "SYS_STATUS":
                        state["battery_pct"] = pkt.battery_remaining if pkt.battery_remaining >= 0 else None
                    elif t == "GPS_RAW_INT":
                        state["satellites"] = pkt.satellites_visible
                    elif t == "HEARTBEAT":
                        state["armed"] = bool(pkt.base_mode & mavutil.mavlink.MAV_MODE_FLAG_SAFETY_ARMED)
                        state["mode"] = mavutil.mode_string_v10(pkt)

                now = time.monotonic()
                if state["lat"] is not None and now - last_send >= 0.25:
                    last_send = now
                    await ws.send(json.dumps({
                        "type": "TELEMETRY",
                        "aircraftId": AIRCRAFT_ID,
                        **state
                    }))
                await asyncio.sleep(0.02)
        finally:
            recv_task.cancel()


if __name__ == "__main__":
    asyncio.run(run_bridge())
