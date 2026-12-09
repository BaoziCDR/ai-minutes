const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { parse } = require("smol-toml");

function codexLaunch(env = process.env) {
  const home = env.CODEX_HOME || path.join(os.homedir(), ".codex");
  let config = {};
  try {
    config = parse(fs.readFileSync(path.join(home, "config.toml"), "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT")
      throw Error(
        "无法读取 Codex 的 config.toml，请检查文件权限和 TOML 格式。",
      );
  }
  const profile = config.profiles?.[config.profile];
  const providerId = profile?.model_provider ?? config.model_provider;
  const provider =
    profile?.model_providers?.[providerId] ??
    config.model_providers?.[providerId];

  // Codex resolves the URL and credentials itself. Pass only the environment
  // it needs, including keys explicitly named by the selected provider.
  const names = [
    "HOME",
    "USER",
    "LOGNAME",
    "SHELL",
    "TMPDIR",
    "LANG",
    "LC_ALL",
    "CODEX_HOME",
    "SYSTEMROOT",
    "OPENAI_API_KEY",
    "OPENAI_BASE_URL",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "ALL_PROXY",
    "NO_PROXY",
    "http_proxy",
    "https_proxy",
    "all_proxy",
    "no_proxy",
    provider?.env_key,
    ...Object.values(provider?.env_http_headers || {}),
  ];
  const childEnv = Object.fromEntries(
    names
      .filter((name) => typeof name === "string" && env[name] !== undefined)
      .map((name) => [name, env[name]]),
  );
  childEnv.PATH =
    "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:" + (env.PATH || "");

  // Codex merges tables, so an empty mcp_servers override would leave
  // configured servers active. Disable each server for this invocation.
  const servers = { ...config.mcp_servers, ...profile?.mcp_servers };
  const args = Object.keys(servers).length
    ? [
        "-c",
        "mcp_servers={" +
          Object.keys(servers)
            .map((name) => JSON.stringify(name) + "={enabled=false}")
            .join(",") +
          "}",
      ]
    : [];
  return { env: childEnv, args };
}

module.exports = { codexLaunch };
