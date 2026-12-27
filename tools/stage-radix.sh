patch --batch --fuzz=0 -d "$src" -p1 < tools/radix.patch
cp prism/products/radix.rs "$src/"
