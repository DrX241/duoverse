import { loadConfig } from "./config";
import { buildApp } from "./app";

const config = loadConfig();
const built = await buildApp(config);
await built.app.listen({ port: config.PORT, host: config.HOST });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    built.app.log.info({ signal }, "shutting down");
    await built.close();
    process.exit(0);
  });
}
