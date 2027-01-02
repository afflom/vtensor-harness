"""Serve the bundled chat assets on loopback. The image is outside the HTTP root."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
import webbrowser


class Site(SimpleHTTPRequestHandler):
    def send_head(self):
        if self.headers.get("Host") != self.server.origin:
            self.send_error(403)
            return
        path = Path(self.translate_path(self.path)).resolve()
        if not path.is_relative_to(self.directory):
            self.send_error(403)
            return
        return super().send_head()

    def list_directory(self, path):
        self.send_error(404)

    def end_headers(self):
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy", "connect-src 'self' blob: data:; frame-ancestors 'none'")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    root = Path(__file__).resolve().parent
    # Retain the OS-assigned origin so later launches see the same browser history.
    port_file = root / ".port"
    port = int(port_file.read_text()) if port_file.exists() else 0
    with ThreadingHTTPServer(("127.0.0.1", port), partial(Site, directory=root / "site")) as server:
        if not port:
            with port_file.open("x") as record:
                print(server.server_port, file=record)
        server.origin = "%s:%s" % server.server_address
        url = "http://" + server.origin + "/"
        print(url, flush=True)
        if "--no-browser" not in sys.argv:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
