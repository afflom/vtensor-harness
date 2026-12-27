patch --batch --fuzz=0 -d "$src" -p1 < tools/service.patch
cp prism/products/service.rs "$src/"
rustc --edition 2021 --test "$src/service.rs" -o "$base/check-service"
"$base/check-service"
