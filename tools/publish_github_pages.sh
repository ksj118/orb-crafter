#!/usr/bin/env bash
# ══════════════════════════════════════════════════════════════════════
#  오브 크래프터 — GitHub Pages 배포 스크립트
#
#  사용법
#    bash tools/publish_github_pages.sh --dry-run          # 사이트 폴더만 조립 + 로컬 커밋(네트워크 X)
#    bash tools/publish_github_pages.sh                    # ksj118/orb-crafter 로 푸시 (저장소가 이미 있을 때)
#    bash tools/publish_github_pages.sh --create           # 저장소가 없으면 새로 만들어 푸시 (사용자 동의 후)
#
#  · 저장소에는 사이트 파일(index.html · css · js · assets)과 재현용 스크립트(tools/*.py · *.sh)만 올라간다.
#    screenshots/(수십 MB)와 원본 PNG · 긴 Mp3 는 배포본에 넣지 않는다.
#  · 푸시 후 GitHub Pages(main 브랜치 루트)를 켠다.
# ══════════════════════════════════════════════════════════════════════
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
REPO="ksj118/orb-crafter"
CREATE=0
DRY=0

for arg in "$@"; do
  case "$arg" in
    --create) CREATE=1 ;;
    --dry-run) DRY=1 ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) REPO="$arg" ;;
  esac
done

DIST="$ROOT/dist"
SITE_URL="https://${REPO%%/*}.github.io/${REPO##*/}/"

say() { printf '\033[1;33m▸ %s\033[0m\n' "$*"; }

# ── 0. 사전 점검 ─────────────────────────────────────────────
command -v git >/dev/null || { echo "git 이 없다"; exit 1; }
if [ "$DRY" -eq 0 ]; then
  command -v gh >/dev/null || { echo "gh CLI 가 없다"; exit 1; }
  gh auth status >/dev/null 2>&1 || { echo "gh 로그인이 필요하다: gh auth login"; exit 1; }
fi
[ -f "$ROOT/index.html" ] || { echo "index.html 을 찾을 수 없다: $ROOT"; exit 1; }

# ── 1. 배포본 조립 ───────────────────────────────────────────
say "배포본 조립 → dist/"
# dist/.git(배포 저장소 이력)은 지우지 않고 잠시 피신시켰다가 되돌린다 — 이력이 끊기면 force push 없이는 못 올린다.
GITBAK=""
if [ -d "$DIST/.git" ]; then GITBAK="$(mktemp -d)"; mv "$DIST/.git" "$GITBAK/.git"; fi
rm -rf "$DIST"
mkdir -p "$DIST"
if [ -n "$GITBAK" ] && [ -d "$GITBAK/.git" ]; then mv "$GITBAK/.git" "$DIST/.git"; rm -rf "$GITBAK"; fi
cp "$ROOT/index.html" "$DIST/"
cp -r "$ROOT/css" "$ROOT/js" "$ROOT/assets" "$DIST/"
[ -f "$ROOT/README.md" ] && cp "$ROOT/README.md" "$DIST/"
[ -f "$ROOT/balance_report.md" ] && cp "$ROOT/balance_report.md" "$DIST/"
[ -f "$ROOT/sim.html" ] && cp "$ROOT/sim.html" "$DIST/"
if [ -d "$ROOT/tools" ]; then
  mkdir -p "$DIST/tools"
  cp "$ROOT"/tools/*.py "$ROOT"/tools/*.sh "$DIST/tools/" 2>/dev/null || true
fi
: > "$DIST/.nojekyll"
cat > "$DIST/404.html" <<'HTML'
<!DOCTYPE html><meta charset="utf-8"><title>오브 크래프터</title>
<meta http-equiv="refresh" content="0; url=./">
HTML
du -sh "$DIST" | awk '{print "  사이트 용량: "$1}'
find "$DIST" -type f | wc -l | awk '{print "  파일 수: "$1}'

# ── 2. 로컬 커밋 ─────────────────────────────────────────────
cd "$DIST"
if [ ! -d .git ]; then
  git init -q
  git checkout -q -b main 2>/dev/null || git symbolic-ref HEAD refs/heads/main
fi
git add -A
if git diff --cached --quiet; then
  say "변경 없음 — 커밋 생략"
else
  GIT_NAME="$(git config --global user.name || true)"
  GIT_MAIL="$(git config --global user.email || true)"
  [ -n "$GIT_NAME" ] || GIT_NAME="ksj118"
  [ -n "$GIT_MAIL" ] || GIT_MAIL="ksj118@users.noreply.github.com"
  git -c user.name="$GIT_NAME" -c user.email="$GIT_MAIL" \
      commit -q -m "오브 크래프터 v6.2 최종 출시판 — 사망 위로 파편·일괄 분해·코스트 강화 40 · 성좌 기본 덱 QTE · 기갑 QTE 타이머/빗나감 완화 · 390px 손패 2줄 요약 · 2페이즈 배너 분리 · 카드 수치 표기(공명 1당 +N) · 클리어 소요 시간(MM분 SS초) · 진엔딩 완전 초기화 · 투네이션 후원 링크 연결"
  say "커밋 완료: $(git log -1 --oneline)"
fi

if [ "$DRY" -eq 1 ]; then
  say "dry-run 종료 — 네트워크 작업은 하지 않았다."
  echo "  다음 단계: bash tools/publish_github_pages.sh ${REPO}"
  exit 0
fi

# ── 3. 원격 저장소 ───────────────────────────────────────────
if gh repo view "$REPO" >/dev/null 2>&1; then
  say "저장소 확인: $REPO"
else
  if [ "$CREATE" -eq 1 ]; then
    say "저장소 생성: $REPO (public)"
    gh repo create "$REPO" --public --description "오브 크래프터 — 다크 판타지 로그라이크 덱빌더 (웹)" >/dev/null
  else
    echo
    echo "  ✖ GitHub 에 '$REPO' 저장소가 아직 없다."
    echo "    · 사용자가 저장소를 만들었다면:  bash tools/publish_github_pages.sh ${REPO}"
    echo "    · 대신 새로 만들어도 된다면:      bash tools/publish_github_pages.sh --create"
    echo "    (저장소 생성은 사용자 계정에 공개 흔적을 남기므로 동의를 받고 실행할 것)"
    exit 2
  fi
fi

if git remote get-url origin >/dev/null 2>&1; then
  git remote set-url origin "https://github.com/${REPO}.git"
else
  git remote add origin "https://github.com/${REPO}.git"
fi

# ── 4. 푸시 ─────────────────────────────────────────────────
say "푸시 → origin/main"
git push -u origin main

# ── 5. GitHub Pages 켜기 ────────────────────────────────────
say "GitHub Pages 활성화 (main / 루트)"
if ! gh api -X POST "repos/${REPO}/pages" -f "source[branch]=main" -f "source[path]=/" >/dev/null 2>&1; then
  gh api -X PUT "repos/${REPO}/pages" -f "source[branch]=main" -f "source[path]=/" >/dev/null 2>&1 || \
    echo "  ! Pages 자동 활성화 실패 — 저장소 Settings → Pages 에서 'Deploy from a branch: main /(root)' 선택"
fi

echo
say "배포 요청 완료"
echo "  사이트: $SITE_URL"
echo "  (첫 배포는 1~2분 걸린다. Actions 탭에서 pages build 진행 확인)"
