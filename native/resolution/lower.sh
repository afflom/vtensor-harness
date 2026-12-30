# The provider admits a complete dense score plane before dispatch.
patch --batch --fuzz=0 -d "$src" -p1 < native/resolution/runner.diff
