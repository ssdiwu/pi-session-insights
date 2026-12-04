// 旁路账本路径跟随当前 agent 目录（--agent-dir / PI_CODING_AGENT_DIR）。

import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";

import { getDefaultAuditUsagePath } from "../src/audit-usage.ts";
import { getDefaultDteamUsagePath } from "../src/dteam-usage.ts";

test("旁路账本默认放在给定 agent 目录下", () => {
	assert.equal(getDefaultAuditUsagePath("/tmp/profile-x/agent"), join("/tmp/profile-x/agent", "audit-usage.jsonl"));
	assert.equal(getDefaultDteamUsagePath("/tmp/profile-x/agent"), join("/tmp/profile-x/agent", "dteam-usage.jsonl"));
});

test("旁路账本跟随 PI_CODING_AGENT_DIR，而不是硬编码 ~/.pi/agent", () => {
	const previous = process.env.PI_CODING_AGENT_DIR;
	process.env.PI_CODING_AGENT_DIR = "/tmp/profile-y/agent";
	try {
		assert.equal(getDefaultAuditUsagePath(), join("/tmp/profile-y/agent", "audit-usage.jsonl"));
		assert.equal(getDefaultDteamUsagePath(), join("/tmp/profile-y/agent", "dteam-usage.jsonl"));
	} finally {
		if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
		else process.env.PI_CODING_AGENT_DIR = previous;
	}
});
