// 「仅账本」不展示零用量记录；账本 totalTokens 恒按四项之和，与 Pi 的 usage-totals 一致。

import assert from "node:assert/strict";
import { test } from "node:test";

import { rollupAuditUsage } from "../src/audit-usage.ts";
import { rollupDteamUsage } from "../src/dteam-usage.ts";
import { summarizeSidecars } from "../src/sidecar-usage.ts";

test("账本 totalTokens 不信任行内字段，恒按四项之和", () => {
	const audit = rollupAuditUsage([{ dedupKey: "a", model: "p/m", usage: { input: 3, output: 2, cacheRead: 0, cacheWrite: 0, totalTokens: 999, cost: { total: 0.01 } } }]);
	assert.equal(audit.totalTokens, 5);
	const dteam = rollupDteamUsage([{ dedupKey: "w", model: "p/m", workerId: "w1", activeTier: "T1", usage: { input: 3, output: 2, cacheRead: 0, cacheWrite: 0, totalTokens: 999, cost: { total: 0.01 } } }]);
	assert.equal(dteam.totalTokens, 5);
});

test("dteam 零用量账本行不进入「仅账本」", () => {
	const ledger = [
		{ dedupKey: "1", model: "p/m", workerId: "w1", activeTier: "T1", usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { total: 0 } } },
		{ dedupKey: "2", model: "p/m", workerId: "w2", activeTier: "T2", usage: { input: 4, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 5, cost: { total: 0.02 } } },
	];
	const result = summarizeSidecars([], [], ledger as never);
	assert.equal(result.dteamLedgerOnly.recordCount, 1);
	assert.equal(result.dteamLedgerOnly.totalTokens, 5);
	assert.equal(result.dteamLedgerOnly.totalCost, 0.02);
});
