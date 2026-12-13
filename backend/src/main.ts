import { createApp } from "./app.js";

const app = await createApp();
const port = Number(process.env.PORT ?? 4000);
await app.listen(port, "127.0.0.1");
console.log(`IBMS API listening on http://127.0.0.1:${port}/api`);
