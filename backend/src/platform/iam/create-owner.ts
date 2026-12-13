/**
 * Creates the first Owner account. Run once, by the owner, on the server:
 *   npm run create-owner
 * The password is typed in the terminal (hidden) and is never stored in plain text.
 */
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "../database/schema/index.js";
import { uuidv7 } from "../uuid.js";
import { hashPassword, passwordSchema } from "./auth.js";

const OWNER_ROLE_ID = "00000000-0000-7000-8000-000000000101";

async function askHidden(question: string): Promise<string> {
  stdout.write(question);
  stdin.setRawMode?.(true);
  stdin.resume();
  let value = "";
  return new Promise((resolve) => {
    const onData = (buf: Buffer) => {
      for (const ch of buf.toString("utf8")) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode?.(false);
          stdin.pause();
          stdin.off("data", onData);
          stdout.write("\n");
          resolve(value);
          return;
        }
        if (ch === "\u0003") process.exit(1);
        if (ch === "\u007f") value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 1 });
const db = drizzle(pool, { schema });
try {
  const owners = await db.select().from(schema.userRoles).where(eq(schema.userRoles.roleId, OWNER_ROLE_ID));
  if (owners.length > 0) {
    console.error("An Owner account already exists. Add other users from inside IBMS.");
    process.exitCode = 1;
  } else {
    const rl = createInterface({ input: stdin, output: stdout });
    const username = (await rl.question("Owner username: ")).trim();
    const fullName = (await rl.question("Full name: ")).trim();
    rl.close();
    const password = await askHidden("Password (min 10 characters): ");
    const again = await askHidden("Repeat password: ");
    const check = passwordSchema.safeParse(password);
    if (!username || !fullName) throw new Error("Username and full name are required");
    if (password !== again) throw new Error("Passwords do not match");
    if (!check.success) throw new Error(check.error.issues[0]?.message ?? "Weak password");
    const id = uuidv7();
    await db.transaction(async (tx) => {
      await tx.insert(schema.users).values({ id, username, fullName, passwordHash: await hashPassword(password) });
      await tx.insert(schema.userRoles).values({ userId: id, roleId: OWNER_ROLE_ID });
      await tx.insert(schema.auditLogs).values({ userId: id, action: "OWNER_CREATED", entityType: "user", entityId: id, after: { username, fullName } });
    });
    console.log(`Owner account "${username}" created.`);
  }
} finally {
  await pool.end();
}
