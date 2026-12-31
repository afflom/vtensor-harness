#!/bin/bash
# Compile both writers from their actual source against one instrumented
# transport. Compare the complete stream, including every padded byte.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export PRISM_EXTENT="$work/extent.rs"
sed -n '/^pub fn observation_extent(/,/^}/p' .local/system/frontier.rs >"$PRISM_EXTENT"
sed '/^\[profile.release\]/,$d' Cargo.toml > "$work/Cargo.toml"
printf '[lib]\nname="prism_products"\npath="%s/src/sdk.rs"\n[workspace]\n' "$PWD" >>"$work/Cargo.toml"
cp Cargo.lock "$work/"
node -p 'require("./checks/quotient/recording.json")["src/context.rs"]' > "$work/prior.rs"
for path in control candidate; do
    source=src/context.rs session=src/session.rs codec=.local/system/checkpoint.rs
    if [[ "$path" == control ]]; then
        source="$work/prior.rs" session=checks/quotient/session.rs codec=checks/quotient/checkpoint.rs
    fi
    {
        sed '/^mod observed;/,$d' tests/context.rs | sed '/^#\[path = "..\/src\/context.rs"\]/,+1d'
        echo 'mod context {'
        cat "$source"
        echo 'pub fn fresh(rows:V)->Tile{Tile{rows,address:None}}'
        echo 'pub fn volume(a:&Archive)->&[u8]{a.device.bytes()} }'
        sed -n '/^pub struct State {/,/^}/p;/^pub struct Sequence {/,/^}/p' src/decode.rs |
            sed '/^pub struct State/i#[derive(Default)]'
        sed "s@../.local/system/checkpoint.rs@$PWD/$codec@" "$session"
        sed '/^\/\/ Candidate only/,$d' tests/publication.rs
        if [[ "$path" == candidate ]]; then sed -n '/^\/\/ Candidate only/,$p' tests/publication.rs; fi
        if [[ "$path" == control ]]; then
            echo 'fn main(){let (mut chat,mut db)=fixture();checkpoint(&mut chat,&mut db);std::fs::write(path(),context::volume(&db)).unwrap()}'
        else
            echo 'fn main(){candidate()}'
        fi
    } | sed "s#\"\\.\\./#\"$PWD/#g" > "$work/$path.rs"
    printf '[[bin]]\nname="%s"\npath="%s.rs"\n' "$path" "$path" >> "$work/Cargo.toml"
done
CARGO_PROFILE_DEV_DEBUG=0 RUSTFLAGS="-Ctarget-cpu=native -Awarnings" cargo build --quiet --frozen --manifest-path "$work/Cargo.toml" --bins
"$work/target/debug/control" "$work/volume"
"$work/target/debug/candidate" "$work/volume"
