#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
build=$(realpath "$1")
folder=$(realpath "$2")
out=$(realpath "$3")
run(){
  local tool=trial
  if [[ $1 == bounded ]];then tool=limited;fi
  node "tools/incidence/$tool.mjs" "$build" "$folder" "$out" "$1" "$2"
}
case $4 in
  initial)
    run gather initial-0
    run family initial-1
    run family initial-2
    run gather initial-3
    run bounded bounded-0
    run bounded bounded-1 ;;
  confirm)
    node tools/incidence/price.mjs "$out" bound
    run bounded confirm-0
    run gather confirm-1
    run family confirm-2
    run family confirm-3
    run gather confirm-4
    run bounded confirm-5 ;;
  *) exit 1 ;;
esac
