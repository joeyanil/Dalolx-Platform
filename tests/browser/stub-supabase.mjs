// Minimal offline stand-in for the Supabase REST API so the public pages can render in a sandbox: every GET answers `[]`.
import { createServer } from "node:http";
const port = Number(process.env.STUB_PORT ?? 54321);
createServer((req, res) => {
  res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*" });
  res.end(req.method === "OPTIONS" ? "" : "[]");
}).listen(port, "127.0.0.1", () => console.log(`stub supabase on ${port}`));
