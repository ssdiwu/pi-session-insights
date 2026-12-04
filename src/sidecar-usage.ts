// Reconcile standalone session usage with the two published ledger formats.
import { rollupAuditUsage, type AuditUsageRecord } from "./audit-usage.ts";
import { rollupDteamUsage, type DteamUsageRecord } from "./dteam-usage.ts";
import { entryTimestamp, readUsage, sidecarSource, usageModel } from "./usage-rollup.ts";
import type { SessionEntry, TimeRange } from "./types.ts";

interface SidecarSession {
	header: { id?: string } | null;
	entries: SessionEntry[];
}

type AuditRow = Pick<AuditUsageRecord, "parentSessionId" | "scope" | "model" | "usage" | "dedupKey">;
type DteamRow = Pick<DteamUsageRecord, "parentSessionId" | "workerId" | "activeTier" | "model" | "usage" | "dedupKey">;

function auditKey(row: AuditRow): string {
	// dgoal's ledger stores the last response and the requested model alias.
	return JSON.stringify([row.parentSessionId, row.scope, readUsage(row.usage)]);
}

function workerKey(row: DteamRow): string {
	return JSON.stringify([row.parentSessionId, row.workerId, row.activeTier, row.model, readUsage(row.usage)]);
}

function hasUsage(usage: unknown): boolean {
	const u = (usage ?? {}) as Record<string, unknown>;
	const cost = (u.cost ?? {}) as Record<string, unknown>;
	const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
	return n(u.input) + n(u.output) + n(u.cacheRead) + n(u.cacheWrite) > 0 || n(cost.total) > 0;
}

function ledgerOnly<T extends { dedupKey: string; usage: unknown }>(sessionKeys: string[], ledgerRows: T[], keyFor: (row: T) => string): T[] {
	const remaining = new Map<string, number>();
	for (const key of sessionKeys) {
		remaining.set(key, (remaining.get(key) ?? 0) + 1);
	}

	// Counts keep distinct replies with identical billing fields separate.
	const seen = new Set<string>();
	return ledgerRows.filter((row) => {
		if (seen.has(row.dedupKey)) return false;
		seen.add(row.dedupKey);
		// dteam 对未计费/中断的零用量轮次也写账本，但这些轮次不会进入 Pi 会话统计；
		// 「仅账本」只展示真正有量的记录，避免面板出现 0 token 行。
		if (!hasUsage(row.usage)) return false;
		const key = keyFor(row);
		const count = remaining.get(key) ?? 0;
		if (count === 0) return true;
		remaining.set(key, count - 1);
		return false;
	});
}

export function summarizeSidecars(sessions: SidecarSession[], auditRecords: AuditUsageRecord[], dteamRecords: DteamUsageRecord[], range?: TimeRange) {
	const audits: AuditRow[] = [];
	const workers: DteamRow[] = [];
	const lastAuditResponses = new Map<string, { response: number; row: AuditRow }>();
	for (const { entries, header } of sessions) {
		for (const entry of entries) {
			const source = sidecarSource(entry);
			if (!source) continue;
			const timestamp = entryTimestamp(entry);
			if (range && (timestamp < range.since || timestamp >= range.until)) continue;
			const { provider, model } = usageModel(entry.provider, entry.model);
			const row = {
				parentSessionId: header?.id ?? "",
				model: `${provider}/${model}`,
				usage: readUsage(entry.usage),
			};
			if (source.type === "audit") {
				const audit = { ...row, scope: source.scope, dedupKey: String(audits.length) };
				audits.push(audit);
				const run = JSON.stringify([row.parentSessionId, source.scope, source.runId]);
				const last = lastAuditResponses.get(run);
				if (!last || source.response > last.response) lastAuditResponses.set(run, { response: source.response, row: audit });
			} else {
				workers.push({ ...row, workerId: source.workerId, activeTier: source.tier, dedupKey: String(workers.length) });
			}
		}
	}
	const auditUsage = rollupAuditUsage(audits);
	auditUsage.attemptCount = lastAuditResponses.size;
	return {
		auditUsage,
		dteamUsage: rollupDteamUsage(workers),
		auditLedgerOnly: rollupAuditUsage(ledgerOnly([...lastAuditResponses.values()].map(({ row }) => auditKey(row)), auditRecords, auditKey)),
		dteamLedgerOnly: rollupDteamUsage(ledgerOnly(workers.map(workerKey), dteamRecords, workerKey)),
	};
}
