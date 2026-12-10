#!/usr/bin/env python3
"""
KINOKVIZ Studio — кроссплатформенный локальный HTTP + SSE сервер (macOS / Linux / Windows).
Работает на встроенной стандартной библиотеке Python 3 без внешних зависимостей.
"""
from __future__ import annotations

import argparse
import http.server
import json
import mimetypes
import os
import queue
import re
import socket
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
import webbrowser
from pathlib import Path

MIME_EXTRA = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".gif": "image/gif",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
    ".ico": "image/x-icon",
    ".webp": "image/webp",
}


class KinokvizAppContext:
    def __init__(self, root_dir: Path, runtime_dir: Path | None = None, no_launch: bool = False) -> None:
        self.root_dir = root_dir.resolve()
        self.runtime_dir = (runtime_dir or (self.root_dir / ".runtime")).resolve()
        self.runtime_dir.mkdir(parents=True, exist_ok=True)
        self.no_launch = no_launch
        self.state_file = self.runtime_dir / "state.json"
        self.settings_file = self.runtime_dir / "settings.json"
        self.version_file = self.root_dir / "version.json"

        self.lock = threading.Lock()
        self.seq = 1
        self.clients: list[dict] = []
        self.port = 8765

        ver_meta = self._read_json(self.version_file, {})
        default_repo = str(ver_meta.get("defaultRepo") or "Akir0us/kinokviz-studio").strip()
        default_branch = str(ver_meta.get("branch") or "main").strip()
        default_subdir = str(ver_meta.get("subdir") or "").strip()

        saved_settings = self._read_json(self.settings_file, {})
        self.settings = {
            "repo": str(saved_settings.get("repo") or default_repo).strip() or default_repo,
            "branch": str(saved_settings.get("branch") or default_branch).strip() or default_branch,
            "subdir": str(saved_settings.get("subdir") if saved_settings.get("subdir") is not None else default_subdir).strip(),
            "singleMonitorLayout": str(saved_settings.get("singleMonitorLayout") or "split"),
            "projectorDisplay": str(saved_settings.get("projectorDisplay") or ""),
            "preferredBuzzerIp": str(saved_settings.get("preferredBuzzerIp") or ""),
        }
        self.state = self._read_json(self.state_file, None)

    @staticmethod
    def _read_json(path: Path, fallback):
        try:
            if path.is_file():
                return json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            pass
        return fallback

    @staticmethod
    def _write_json(path: Path, data) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

    def read_version(self) -> str:
        meta = self._read_json(self.version_file, {})
        return str(meta.get("version") or "2.4.0")

    def get_lan_ips(self) -> list[str]:
        ips = []
        pref = self.settings.get("preferredBuzzerIp", "")

        def add_ip(candidate: str) -> None:
            c = str(candidate or "").strip()
            if not c or not re.match(r"^\d{1,3}(\.\d{1,3}){3}$", c):
                return
            if c.startswith("127.") or c.startswith("169.254.") or c.startswith("192.168.56.") or c.startswith("172.19."):
                return
            if c not in ips:
                ips.append(c)

        # 1. UDP routing check (works when gateway exists, even offline)
        for target in ("192.168.1.1", "192.168.0.1", "192.168.31.1", "172.20.10.1", "10.0.0.1", "8.8.8.8"):
            try:
                s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
                s.settimeout(0.1)
                s.connect((target, 80))
                add_ip(s.getsockname()[0])
                s.close()
            except Exception:
                pass

        # 2. macOS offline Wi-Fi / Ethernet / Personal Hotspot (bridge100) interfaces
        if sys.platform == "darwin":
            for iface in ("en0", "en1", "en2", "en3", "bridge100"):
                try:
                    out = subprocess.check_output(["ipconfig", "getifaddr", iface], stderr=subprocess.DEVNULL, text=True, timeout=0.6)
                    add_ip(out)
                except Exception:
                    pass
            try:
                out = subprocess.check_output(["ifconfig"], stderr=subprocess.DEVNULL, text=True, timeout=0.8)
                for m in re.finditer(r"\binet\s+(\d+\.\d+\.\d+\.\d+)\b", out):
                    add_ip(m.group(1))
            except Exception:
                pass
        elif os.name == "posix":
            try:
                out = subprocess.check_output(["hostname", "-I"], stderr=subprocess.DEVNULL, text=True, timeout=0.6)
                for token in out.split():
                    add_ip(token)
            except Exception:
                pass

        # 3. Hostname lookup fallback
        try:
            for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
                add_ip(info[4][0])
        except Exception:
            pass

        if pref and pref in ips:
            ips = [pref] + [x for x in ips if x != pref]
        return ips

    def counts(self) -> dict:
        with self.lock:
            proj = sum(1 for c in self.clients if c.get("role") == "projector")
            oper = sum(1 for c in self.clients if c.get("role") == "operator")
            bteams: dict[str, int] = {}
            for c in self.clients:
                if c.get("role") == "buzzer" and c.get("team", "") != "":
                    tk = str(c["team"])
                    bteams[tk] = bteams.get(tk, 0) + 1
            total = len(self.clients)
        return {"projectorCount": proj, "operatorCount": oper, "buzzerTeams": bteams, "totalClients": total}

    def set_state(self, next_state: dict) -> None:
        with self.lock:
            self.state = next_state
        self._write_json(self.state_file, next_state)

    def save_settings(self, patch: dict) -> dict:
        with self.lock:
            for k in ("repo", "branch", "subdir", "singleMonitorLayout", "projectorDisplay", "preferredBuzzerIp"):
                if k in patch and patch[k] is not None:
                    self.settings[k] = str(patch[k]).strip()
            if not self.settings["repo"]:
                self.settings["repo"] = "Akir0us/kinokviz-studio"
            snapshot = dict(self.settings)
        self._write_json(self.settings_file, snapshot)
        return snapshot

    def add_client(self, role: str, sender: str, team: str = "") -> dict:
        c = {"role": role, "sender": sender, "team": team, "queue": queue.Queue(maxsize=64)}
        with self.lock:
            self.clients.append(c)
        return c

    def remove_client(self, client: dict) -> None:
        with self.lock:
            if client in self.clients:
                self.clients.remove(client)

    def broadcast(self, sender: str = "server", state=None, event=None) -> int:
        with self.lock:
            self.seq += 1
            cur_seq = self.seq
            proj = sum(1 for c in self.clients if c.get("role") == "projector")
            bteams: dict[str, int] = {}
            for c in self.clients:
                if c.get("role") == "buzzer" and c.get("team", "") != "":
                    tk = str(c["team"])
                    bteams[tk] = bteams.get(tk, 0) + 1
            payload = {"seq": cur_seq, "sender": sender or "server", "projectorCount": proj, "buzzerTeams": bteams}
            if state is not None:
                payload["state"] = state
            if event is not None:
                payload["event"] = event
            raw = f"data: {json.dumps(payload, ensure_ascii=False)}\n\n".encode("utf-8")
            targets = list(self.clients)
        for c in targets:
            try:
                c["queue"].put_nowait(raw)
            except queue.Full:
                pass
        return cur_seq

    def detect_displays(self) -> list[dict]:
        if sys.platform == "darwin":
            try:
                out = subprocess.check_output(
                    ["system_profiler", "SPDisplaysDataType", "-json"],
                    timeout=3,
                    text=True,
                )
                data = json.loads(out)
                res = []
                idx = 1
                for gpu in data.get("SPDisplaysDataType", []):
                    for ndrv in gpu.get("spdisplays_ndrvs", []):
                        name = str(ndrv.get("_name") or f"Display {idx}")
                        px = str(ndrv.get("_spdisplays_pixels") or "")
                        m = re.match(r"(\d+)\s*x\s*(\d+)", px)
                        w, h = (int(m.group(1)), int(m.group(2))) if m else (1920, 1080)
                        is_main = str(ndrv.get("spdisplays_main") or "").lower() == "spdisplays_yes"
                        res.append({
                            "id": f"MAC-{idx}",
                            "name": name,
                            "primary": is_main or idx == 1,
                            "width": w,
                            "height": h,
                            "left": 0 if is_main or idx == 1 else 1920 * (idx - 1),
                            "top": 0,
                        })
                        idx += 1
                if res:
                    return res
            except Exception:
                pass
        return [{"id": "DISPLAY1", "name": "Основной экран", "primary": True, "width": 1440, "height": 900, "left": 0, "top": 0}]

    def launch_screens(self, base_url: str, mode: str = "dual", dry_run: bool = False) -> dict:
        op_url = f"{base_url}/"
        pr_url = f"{base_url}/projector.html"
        targets = [pr_url] if mode == "projector" else [op_url, pr_url]
        if dry_run or self.no_launch:
            return {"ok": True, "launched": targets, "browser": "dry-run"}

        if sys.platform == "darwin":
            for app in ("Google Chrome", "Microsoft Edge", "Safari"):
                if Path(f"/Applications/{app}.app").exists():
                    try:
                        for url in targets:
                            if app in ("Google Chrome", "Microsoft Edge"):
                                subprocess.Popen(["open", "-na", app, "--args", f"--app={url}", "--new-window"])
                            else:
                                subprocess.Popen(["open", "-a", app, url])
                        return {"ok": True, "launched": targets, "browser": app}
                    except Exception:
                        pass
        for url in targets:
            webbrowser.open(url, new=1)
        return {"ok": True, "launched": targets, "browser": "default"}

    def diagnose(self) -> dict:
        required = [
            "index.html", "projector.html", "doctor.html",
            "css/style.css", "css/studio.css",
            "js/questions.js", "js/questions_adult.js", "js/engine.js",
            "js/media.js", "js/app.js", "js/projector.js",
        ]
        missing = [r for r in required if not (self.root_dir / r).is_file()]
        real_cnt = 0
        rm = self.root_dir / "assets" / "media_real" / "real_map.json"
        if rm.is_file():
            try:
                real_cnt = len(json.loads(rm.read_text(encoding="utf-8")).get("byPath", {}))
            except Exception:
                pass
        return {
            "ok": len(missing) == 0,
            "version": self.read_version(),
            "platform": sys.platform,
            "missingFiles": missing,
            "realMediaMapped": real_cnt,
            "counts": self.counts(),
            "issueCount": len(missing),
        }


def make_handler(ctx: KinokvizAppContext):
    class Handler(http.server.BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format: str, *args) -> None:
            return

        def _send_json(self, status: int, obj: dict) -> None:
            body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _read_json_body(self) -> dict:
            length = int(self.headers.get("Content-Length") or "0")
            if length <= 0:
                return {}
            if length > 2 * 1024 * 1024:
                raise ValueError("Payload too large")
            raw = self.rfile.read(length).decode("utf-8")
            return json.loads(raw) if raw.strip() else {}

        def _base_url(self) -> str:
            return f"http://127.0.0.1:{ctx.port}"

        def do_GET(self) -> None:
            u = urllib.parse.urlparse(self.path)
            pathname = urllib.parse.unquote(u.path)
            qs = urllib.parse.parse_qs(u.query)

            if pathname == "/api/health":
                c = ctx.counts()
                self._send_json(200, {
                    "ok": True,
                    "app": "KINOKVIZ Studio",
                    "version": ctx.read_version(),
                    "platform": sys.platform,
                    "pid": os.getpid(),
                    "projectorCount": c["projectorCount"],
                })
                return

            if pathname == "/api/events":
                role = (qs.get("role") or ["client"])[0]
                sender = (qs.get("sender") or [""])[0]
                team = (qs.get("team") or [""])[0]
                client = ctx.add_client(role, sender, team)
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                self.send_header("Cache-Control", "no-cache, no-transform")
                self.send_header("Connection", "keep-alive")
                self.end_headers()

                c_snap = ctx.counts()
                with ctx.lock:
                    init_payload = {
                        "seq": ctx.seq,
                        "sender": "server",
                        "state": ctx.state,
                        "projectorCount": c_snap["projectorCount"],
                        "buzzerTeams": c_snap["buzzerTeams"],
                    }
                try:
                    self.wfile.write(f"data: {json.dumps(init_payload, ensure_ascii=False)}\n\n".encode("utf-8"))
                    self.wfile.flush()
                    if role in ("projector", "buzzer"):
                        ctx.broadcast(sender="server")
                    while True:
                        try:
                            msg = client["queue"].get(timeout=15.0)
                            self.wfile.write(msg)
                            self.wfile.flush()
                        except queue.Empty:
                            self.wfile.write(b": ping\n\n")
                            self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError, OSError):
                    pass
                finally:
                    ctx.remove_client(client)
                    if role in ("projector", "buzzer"):
                        ctx.broadcast(sender="server")
                return

            if pathname == "/api/state":
                c = ctx.counts()
                self._send_json(200, {"ok": True, "seq": ctx.seq, "state": ctx.state, **c})
                return

            if pathname == "/api/settings":
                self._send_json(200, {"ok": True, "version": ctx.read_version(), "settings": ctx.settings})
                return

            if pathname == "/api/screens":
                c = ctx.counts()
                self._send_json(200, {
                    "ok": True,
                    "url": self._base_url(),
                    "displays": ctx.detect_displays(),
                    "projectorDisplay": ctx.settings.get("projectorDisplay", ""),
                    **c,
                })
                return

            if pathname == "/api/doctor/diagnose":
                self._send_json(200, ctx.diagnose())
                return

            if pathname == "/api/network":
                ips = ctx.get_lan_ips()
                pref = ctx.settings.get("preferredBuzzerIp", "")
                adapters = [{"name": "Сеть / Модем", "ip": ip, "isVirtual": False, "preferred": ip == pref, "url": f"http://{ip}:{ctx.port}/buzzer.html"} for ip in ips]
                self._send_json(200, {
                    "ok": True,
                    "port": ctx.port,
                    "preferredIp": pref,
                    "ips": ips,
                    "adapters": adapters,
                    "buzzerUrls": [a["url"] for a in adapters],
                })
                return

            # Static files with .runtime / .git protection
            rel = "index.html" if pathname == "/" else pathname.lstrip("/")
            rel = rel.replace("\\", "/")
            if re.match(r"^(\.runtime|\.git)(/|$)", rel, re.I):
                self._send_json(403, {"ok": False, "error": "Forbidden"})
                return

            full = (ctx.root_dir / rel).resolve()
            try:
                full.relative_to(ctx.root_dir)
            except ValueError:
                self._send_json(403, {"ok": False, "error": "Forbidden"})
                return

            if not full.is_file():
                self._send_json(404, {"ok": False, "error": "Not found"})
                return

            ext = full.suffix.lower()
            mime = MIME_EXTRA.get(ext) or mimetypes.guess_type(str(full))[0] or "application/octet-stream"
            data = full.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", mime)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_POST(self) -> None:
            u = urllib.parse.urlparse(self.path)
            pathname = urllib.parse.unquote(u.path)
            try:
                body = self._read_json_body()
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
                return

            if pathname == "/api/state":
                if isinstance(body.get("state"), dict) and body["state"].get("packId"):
                    ctx.set_state(body["state"])
                next_seq = ctx.broadcast(sender=body.get("sender") or "client", state=ctx.state, event=body.get("event"))
                self._send_json(200, {"ok": True, "seq": next_seq, **ctx.counts()})
                return

            if pathname == "/api/event":
                next_seq = ctx.broadcast(sender=body.get("sender") or "client", event=body.get("event"))
                self._send_json(200, {"ok": True, "seq": next_seq})
                return

            if pathname == "/api/buzz":
                try:
                    t_idx = int(body.get("teamIdx"))
                except Exception:
                    t_idx = -1
                accepted = False
                winner = None
                next_seq = ctx.seq
                with ctx.lock:
                    st = ctx.state
                    aq = st.get("activeQuestion") if isinstance(st, dict) else None
                    teams = st.get("teams") if isinstance(st, dict) else None
                    if isinstance(aq, dict) and not aq.get("revealed"):
                        winner = aq.get("answeringTeamIdx")
                        att = aq.get("attemptedTeams") or []
                        if winner is None and isinstance(teams, list) and 0 <= t_idx < len(teams) and t_idx not in att:
                            aq["answeringTeamIdx"] = t_idx
                            accepted = True
                            winner = t_idx
                if accepted:
                    ctx._write_json(ctx.state_file, ctx.state)
                    next_seq = ctx.broadcast(sender=body.get("sender") or "phone", state=ctx.state, event={"type": "buzz", "teamIdx": t_idx})
                self._send_json(200, {"ok": True, "accepted": accepted, "teamIdx": t_idx, "winnerTeamIdx": winner, "seq": next_seq})
                return

            if pathname == "/api/settings":
                self._send_json(200, {"ok": True, "settings": ctx.save_settings(body)})
                return

            if pathname == "/api/screens/launch":
                mode = str(body.get("mode") or "dual")
                dry = bool(body.get("dryRun"))
                self._send_json(200, ctx.launch_screens(self._base_url(), mode=mode, dry_run=dry))
                return

            if pathname == "/api/doctor/heal":
                if body.get("resetState") and ctx.state_file.is_file():
                    ctx.state_file.unlink()
                    ctx.state = None
                self._send_json(200, {"ok": True, "healed": True, "diagnose": ctx.diagnose()})
                return

            if pathname == "/api/update/check":
                repo = ctx.settings.get("repo", "Akir0us/kinokviz-studio")
                branch = ctx.settings.get("branch", "main")
                url = f"https://raw.githubusercontent.com/{repo}/{branch}/version.json"
                try:
                    with urllib.request.urlopen(url, timeout=5) as r:
                        remote = json.loads(r.read().decode("utf-8"))
                    self._send_json(200, {"ok": True, "localVersion": ctx.read_version(), "remoteVersion": remote.get("version"), "updateAvailable": remote.get("version") != ctx.read_version()})
                except Exception as exc:
                    self._send_json(200, {"ok": False, "error": str(exc), "localVersion": ctx.read_version()})
                return

            self._send_json(404, {"ok": False, "error": "API endpoint not found"})

    return Handler


def create_server(root_dir: Path, port: int = 8765, no_launch: bool = False):
    ctx = KinokvizAppContext(root_dir=root_dir, no_launch=no_launch)
    srv = http.server.ThreadingHTTPServer(("0.0.0.0", port), make_handler(ctx))
    srv.daemon_threads = True
    srv.allow_reuse_address = True
    ctx.port = srv.server_address[1]
    return srv, ctx


def probe_running(port: int) -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=0.8) as r:
            j = json.loads(r.read().decode("utf-8"))
            return bool(j.get("ok") and j.get("app") == "KINOKVIZ Studio")
    except Exception:
        return False


def main() -> int:
    ap = argparse.ArgumentParser(description="KINOKVIZ Studio cross-platform Python server")
    ap.add_argument("--root", default=str(Path(__file__).resolve().parent), help="Root directory of KINOKVIZ")
    ap.add_argument("--port", type=int, default=8790)
    ap.add_argument("--no-launch", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    root_dir = Path(args.root).resolve()
    if args.dry_run:
        ctx = KinokvizAppContext(root_dir=root_dir, no_launch=True)
        print(json.dumps({"ok": True, "mode": "dry-run", "diagnose": ctx.diagnose()}, ensure_ascii=False))
        return 0

    if probe_running(args.port):
        ctx = KinokvizAppContext(root_dir=root_dir, no_launch=args.no_launch)
        ctx.port = args.port
        print(f"KINOKVIZ already running on http://127.0.0.1:{args.port}")
        if not args.no_launch:
            ctx.launch_screens(f"http://127.0.0.1:{args.port}", mode="dual")
        return 0

    port = args.port
    try:
        srv, ctx = create_server(root_dir, port=port, no_launch=args.no_launch)
    except OSError:
        srv, ctx = create_server(root_dir, port=0, no_launch=args.no_launch)

    base_url = f"http://127.0.0.1:{ctx.port}"
    print(f"KINOKVIZ Studio server started at {base_url}")
    print(f"  Operator:  {base_url}/")
    print(f"  Projector: {base_url}/projector.html")

    if not args.no_launch:
        threading.Timer(0.4, lambda: ctx.launch_screens(base_url, mode="dual")).start()

    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping KINOKVIZ server...")
    finally:
        srv.shutdown()
        srv.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
