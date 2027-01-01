#!/usr/bin/env bash
# 비공개 WM 저장소의 태그 하나에서 사이트가 쓰는 기록만 받음
# actions/checkout 을 안 쓰는 이유: 공개 로그에 "HEAD is now at <커밋> <제목>" 을 찍어 비공개 커밋 제목이 나감
set -euo pipefail
target=$1 tag=$2
[[ $tag =~ ^v[0-9A-Za-z.-]+$ ]] || { echo 'Invalid game tag' >&2; exit 1; }
[[ -n ${WM_READ_TOKEN:-} ]] || { echo 'WM_READ_TOKEN secret is missing' >&2; exit 1; }

auth=$(printf 'x-access-token:%s' "$WM_READ_TOKEN" | base64 | tr -d '\r\n')
if [[ -n ${GITHUB_ACTIONS:-} ]]; then echo "::add-mask::$auth"; fi
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.https://github.com/.extraheader GIT_CONFIG_VALUE_0="AUTHORIZATION: basic $auth" GIT_TERMINAL_PROMPT=0

git init --quiet "$target"
git -C "$target" remote add origin https://github.com/mascari4615/Witch-Mendokusai.git
git -C "$target" config remote.origin.promisor true
git -C "$target" config remote.origin.partialclonefilter blob:none
git -C "$target" sparse-checkout set --no-cone \
  '/Assets/_WitchMendokusai/**/*.meta' \
  '/Assets/_WitchMendokusai/Resources/*.json' \
  '/Assets/_WitchMendokusai/Core/Input/*.inputactions' \
  '/Assets/_WitchMendokusai/Domain/**/*.asset'
git -C "$target" fetch --quiet --depth 1 --filter=blob:none origin "refs/tags/$tag:refs/tags/$tag"
git -C "$target" checkout --quiet --detach "refs/tags/$tag"
echo "Game records ready: $tag"
