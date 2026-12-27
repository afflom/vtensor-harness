# Run inside the disposable vTensor tree before compiling the backend.
cp "$src/leaf-x86.rs" "$base/indexed.rs"
patch --batch --fuzz=0 -d "$src" -p1 < tools/packed.patch
cp native/packed.rs "$src/"
cp prism/products/packed.rs "$src/products/product-packed.rs"
printf '\n#[path="product-packed.rs"] pub mod packed;\n' >> "$src/products/disclosed.rs"
cp "$src/products/"{disclosed.rs,product-packed.rs,rows.rs,consequence.rs,symbols.rs,grid.bin} "$base/"
cp "$src/"{leaf-x86.rs,packed.rs} tools/check-packed.rs "$base/"
rustc --edition 2021 -O "$base/check-packed.rs" -o "$base/check"
"$base/check" | tee "$base/kernels.log"
