# Running openGym on Windows without Docker

Docker is the supported way to self-host openGym, but it is heavy on small hardware. This folder
runs the same two pieces as plain processes:

- **mcp** (optional): `build` also installs the MCP connector in `mcp/`, so Claude Desktop can read
  and log workouts. Setup is in `mcp/README.md`; point `OPENGYM_URL` at `http://localhost:<WEB_PORT>`
  (plain http is only accepted for localhost).
- **api**: `node server.js` in `api/`, exactly what the `api` container runs (default target, no AI Coach).
- **web**: `windows/serve.mjs`, a small dependency-free Node server that stands in for the nginx
  container. It serves `frontend/dist`, serves `catalogue/media` at `/exercise-media/`, and
  proxies `/api` to the API.

## Requirements

Node.js 22 or newer. Nothing else: no Docker, no nginx, no Git Bash.

## Use

```
windows\build.cmd     # install dependencies, build the frontend, create .env if missing
windows\start.cmd     # run api + web; Ctrl+C stops both
```

Or from PowerShell: `.\windows\build.ps1` then `.\windows\start.ps1`.

Then open `http://localhost:8080` (`WEB_PORT` in `.env`). Re-run `build` after `git pull`.

## Config

Everything comes from the repo-root `.env`, same as Docker (`.env.example` has the defaults and
comments). Data goes in `<repo>\data`, same layout as the Docker volume, so the folder can be
moved between the two setups. Back it up.

## Things that differ from Docker

- **Passkeys need a secure origin.** `http://localhost` works. Reaching it from your phone at
  `http://192.168.x.x:8080` will not, because WebAuthn refuses plain HTTP off localhost. Put
  HTTPS in front (Caddy, Tailscale serve, a Cloudflare tunnel) and set `RP_ID` and `ORIGIN` in
  `.env` to match (docs/SELF_HOSTING.md).
- **No BASE_PATH, no `/mcp`, no Cloudflare header handling** in `serve.mjs`. `/mcp` answers 503,
  same as a stack without the mcp container. If you need those, use real nginx for Windows
  with `web/nginx.conf.template` rendered by hand.
- **No AI Coach.** `build.ps1` installs with `--omit=optional`, like the default image. The
  coach target also needs the Codex CLI and bubblewrap, which are Linux only.
- **No auto-start.** To run at boot, create a Task Scheduler task ("At startup", run
  `powershell -ExecutionPolicy Bypass -File <repo>\windows\start.ps1`), or wrap `start.ps1`
  with NSSM.
