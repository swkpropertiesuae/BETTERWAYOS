// Container entrypoint: expands the Secrets Manager JSON (injected by ECS as BW_SECRETS_JSON) into
// process.env, then starts the Next.js standalone server. Optional keys can be added or removed in
// Secrets Manager without changing the task definition. Variables already set win.
const raw = process.env.BW_SECRETS_JSON;
if (raw) {
  let secrets;
  try {
    secrets = JSON.parse(raw);
  } catch {
    console.error('BW_SECRETS_JSON is not valid JSON; refusing to start without secrets.');
    process.exit(1);
  }
  for (const [key, value] of Object.entries(secrets)) {
    if (process.env[key] === undefined && value !== null && value !== '') process.env[key] = String(value);
  }
  delete process.env.BW_SECRETS_JSON;
}
await import('./server.js');
