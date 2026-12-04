import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { SessionManager } from "@earendil-works/pi-coding-agent";
import test from "node:test";
import { parseSessionJsonl, resolveSessionRoot, scanSessions } from "../src/session-scan.ts";

test("scan the configured session root with Pi precedence", async () => {
	const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "pi-session-root-"));
	const agentDir = path.join(cwd, "agent");
	const savedAgent = process.env.PI_CODING_AGENT_DIR;
	const savedSessions = process.env.PI_CODING_AGENT_SESSION_DIR;
	try {
		delete process.env.PI_CODING_AGENT_SESSION_DIR;
		process.env.PI_CODING_AGENT_DIR = agentDir;
		const options = { cwd, args: [] };
		assert.equal(resolveSessionRoot({ ...options, agentDir: cwd }), path.join(cwd, "sessions"));
		assert.equal(resolveSessionRoot(options), path.join(agentDir, "sessions"));
		assert.deepEqual((await scanSessions({ sessionRoot: resolveSessionRoot(options) })).files, []);
		await fs.mkdir(agentDir);
		await fs.writeFile(path.join(agentDir, "settings.json"), JSON.stringify({ sessionDir: "history" }));
		assert.equal(resolveSessionRoot(options), path.join(cwd, "history"));
		process.env.PI_CODING_AGENT_SESSION_DIR = "env";
		assert.equal(resolveSessionRoot(options), path.join(cwd, "env"));
		const cli = { ...options, args: ["--session-dir", "cli"] };
		assert.equal(resolveSessionRoot(cli), path.join(cwd, "cli"));
		assert.equal(resolveSessionRoot({ ...cli, sessionRoot: cwd }), cwd);
		const history = path.join(cwd, "sdk-history");
		const manager = SessionManager.create(cwd, history);
		assert.equal(resolveSessionRoot({ ...options, sessionManager: manager }), history);
		assert.equal(resolveSessionRoot({ sessionManager: manager, sessionRoot: cwd }), cwd);
	} finally {
		if (savedAgent === undefined) delete process.env.PI_CODING_AGENT_DIR;
		else process.env.PI_CODING_AGENT_DIR = savedAgent;
		if (savedSessions === undefined) delete process.env.PI_CODING_AGENT_SESSION_DIR;
		else process.env.PI_CODING_AGENT_SESSION_DIR = savedSessions;
		await fs.rm(cwd, { recursive: true, force: true });
	}
});

test("standalone usage is parsed alongside conversation messages", () => {
	const message = { type: "message", message: { role: "assistant", usage: { totalTokens: 3 } } };
	const usage = { type: "usage", kind: "cache_warm", usage: { totalTokens: 100 } };
	const parsed = parseSessionJsonl([usage, message].map(entry => JSON.stringify(entry)).join("\n"));
	assert.deepEqual(parsed.errors, []);
	assert.deepEqual(parsed.entries, [usage, message]);
});
