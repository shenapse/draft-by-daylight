#!/usr/bin/env bash
# Build the current checkout and serve it at a fixed public HTTPS URL (a Cloudflare Tunnel on our
# own domain), for review on a phone.
# Stop with Ctrl-C (or close the terminal). Data stays in the local D1 / Durable Object state.
#
#   scripts/review-preview.sh setup domain <hostname>   once per machine (needs `cf auth login`)
#   scripts/review-preview.sh setup                     once per machine: save a Discord webhook URL
#   scripts/review-preview.sh                           build and serve; the URL is also posted there
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${PORT:-4180}"
# Outside the repository: the webhook URL is a secret, and every worktree shares it.
config_dir="${XDG_CONFIG_HOME:-$HOME/.config}/draft-by-daylight"
webhook_file="$config_dir/discord-webhook"
host_file="$config_dir/review-host"
token_file="$config_dir/tunnel-token"

die() { echo "$*" >&2; exit 1; }

# Print the value of a JavaScript expression over the JSON on stdin (bound to `d`).
json() { node -e 'const d = JSON.parse(require("fs").readFileSync(0, "utf8")); console.log(eval(process.argv[1]) ?? "")' "$1"; }

# Create the tunnel and its DNS record unless they exist, and save what a run needs.
setup_domain() {
  local host="$1" zone name id target record token
  [[ "$host" == *.*.* && "$host" != *[!a-z0-9.-]* ]] || die "ホスト名を指定してください。例: review.example.com"
  zone="$(awk -F. '{ print $(NF-1) "." $NF }' <<<"$host")"
  name="${host%%.*}"

  id="$(cf tunnels list | json "d.find((t) => t.name === '$name' && !t.deleted_at)?.id")"
  [[ -n "$id" ]] || id="$(cf tunnels create --name "$name" --config-src local | json 'd.id')"
  [[ -n "$id" ]] || die "トンネル $name を作成できませんでした。"

  target="$id.cfargotunnel.com"
  record="$(cf dns records list -z "$zone" --per-page 500 | json "d.find((r) => r.name === '$host')?.content")"
  if [[ -z "$record" ]]; then
    cf dns records create -z "$zone" \
      --body "{\"type\":\"CNAME\",\"name\":\"$host\",\"content\":\"$target\",\"proxied\":true}" >/dev/null
  elif [[ "$record" != "$target" ]]; then
    die "$host は別の用途で使われています($record)。"
  fi

  token="$(cf tunnels token get "$id" | json 'typeof d === "string" ? d : d.token')"
  [[ -n "$token" ]] || die "トンネルのトークンを取得できませんでした。"
  mkdir -p "$config_dir"
  (umask 077 && printf '%s\n' "$token" >"$token_file")
  printf '%s\n' "$host" >"$host_file"
  echo "設定しました: https://$host"
}

if [[ "${1:-}" == setup ]]; then
  if [[ "${2:-}" == domain ]]; then
    setup_domain "${3:-}"
    exit 0
  fi
  read -rsp "Discord の Webhook URL を貼り付けて Enter(画面には表示されません): " webhook
  echo
  [[ "$webhook" == https://discord.com/api/webhooks/* ]] || { echo "Discord の Webhook URL ではありません。" >&2; exit 1; }
  mkdir -p "$(dirname "$webhook_file")"
  (umask 077 && printf '%s\n' "$webhook" >"$webhook_file")
  echo "保存しました: $webhook_file"
  exit 0
fi

# Post the review URL to Discord, so it can be opened from the phone's notification.
notify() {
  if [[ ! -s "$webhook_file" ]]; then
    echo "  スマホに通知するには: bash scripts/review-preview.sh setup"
    return
  fi
  # A new DNS record takes a while to resolve, and a phone that asks too early may cache the failure.
  # DNS over HTTPS keeps this machine's own resolver from doing the same while we wait.
  for _ in $(seq 30); do
    curl -fsS -m 5 -o /dev/null --doh-url https://1.1.1.1/dns-query "$url/api/config" 2>/dev/null && break
    sleep 2
  done
  local body
  body="$(node -e 'console.log(JSON.stringify({ content: process.argv[1], allowed_mentions: { parse: [] } }))' \
    "レビュー用URL($(git branch --show-current) $(git rev-parse --short HEAD))"$'\n'"$url")"
  # The webhook URL goes through stdin, so that it does not show in the process list.
  if printf 'url = "%s"\n' "$(<"$webhook_file")" |
    curl -fsS -m 10 -o /dev/null -K - -H 'Content-Type: application/json' --data "$body"; then
    echo "  Discord に通知しました。"
  else
    echo "  Discord への通知に失敗しました。上の URL を使ってください。" >&2
  fi
}

cloudflared="$(command -v cloudflared || true)"
if [[ -z "$cloudflared" ]]; then
  # T3 Code ships its own copy.
  cloudflared="$(ls -1 "$HOME"/.t3/tools/cloudflared/*/*/cloudflared 2>/dev/null | sort -V | tail -n1 || true)"
fi
[[ -x "$cloudflared" ]] || die "cloudflared not found. Install it first."

[[ -s "$host_file" && -s "$token_file" ]] ||
  die "先にドメインを設定してください: bash scripts/review-preview.sh setup domain <ホスト名>"
host="$(<"$host_file")"
url="https://$host"
# Two servers on one tunnel would each get some of the requests, mixing two builds.
if curl -fsS -m 10 -o /dev/null --doh-url https://1.1.1.1/dns-query "$url/api/config" 2>/dev/null; then
  die "$url では別のレビューが起動中です。先に停止してください。"
fi

if (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; then
  echo "Port $PORT is in use (another review running?). Stop it or set PORT=..." >&2
  exit 1
fi

# A fresh worktree has neither dependencies nor .dev.vars.
[[ -d node_modules ]] || npm ci
[[ -f apps/worker/.dev.vars ]] || cp apps/worker/.dev.vars.example apps/worker/.dev.vars

echo "== Building $(git branch --show-current) ($(git rev-parse --short HEAD), including uncommitted changes)"
(cd apps/web && npx vite build)

# The URL is public: keep the no-auth admin console (/api/dev-admin) off in this build.
sed -i '/^ADMIN_DEV_NO_ACCESS=/d' apps/web/dist/draft_by_daylight/.dev.vars

log="$(mktemp)"
pids=()
cleanup() {
  trap - EXIT INT TERM HUP
  for pid in "${pids[@]}"; do kill -- "-$pid" 2>/dev/null || true; done
  rm -f "$log"
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP

# Job control gives each server its own process group, so cleanup also stops their children.
set -m
(cd apps/web && __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS="$host" \
  exec npx vite preview --port "$PORT" --strictPort) &
pids+=($!)
# The token goes through the environment, so that it does not show in the process list.
TUNNEL_TOKEN="$(<"$token_file")" \
  "$cloudflared" tunnel --no-autoupdate run --url "http://localhost:$PORT" >"$log" 2>&1 &
pids+=($!)
set +m

# Don't hand out a URL for a server that failed to start.
ready=""
for _ in $(seq 60); do
  kill -0 "${pids[0]}" 2>/dev/null || break
  curl -fsS -o /dev/null "http://localhost:$PORT/api/config" 2>/dev/null && { ready=1; break; }
  sleep 1
done
[[ -n "$ready" ]] || { echo "The preview server did not start (see the errors above)." >&2; exit 1; }

connected=""
for _ in $(seq 60); do
  kill -0 "${pids[1]}" 2>/dev/null || break
  grep -q 'Registered tunnel connection' "$log" && { connected=1; break; }
  sleep 1
done
[[ -n "$connected" ]] || { echo "Tunnel did not start:" >&2; cat "$log" >&2; exit 1; }

printf '\n\n  レビュー用URL(スマホのブラウザ / T3のアプリ内ブラウザ):\n\n  %s\n\n' "$url"
echo "  URLを知っていれば誰でもアクセスできます。終わったら Ctrl-C で停止してください。"
echo "  開けない場合は数十秒待って再読み込みしてください。"
notify

wait -n
