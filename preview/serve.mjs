import * as fs from "fs";
import * as http from "http";
import * as path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, "dist");
const HOST = "127.0.0.1";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

function parsePort(argv) {
  const idx = argv.indexOf("--port");
  if (idx !== -1 && argv[idx + 1] !== undefined) {
    const parsed = Number(argv[idx + 1]);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 65535) {
      return parsed;
    }
  }
  if (process.env.PREVIEW_PORT !== undefined && process.env.PREVIEW_PORT !== "") {
    const parsed = Number(process.env.PREVIEW_PORT);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 65535) {
      return parsed;
    }
  }
  return 4179;
}

export function resolveSafeDistPath(rawUrlPath, distDir = DIST_DIR) {
  let pathname = String(rawUrlPath ?? "/").split("?")[0].split("#")[0];
  if (pathname.includes("\0")) {
    return { status: 403, filePath: null };
  }

  // Decode repeatedly (up to 3 passes) to catch double-encoded traversal like %252e%252e
  let decoded = pathname;
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      return { status: 400, filePath: null };
    }
  }

  if (decoded.includes("\0")) {
    return { status: 403, filePath: null };
  }

  // Normalize Windows backslashes before checking traversal segments
  const slashNorm = decoded.replace(/\\/g, "/");
  const segments = slashNorm.split("/");
  if (segments.some((seg) => seg === "..")) {
    return { status: 403, filePath: null };
  }

  const relative = slashNorm === "/" ? "index.html" : slashNorm.replace(/^\/+/, "");
  const rootResolved = path.resolve(distDir);
  const fullPath = path.resolve(rootResolved, relative);

  if (
    fullPath !== rootResolved &&
    !fullPath.startsWith(rootResolved + path.sep)
  ) {
    return { status: 403, filePath: null };
  }

  return { status: 200, filePath: fullPath };
}

export function startPreviewServer({ port = 4179, distDir = DIST_DIR } = {}) {
  const server = http.createServer((req, res) => {
    const method = req.method || "GET";
    if (method !== "GET" && method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Method Not Allowed");
      return;
    }

    const { status, filePath } = resolveSafeDistPath(req.url || "/", distDir);
    if (status !== 200 || !filePath) {
      res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(status === 403 ? "Forbidden" : "Bad Request");
      return;
    }

    let targetPath = filePath;
    try {
      if (fs.existsSync(targetPath) && fs.statSync(targetPath).isDirectory()) {
        targetPath = path.join(targetPath, "index.html");
      }
      if (!fs.existsSync(targetPath)) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }

      const ext = path.extname(targetPath).toLowerCase();
      const contentType = MIME_TYPES[ext] || "application/octet-stream";
      const data = fs.readFileSync(targetPath);
      res.writeHead(200, {
        "Content-Type": contentType,
        "Cache-Control": "no-store"
      });
      if (method === "HEAD") {
        res.end();
      } else {
        res.end(data);
      }
    } catch {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Internal Server Error");
    }
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, HOST, () => {
      const addr = server.address();
      const actualPort = typeof addr === "object" && addr ? addr.port : port;
      const url = `http://${HOST}:${actualPort}`;
      resolve({ server, port: actualPort, url });
    });
  });
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  const port = parsePort(process.argv.slice(2));
  const { server, url } = await startPreviewServer({ port });
  console.log(`CareerDrill Preview Sandbox listening at ${url}`);

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1000).unref();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
