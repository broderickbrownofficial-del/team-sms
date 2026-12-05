import http from "http";
import fs from "fs";
import path from "path";
const ROOT = process.argv[2];
const BASE = "/" + process.argv[3];
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".json": "application/json", ".txt": "text/plain" };
http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0].split("#")[0]);
  let status = 200;
  if (p === BASE || p === BASE + "/") p = "/index.html";
  else if (p.startsWith(BASE + "/")) p = p.slice(BASE.length);
  else { p = "/404.html"; status = 404; }
  let file = path.join(ROOT, p);
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    file = path.join(ROOT, "404.html");
    status = 404;
  }
  const body = fs.readFileSync(file);
  res.writeHead(status, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
  res.end(body);
}).listen(process.argv[4] || 4000, () => console.log("gh-style static server on :4000"));
