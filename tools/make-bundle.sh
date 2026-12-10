#!/bin/bash
# 把这份源码做成「可以直接推到 GitHub 的提交包」（git bundle）：一个文件，里面是相对仓库当前 main 的一个提交。
# 用法（在任何地方运行都行）：
#   tools/make-bundle.sh [输出文件] [分支名]          默认 ../avengers-round-3.bundle 和 round-3
#   MSG_FILE=提交说明.txt tools/make-bundle.sh …       提交说明从文件读；不给就用一句通用的
# 它做的事：只读克隆仓库 → 把这份源码盖上去 → 提交成一个分支 → 打包。不会 push，不需要任何口令。
# 拿到 bundle 的人（或 agent）这样用：
#   git clone <仓库地址> && cd <仓库>
#   git fetch /路径/avengers-round-3.bundle round-3:round-3
#   git push -u origin round-3        # 这一步需要仓库的写权限
set -euo pipefail
REPO_URL="${REPO_URL:-https://github.com/cesiqoo814-png/avengers-tower-minitool}"
SRC="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$SRC/../avengers-round-3.bundle}"
BRANCH="${2:-round-3}"
case "$OUT" in /*) ;; *) OUT="$PWD/$OUT" ;; esac
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

git clone -q "$REPO_URL" "$TMP/repo"
cd "$TMP/repo"
BASE="$(git rev-parse HEAD)"
BASE_BRANCH="$(git rev-parse --abbrev-ref HEAD)"
git checkout -q -b "$BRANCH"
# 依赖、调试输出、预览产物、压缩包和旧的补丁文件不进仓库（.gitignore 里也列了前几样）
rsync -a --delete --exclude .git --exclude node_modules --exclude debug --exclude preview \
  --exclude '*.zip' --exclude '*.patch' --exclude '*.bundle' --exclude .DS_Store "$SRC/" ./
git add -A
if git diff --cached --quiet; then echo "源码和仓库的 $BASE_BRANCH 一样，没有要提交的。"; exit 0; fi
if [ -n "${MSG_FILE:-}" ]; then MSG_ARGS=(-F "$MSG_FILE"); else MSG_ARGS=(-m "同步最新源码（改了什么见 HANDOFF.md）"); fi
git -c user.name="${GIT_NAME:-Claude Code}" -c user.email="${GIT_EMAIL:-noreply@anthropic.com}" commit -q "${MSG_ARGS[@]}"
git bundle create -q "$OUT" "$BASE_BRANCH..$BRANCH"
echo "基于 $BASE_BRANCH @ ${BASE:0:7}，分支 $BRANCH @ $(git rev-parse --short HEAD)"
git show --stat --format='%an <%ae>%n%s' HEAD | tail -1
echo "bundle → $OUT（$(du -h "$OUT" | cut -f1)）"
