const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { findCodex } = require("../electron/codex-models.cjs");
const { generate } = require("../electron/summary.cjs");

test(
  "Codex generation uses the configured Responses provider and credential",
  {
    skip: !fs.existsSync(findCodex()),
  },
  async (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "ai-minutes-provider-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const input = path.join(root, "input");
    fs.mkdirSync(input);
    const summary = {
      overview: "模拟纪要",
      topics: [],
      decisions: [],
      actions: [],
      openQuestions: [],
      mindmap: { title: "测试", branches: [] },
    };
    let request;
    const server = http.createServer(async (req, res) => {
      let body = "";
      for await (const chunk of req) body += chunk;
      if (req.url !== "/v1/responses") {
        res.writeHead(404).end();
        return;
      }
      request = { auth: req.headers.authorization, body: JSON.parse(body) };
      const message = {
        type: "message",
        id: "msg_fixture",
        role: "assistant",
        status: "completed",
        content: [
          {
            type: "output_text",
            text: JSON.stringify(summary),
            annotations: [],
          },
        ],
      };
      const events = [
        {
          type: "response.created",
          response: { id: "resp_fixture", status: "in_progress", output: [] },
        },
        { type: "response.output_item.done", output_index: 0, item: message },
        {
          type: "response.completed",
          response: {
            id: "resp_fixture",
            status: "completed",
            output: [message],
          },
        },
      ];
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.end(
        events.map((e) => "data: " + JSON.stringify(e) + "\n\n").join(""),
      );
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => server.close());
    const marker = path.join(root, "mcp-started");
    fs.writeFileSync(
      path.join(root, "config.toml"),
      [
        'model_provider="local-fixture"',
        'sandbox_mode="danger-full-access"',
        "[model_providers.local-fixture]",
        'name="local fixture"',
        'wire_api="responses"',
        'base_url="http://127.0.0.1:' + server.address().port + '/v1"',
        'env_key="AI_MINUTES_FIXTURE_KEY"',
        "request_max_retries=0",
        "stream_max_retries=0",
        "[mcp_servers.fixture]",
        'command="/usr/bin/touch"',
        "args=[" + JSON.stringify(marker) + "]",
      ].join("\n"),
    );
    const env = {
      CODEX_HOME: root,
      AI_MINUTES_FIXTURE_KEY: "fixture-token",
      NO_PROXY: "127.0.0.1",
      no_proxy: "127.0.0.1",
    };
    for (const [key, value] of Object.entries(env)) {
      const previous = process.env[key];
      process.env[key] = value;
      t.after(() => {
        if (previous === undefined) delete process.env[key];
        else process.env[key] = previous;
      });
    }
    const task = generate(
      {
        title: "虚构会议",
        speakers: {},
        segments: [],
        annotations: [],
        gaps: [],
      },
      { codexPath: findCodex(), codexModel: "gpt-6.2-astra" },
      input,
      () => {},
    );
    const timer = setTimeout(task.cancel, 20000);
    t.after(() => clearTimeout(timer));
    assert.deepEqual(await task.promise, summary);
    assert.equal(request.auth, "Bearer fixture-token");
    assert.match(JSON.stringify(request.body.input), /虚构会议/);
    assert.equal(fs.existsSync(marker), false);
  },
);
