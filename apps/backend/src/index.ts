import { loadConfig } from "./config.ts";
import { createContainer } from "./container.ts";

const config = loadConfig();
const { app, websocket } = await createContainer(config);

const server = Bun.serve({
  port: config.PORT,
  fetch: app.fetch,
  websocket,
});

console.log(`[backend] listening on http://localhost:${server.port}`);
