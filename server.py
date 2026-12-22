import gzip
import mimetypes
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).parent / 'public'
PORT = int(os.environ.get('PORT', '4173'))
COMPRESSIBLE = {'.html', '.css', '.js', '.json', '.txt', '.svg'}

class BibleHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()

    def send_head(self):
        path = self.translate_path(self.path)
        if os.path.isdir(path):
            path = os.path.join(path, 'index.html')
        if not os.path.exists(path) or not os.path.isfile(path):
            path = str(ROOT / 'index.html')
        ext = Path(path).suffix.lower()
        try:
            data = Path(path).read_bytes()
        except OSError:
            self.send_error(404)
            return None
        ctype = mimetypes.guess_type(path)[0] or 'application/octet-stream'
        if ext in {'.html', '.css', '.js', '.json', '.txt'}:
            ctype += '; charset=utf-8'
        accept = self.headers.get('Accept-Encoding', '')
        if ext in COMPRESSIBLE and 'gzip' in accept and len(data) > 1024:
            data = gzip.compress(data, compresslevel=6)
            self.send_response(200)
            self.send_header('Content-Type', ctype)
            self.send_header('Content-Encoding', 'gzip')
            self.send_header('Vary', 'Accept-Encoding')
        else:
            self.send_response(200)
            self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-cache' if ext in {'.html', '.css', '.js', '.json'} else 'public, max-age=3600')
        self.end_headers()
        import io
        return io.BytesIO(data)

    def log_message(self, fmt, *args):
        print('%s - %s' % (self.address_string(), fmt % args))

if __name__ == '__main__':
    server = ThreadingHTTPServer(('0.0.0.0', PORT), BibleHandler)
    print(f'Bible app listening on {PORT}', flush=True)
    server.serve_forever()
