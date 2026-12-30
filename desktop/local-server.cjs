const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2"
};

function createLocalServer({ appRoot, backendOrigin }) {
  const root = path.resolve(appRoot);
  const upstream = new URL(backendOrigin);

  return http.createServer(async (req, res) => {
    const requestUrl = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = decodeURIComponent(requestUrl.pathname);

    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");

    if (pathname.startsWith("/api/")) {
      if (!["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].includes(req.method || "GET")) {
        res.writeHead(405).end("Method not allowed");
        return;
      }

      try {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const body = chunks.length ? Buffer.concat(chunks) : undefined;
        const headers = new Headers();
        for (const name of ["accept", "content-type", "cookie"]) {
          const value = req.headers[name];
          if (value) headers.set(name, Array.isArray(value) ? value.join("; ") : value);
        }

        const upstreamUrl = new URL(pathname + requestUrl.search, upstream);
        const response = await fetch(upstreamUrl, {
          method: req.method,
          headers,
          body: ["GET", "HEAD"].includes(req.method || "GET") ? undefined : body,
          redirect: "manual"
        });

        const responseHeaders = {};
        for (const [name, value] of response.headers) {
          if (!["content-encoding", "content-length", "transfer-encoding", "set-cookie"].includes(name.toLowerCase())) {
            responseHeaders[name] = value;
          }
        }
        const cookies = response.headers.getSetCookie?.() || [];
        if (cookies.length) responseHeaders["Set-Cookie"] = cookies;
        if (responseHeaders.location?.startsWith(upstream.origin)) {
          responseHeaders.location = responseHeaders.location.replace(upstream.origin, "");
        }
        res.writeHead(response.status, responseHeaders);
        if (req.method === "HEAD" || response.status === 204 || response.status === 304) {
          res.end();
        } else {
          res.end(Buffer.from(await response.arrayBuffer()));
        }
      } catch (error) {
        res.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "Genesis backend unavailable", detail: error.message }));
      }
      return;
    }

    if (!["GET", "HEAD"].includes(req.method || "GET")) {
      res.writeHead(405).end("Method not allowed");
      return;
    }

    const relative = pathname === "/" ? "pos.html" : pathname.replace(/^\/+/, "");
    if (relative.split(/[\\/]/).some(part => !part || part === "." || part === "..")) {
      res.writeHead(400).end("Invalid path");
      return;
    }

    const filePath = path.resolve(root, relative);
    if (!filePath.startsWith(root + path.sep)) {
      res.writeHead(403).end("Forbidden");
      return;
    }

    const extension = path.extname(filePath).toLowerCase();
    if (!MIME[extension]) {
      res.writeHead(404).end("Not found");
      return;
    }

    try {
      const stat = await fs.promises.stat(filePath);
      if (!stat.isFile()) throw new Error("Not a file");
      res.writeHead(200, {
        "Content-Type": MIME[extension],
        "Content-Length": stat.size,
        "Cache-Control": "no-store"
      });
      if (req.method === "HEAD") res.end();
      else fs.createReadStream(filePath).pipe(res);
    } catch {
      res.writeHead(404).end("Not found");
    }
  });
}

function listenLocal(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve(server.address());
    });
  });
}

module.exports = { createLocalServer, listenLocal };
