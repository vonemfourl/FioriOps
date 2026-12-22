// Records every way out of the process while a test runs: requests, sockets,
// processes and secrets. Only `git` may be started; nothing else may happen.
const cp = require("node:child_process"),
  http = require("node:http"),
  https = require("node:https"),
  net = require("node:net"),
  tls = require("node:tls");

function tripwire(t) {
  const seen = { network: [], secrets: [], spawn: [] };
  const restore = [];
  const wrap = (o, name, f) => {
    const real = o[name];
    o[name] = f(real);
    restore.push(() => (o[name] = real));
  };
  for (const [o, name] of [
    [https, "request"],
    [https, "get"],
    [http, "request"],
    [http, "get"],
    [net, "connect"],
    [tls, "connect"],
    [globalThis, "fetch"],
  ])
    wrap(o, name, () => () => {
      seen.network.push(name);
      throw Error("Network call in an offline test: " + name);
    });
  for (const name of [
    "execFile",
    "execFileSync",
    "spawn",
    "spawnSync",
    "exec",
    "execSync",
    "fork",
  ])
    wrap(cp, name, (real) => (cmd, ...args) => {
      if (cmd === "git") return real(cmd, ...args);
      seen.spawn.push(cmd);
      throw Error("Process in an offline test: " + cmd);
    });
  t.after(() => restore.forEach((f) => f()));
  /** Counts the calls to an editor's SecretStorage. */
  const watch = (ed) => {
    for (const name of ["get", "store", "delete"]) {
      const real = ed.ctx.secrets[name];
      ed.ctx.secrets[name] = (k, ...r) => {
        seen.secrets.push(name + " " + k);
        return real(k, ...r);
      };
    }
    return ed;
  };
  return { seen, watch, quiet: { network: [], secrets: [], spawn: [] } };
}
module.exports = { tripwire };
