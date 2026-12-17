#!/usr/bin/env bash
# 생성 원본(work/_art_raw/bgm_*.mp3) → 배포용 경량 루프(assets/audio/*.mp3)
# 60초 컷 · 라우드니스 정규화(-18 LUFS) · 96kbps 조인트 스테레오 · 짧은 페이드
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
RAW="${1:-/workspace/work/_art_raw}"
OUT="$ROOT/assets/audio"
mkdir -p "$OUT"

enc () { # $1=src $2=dst $3=seconds
  ffmpeg -y -v error -i "$1" -t "$3" \
    -af "loudnorm=I=-18:TP=-2:LRA=11,afade=t=in:st=0:d=0.35,afade=t=out:st=$(python3 -c "print(max(0,$3-0.9))"):d=0.9" \
    -ac 2 -ar 44100 -c:a libmp3lame -b:a 96k -write_xing 0 "$2"
  printf '%-28s %6.1f KB  %s s\n' "$(basename "$2")" "$(stat -c%s "$2" | awk '{print $1/1024}')" "$3"
}

enc "$RAW/bgm_battle.mp3" "$OUT/battle.mp3" 60
enc "$RAW/bgm_boss.mp3" "$OUT/boss.mp3" 60
du -ch "$OUT"/*.mp3 | tail -1
