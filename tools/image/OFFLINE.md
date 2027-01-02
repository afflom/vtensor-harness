# Prism offline

From this folder run `python3 start.py`. Keep the launcher running while using the chat. In the browser choose **Open Prism folder**, then select the **model** subfolder beside this file. The first visit may reload the application to activate offline support. If it reloads, choose **Open Prism folder** again. Wait for **Running locally** before sending a message. On reload, grant access to the folder again. Stop the launcher with Ctrl+C.

The launcher only serves the app on loopback. Inference runs in the browser. Use a browser with WebAssembly SIMD, shared memory and service workers. The model folder is outside the HTTP root. Initial setup and chat work without an internet connection. The separate download control in the shared Pages UI is unnecessary.

Keep the entire folder together. The model consists of `model/prism.img`, `model/site/headers.bin` and `model/site/catalog.json`. The browser-only encoder leaves unused image regions empty. This file is for browser inference and cannot serve as boot firmware. A package assembled with the share command uses a hard link to an existing volume. Treat that file as immutable. A second name for the same file provides no backup.

After a transfer use the corresponding trusted vtensor-harness checkout to run `node tools/image/check.mjs /path/to/Prism-offline/model`. Both original checkpoint digests must match. Retain independent recovery media. The certificate in the folder is informational.
