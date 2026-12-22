// Neon Functions girişi: gelen isteği aynı işlem içindeki sunucuya aktarır.
import { server } from "./server.js";

const port = new Promise(ok => server.listen(0, "127.0.0.1", () => ok(server.address().port)));
const handler = {
  async fetch(request) {
    const u = new URL(request.url), headers = {};
    for (const k of ["authorization", "content-type", "x-file-name", "range"]) if (request.headers.get(k)) headers[k] = request.headers.get(k);
    if (request.headers.get("content-length")) headers["x-size"] = request.headers.get("content-length");
    const r = await fetch(`http://127.0.0.1:${await port}${u.pathname}${u.search}`, { method: request.method, headers, body: request.body, duplex: "half", redirect: "manual" });
    const out = new Headers(r.headers);
    for (const k of ["connection", "keep-alive", "transfer-encoding"]) out.delete(k);
    return new Response(r.body, { status: r.status, headers: out });
  }
};
export default handler;
