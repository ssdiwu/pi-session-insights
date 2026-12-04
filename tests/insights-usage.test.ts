import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { buildRangeReport, buildReportForRequest } from "../src/insights.ts";
import type { SessionEntry, TimeRange } from "../src/types.ts";
import { messageTotal, rollupEntries, rollupSessions } from "../src/usage-rollup.ts";

const stamp = "2026-07-18T10:00:00.000Z";
const day: TimeRange = { label: "test day", since: Date.parse("2026-07-18"), until: Date.parse("2026-07-19") };
const amounts = (input: number, output: number, total: number) => ({
	input, output, cacheRead: 0, cacheWrite: 0, totalTokens: input + output, cost: { total },
});

function standalone(kind: string, usage: unknown, note?: string): SessionEntry {
	return { type: "usage", kind, provider: "fixture", model: "model", timestamp: stamp, usage, note };
}

test("仅缓存预热也计入日期、会话和模型，消息计数为零", () => {
	const entry = standalone("cache_warm", { ...amounts(0, 0, 0.125), cacheRead: 100, cacheWrite: 20 });
	const session = { file: "fixture.jsonl", header: { id: "session" }, entries: [entry] };
	const today = rollupSessions([session], day);
	assert.equal(today.stats.totalTokens, 120);
	assert.equal(today.stats.totalCost, 0.125);
	assert.equal(today.models[0].stats.totalTokens, 120);
	assert.equal(today.sessions.length, 1);
	assert.equal(today.standalone.cacheWarming.totalTokens, 120);
	assert.equal(messageTotal(today.stats), 0);
	assert.equal(rollupSessions([session], { ...day, until: Date.parse(stamp) }).stats.totalTokens, 0);
});

test("未知 kind 和非 dteam 的 subagent 都按普通独立用量聚合", () => {
	const { stats, models, standalone: details } = rollupEntries([
		standalone("future_kind", amounts(3, 2, 0.125), "dteam worker T1"),
		standalone("subagent", amounts(4, 1, 0.25), "custom worker"),
		standalone("dgoal_audit", amounts(1, 0, 0)),
	]);
	assert.equal(stats.totalTokens, 11);
	assert.equal(stats.totalCost, 0.375);
	assert.equal(models[0].stats.totalTokens, 11);
	assert.equal(details.other.totalTokens, 11);
});

test("缺失字段按零处理，合计由四个实际计数产生", () => {
	const { stats, models } = rollupEntries([
		standalone("custom", { input: 7, cacheWrite: 3, totalTokens: 999 }),
		standalone("custom", { cost: { total: 0.125 } }),
		standalone("custom", undefined),
	]);
	assert.equal(stats.totalTokens, 10);
	assert.equal(stats.totalCost, 0.125);
	assert.equal(models[0].stats.totalTokens, 10);
	assert.equal(stats.outputTokens, 0);
	assert.equal(stats.cacheReadTokens, 0);
});

test("助手、工具结果、压缩、分支摘要均计入用量", () => {
	const { stats, models } = rollupEntries([
		{ type: "message", message: { role: "assistant", provider: "fixture", model: "alias", responseModel: "resolved", usage: amounts(4, 2, 0.125) } },
		{ type: "message", message: { role: "toolResult", usage: amounts(1, 2, 0.125) } },
		{ type: "compaction", usage: amounts(3, 1, 0.125) },
		{ type: "branch_summary", usage: amounts(3, 2, 0.125) },
	]);
	assert.equal(stats.totalTokens, 18);
	assert.equal(stats.totalCost, 0.5);
	assert.equal(messageTotal(stats), 2);
	assert.equal(models.find(({ model }) => model === "summaries")?.stats.totalTokens, 12);
	assert.equal(models.find(({ model }) => model === "resolved")?.stats.totalTokens, 6);
});

async function inFixture(run: (dir: string) => Promise<void>) {
	const dir = await mkdtemp(join(tmpdir(), "pi-insights-usage-"));
	const previous = process.env.PI_CODING_AGENT_DIR;
	process.env.PI_CODING_AGENT_DIR = dir;
	try {
		await run(dir);
	} finally {
		if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
		else process.env.PI_CODING_AGENT_DIR = previous;
		await rm(dir, { recursive: true, force: true });
	}
}

function currentSession(entries: SessionEntry[]) {
	return {
		sessionManager: {
			getSessionId: () => "parent",
			getSessionName: () => "fixture",
			getEntries: () => entries,
			getBranch: () => [],
		},
	} as unknown as Parameters<typeof buildReportForRequest>[1];
}

test("仅 dteam subagent 且无账本时，当前会话从完整历史显示一次", async () => {
	await inFixture(async () => {
		const entries = [standalone("subagent", amounts(10, 2, 0.25), "dteam worker T1")];
		const report = await buildReportForRequest({ range: "session" }, currentSession(entries), "en");
		assert.equal(report.stats.totalTokens, 12);
		assert.equal(report.models.length, 0);
		assert.equal(report.dteamUsage?.totalTokens, 12);
		assert.equal(report.dteamUsage?.workerCount, 1);
		assert.match(report.body, /Included dteam workers: 1 workers · 1 responses · 12 tokens/);
	});
});

test("混合账本保留独有记录，逐笔去重并补齐缺失的原生记录", async () => {
	await inFixture(async (dir) => {
		const worker = amounts(5, 1, 0.125);
		const lastAudit = amounts(8, 2, 0.25);
		const entries = [
			standalone("subagent", worker, "dteam worker T1"),
			standalone("subagent", worker, "dteam worker T1"),
			standalone("subagent", amounts(1, 1, 0.125), "dteam other T2"),
			standalone("dgoal_audit", amounts(2, 1, 0.125), "phase_check run #1"),
			standalone("dgoal_audit", lastAudit, "phase_check run #2"),
			standalone("cache_warm", { cacheRead: 25, cost: { total: 0.125 } }),
		];
		const dteam = { version: 1, timestamp: stamp, parentSessionId: "parent", workerId: "worker", activeTier: "T1", model: "fixture/model", usage: worker };
		const audit = { timestamp: stamp, parentSessionId: "parent", scope: "phase", model: "current-session", usage: lastAudit, dedupKey: "audit" };
		await writeFile(join(dir, "dteam-usage.jsonl"), [
			{ ...dteam, dedupKey: "a" }, { ...dteam, dedupKey: "a" }, { ...dteam, dedupKey: "b" }, { ...dteam, dedupKey: "c" },
			{ ...dteam, parentSessionId: "another-session", dedupKey: "d" },
		].map((row) => JSON.stringify(row)).join("\n"));
		await writeFile(join(dir, "audit-usage.jsonl"), JSON.stringify(audit));
		const report = await buildReportForRequest({ range: "session" }, currentSession(entries), "en");
		assert.equal(report.stats.totalTokens, 52);
		assert.equal(report.stats.totalCost, 0.875);
		assert.equal(report.models[0].stats.totalTokens, 25);
		assert.equal(report.dteamUsage?.totalTokens, 14);
		assert.equal(report.auditUsage?.totalTokens, 13);
		assert.equal(report.auditUsage?.attemptCount, 1);
		assert.equal(report.auditLedgerOnly?.recordCount, 0);
		assert.equal(report.dteamLedgerOnly?.totalTokens, 6);
		assert.match(report.body, /cache warming\): 25 tokens/);
		assert.match(report.body, /dteam workers \(ledger only\): 1 workers · 1 responses · 6 tokens/);

		await writeFile(join(dir, "fixture.jsonl"), [
			{ type: "session", id: "parent", timestamp: stamp },
			...entries,
			{ ...standalone("cache_warm", { cacheRead: 999 }), timestamp: "2026-07-19T00:00:00.000Z" },
		].map((row) => JSON.stringify(row)).join("\n"));
		const rangeContext = { sessionManager: { getCustomSessionDir: () => dir } } as unknown as Parameters<typeof buildRangeReport>[2];
		const rangeReport = await buildRangeReport(day, "en", rangeContext);
		assert.equal(rangeReport.stats.totalTokens, report.stats.totalTokens);
		assert.equal(rangeReport.dteamUsage?.totalTokens, report.dteamUsage?.totalTokens);
		assert.equal(rangeReport.auditUsage?.totalTokens, report.auditUsage?.totalTokens);
		assert.equal(rangeReport.dteamLedgerOnly?.totalTokens, 12);
	});
});
