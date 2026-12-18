// Deploys the built site to Cloudflare Workers with its D1 database.
// Run after `npm run build`, with CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID
// set. The first run creates the database, the reminder keys and the
// five-minute reminder schedule. Later runs only apply new migrations and deploy.
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { webcrypto, randomBytes } from "node:crypto";

const WORKER = process.env.GROVE_WORKER_NAME || "habit-grove";
const DATABASE = process.env.GROVE_DATABASE_NAME || "habit-grove";
const CONFIG = "dist/server/wrangler.json";
const wrangler = "node_modules/wrangler/bin/wrangler.js";

for (const name of ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"]) {
  if (!process.env[name]) {
    console.error(`${name} is not set. Add it under Settings → Secrets and variables → Actions.`);
    process.exit(1);
  }
}

function run(args, input) {
  return execFileSync(process.execPath, [wrangler, ...args], {
    encoding: "utf8",
    input,
    stdio: [input === undefined ? "inherit" : "pipe", "pipe", "inherit"],
  });
}
const json = (text) => JSON.parse(text.slice(text.search(/[[{]/)));

// 1. Find or create the database.
let database = json(run(["d1", "list", "--json"])).find((db) => db.name === DATABASE);
if (!database) {
  console.log(`Creating D1 database ${DATABASE}…`);
  run(["d1", "create", DATABASE]);
  database = json(run(["d1", "list", "--json"])).find((db) => db.name === DATABASE);
}
if (!database?.uuid) throw Error(`Could not find the ${DATABASE} database after creating it.`);

// 2. Point the generated config at this account's database and schedule.
const config = JSON.parse(readFileSync(CONFIG, "utf8"));
Object.assign(config, {
  name: WORKER,
  topLevelName: WORKER,
  workers_dev: true,
  triggers: { crons: ["*/5 * * * *"] },
  vars: { ...config.vars, PLATFORM_IDENTITY: "off" },
  d1_databases: [{
    binding: "DB",
    database_name: DATABASE,
    database_id: database.uuid,
    migrations_dir: "../../drizzle",
  }],
});
writeFileSync(CONFIG, JSON.stringify(config, null, 2));

// 3. Bring the database schema up to date, then deploy.
run(["d1", "migrations", "apply", DATABASE, "--remote", "--config", CONFIG], "y\n");
const deployed = run(["deploy", "--config", CONFIG]);
process.stdout.write(deployed);
const url = deployed.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/)?.[0];

// 4. Create the reminder keys once. Existing values are never replaced, so
// phones that already enabled alerts keep working.
const secrets = new Set(json(run(["secret", "list", "--name", WORKER, "--format", "json"])).map((s) => s.name));
if (!secrets.has("REMINDER_VAPID_JWK")) {
  const pair = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await webcrypto.subtle.exportKey("jwk", pair.privateKey);
  run(["secret", "put", "REMINDER_VAPID_JWK", "--name", WORKER], JSON.stringify(jwk));
  console.log("Created the reminder signing key.");
}
if (!secrets.has("REMINDER_SCHEDULER_TOKEN")) {
  run(["secret", "put", "REMINDER_SCHEDULER_TOKEN", "--name", WORKER], randomBytes(32).toString("hex"));
  console.log("Created the reminder schedule token.");
}

console.log(url ? `\nHabit Grove is live at ${url}` : "\nDeployed.");
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    url ? `### Habit Grove is live\n\n${url}\n` : "### Habit Grove deployed\n");
