# A contiguous output is one ordered coordinate stream, whether or not
# its source requires an index operand. Run the layout laws at build time.
rustc --edition 2021 --test native/relations/check.rs -o "$root/check-layout"
"$root/check-layout"
cp native/relations/{spans,transfer}.rs "$src/"
patch --batch --fuzz=0 -d "$src" -p1 < native/relations/runner.diff
