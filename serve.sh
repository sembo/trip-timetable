#!/bin/sh
# 手元で確認するためのサーバー。Macのブラウザは http://localhost:8000 、
# 同じWi-FiのiPhoneは下に表示されるアドレスで開ける。止めるときは Ctrl+C。
cd "$(dirname "$0")"
PORT=${1:-8000}
IP=$(ipconfig getifaddr en0 2>/dev/null)
echo "Mac:    http://localhost:$PORT"
[ -n "$IP" ] && echo "iPhone: http://$IP:$PORT"
exec python3 -m http.server "$PORT" --bind 0.0.0.0
