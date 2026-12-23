const fs = require("node:fs");
const { spawnSync } = require("node:child_process");

function fail(message) {
  console.error(message);
  process.exit(1);
}

const [uri, password] = fs.readFileSync(0, "utf8").split("\n");
if (!password || !URL.canParse(uri)) fail("A Supabase URI and password are required.");
const url = new URL(uri);
const direct =
  /^db\.[a-z0-9]+\.supabase\.co$/.test(url.hostname) && /^[a-zA-Z0-9_-]+$/.test(url.username);
const pooled =
  /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) &&
  /^[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(url.username);
if (
  !["postgres:", "postgresql:"].includes(url.protocol) ||
  url.port !== "5432" ||
  url.pathname !== "/postgres" ||
  !(direct || pooled)
) {
  fail("Use the Supabase Direct connection or Session pooler URI on port 5432.");
}
url.password = encodeURIComponent(password);
url.search = "?sslmode=require&schema=vaultr";
url.hash = "";

if (!fs.existsSync(".env"))
  fail("Copy .env.example to .env and set your JWT and encryption secrets first.");
const original = fs.readFileSync(".env", "utf8");
if (original.match(/^DATABASE_URL=.*$/gm)?.length !== 1)
  fail("Expected one DATABASE_URL line in .env.");
const expected = require("node:util").parseEnv(original).SUPABASE_PROJECT_REF;
const project = direct ? url.hostname.split(".")[1] : url.username.split(".")[1];
if (expected && project !== expected) {
  fail(
    "Wrong Supabase project. Use the connection URI for " +
      expected +
      " or update SUPABASE_PROJECT_REF in .env.",
  );
}
const result = spawnSync("prisma", ["migrate", "deploy"], {
  env: { ...process.env, DATABASE_URL: url.href },
  stdio: "inherit",
});
if (result.status !== 0) fail("Migration failed. Local .env unchanged.");
if (fs.readFileSync(".env", "utf8") !== original)
  fail("Migration completed but .env changed. Run setup again.");
const updated = original.replace(/^DATABASE_URL=.*$/m, () => 'DATABASE_URL="' + url.href + '"');
fs.chmodSync(".env", 0o600);
fs.writeFileSync(".env", updated);
console.log("Supabase migrations applied. Restart the API to load .env.");
