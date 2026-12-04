// K0 量纲聚合层（迁移自 token-stats，改为纯函数 + typed）。
// 不读文件（文件由 session-scan 异步读好），只做内存聚合，便于单元测试。
// 按使用记录的时间戳归属 token/cost，按 provider/model 分组。

import type { ModelRollup, SessionEntry, SessionFile, SessionRollup, StandaloneUsage, TimeRange, TokenStats } from "./types.ts";

export function asNumber(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function countToolCalls(content: unknown): number {
	if (!Array.isArray(content)) return 0;
	return content.filter((block) => block && typeof block === "object" && (block as { type?: string }).type === "toolCall").length;
}

export function entryTimestamp(entry: SessionEntry): number {
	const messageTimestamp = entry?.message?.timestamp;
	if (typeof messageTimestamp === "number" && Number.isFinite(messageTimestamp) && messageTimestamp > 0) return messageTimestamp;
	if (messageTimestamp) {
		const parsedMessageTimestamp = new Date(messageTimestamp).getTime();
		if (Number.isFinite(parsedMessageTimestamp)) return parsedMessageTimestamp;
	}

	const outerTimestamp = entry?.timestamp;
	if (typeof outerTimestamp === "number" && Number.isFinite(outerTimestamp) && outerTimestamp > 0) return outerTimestamp;
	const timestamp = Date.parse((outerTimestamp as string) ?? "");
	return Number.isFinite(timestamp) ? timestamp : 0;
}

export function emptyStats(): TokenStats {
	return {
		userMessages: 0,
		assistantMessages: 0,
		toolCalls: 0,
		toolResults: 0,
		inputTokens: 0,
		outputTokens: 0,
		cacheReadTokens: 0,
		cacheWriteTokens: 0,
		totalTokens: 0,
		totalCost: 0,
	};
}

export function addStats(target: TokenStats, source: TokenStats): void {
	target.userMessages += source.userMessages;
	target.assistantMessages += source.assistantMessages;
	target.toolCalls += source.toolCalls;
	target.toolResults += source.toolResults;
	target.inputTokens += source.inputTokens;
	target.outputTokens += source.outputTokens;
	target.cacheReadTokens += source.cacheReadTokens;
	target.cacheWriteTokens += source.cacheWriteTokens;
	target.totalTokens += source.totalTokens;
	target.totalCost += source.totalCost;
}

export function readUsage(value: unknown) {
	const usage = value && typeof value === "object" ? value as Record<string, unknown> : {};
	const input = asNumber(usage.input);
	const output = asNumber(usage.output);
	const cacheRead = asNumber(usage.cacheRead);
	const cacheWrite = asNumber(usage.cacheWrite);
	return {
		input, output, cacheRead, cacheWrite,
		totalTokens: input + output + cacheRead + cacheWrite,
		cost: { total: asNumber((usage.cost as Record<string, unknown> | undefined)?.total) },
	};
}

function addUsage(stats: TokenStats, value: unknown): void {
	const usage = readUsage(value);
	stats.inputTokens += usage.input;
	stats.outputTokens += usage.output;
	stats.cacheReadTokens += usage.cacheRead;
	stats.cacheWriteTokens += usage.cacheWrite;
	stats.totalTokens += usage.totalTokens;
	stats.totalCost += usage.cost.total;
}

export function usageModel(provider: unknown, model: unknown) {
	return {
		provider: typeof provider === "string" && provider ? provider : "unknown-provider",
		model: typeof model === "string" && model ? model : "unknown-model",
	};
}

export function sidecarSource(entry: SessionEntry) {
	if (entry.type !== "usage" || typeof entry.note !== "string") return undefined;
	if (entry.kind === "subagent") {
		const match = /^dteam (\S+) (\S+)$/.exec(entry.note);
		if (match) return { type: "dteam" as const, workerId: match[1], tier: match[2] };
	}
	if (entry.kind === "dgoal_audit") {
		const match = /^(phase|goal)_check (\S+) #([1-9]\d*)$/.exec(entry.note);
		if (match) return { type: "audit" as const, scope: match[1] === "phase" ? "phase" as const : "goal" as const, runId: match[2], response: Number(match[3]) };
	}
	return undefined;
}

function modelStats(models: Map<string, ModelRollup>, provider: string, model: string): TokenStats {
	const key = `${provider}/${model}`;
	let rollup = models.get(key);
	if (!rollup) {
		rollup = { provider, model, stats: emptyStats() };
		models.set(key, rollup);
	}
	return rollup.stats;
}

function mergeModelRollups(target: Map<string, ModelRollup>, models: ModelRollup[]): void {
	for (const source of models) {
		const key = `${source.provider}/${source.model}`;
		let rollup = target.get(key);
		if (!rollup) {
			rollup = { provider: source.provider, model: source.model, stats: emptyStats() };
			target.set(key, rollup);
		}
		addStats(rollup.stats, source.stats);
	}
}

function sortedModels(models: Map<string, ModelRollup>): ModelRollup[] {
	return [...models.values()].sort((left, right) => right.stats.totalTokens - left.stats.totalTokens);
}

function emptyStandaloneUsage(): StandaloneUsage {
	return { cacheWarming: emptyStats(), other: emptyStats() };
}

function addEntry(stats: TokenStats, entry: SessionEntry, models: Map<string, ModelRollup>, standalone: StandaloneUsage): void {
	if (entry.type === "usage") {
		addUsage(stats, entry.usage);
		if (sidecarSource(entry)) return;
		const { provider, model } = usageModel(entry.provider, entry.model);
		addUsage(modelStats(models, provider, model), entry.usage);
		addUsage(entry.kind === "cache_warm" ? standalone.cacheWarming : standalone.other, entry.usage);
		return;
	}

	const message = entry.type === "message" ? entry.message : undefined;
	if (message?.role === "user") stats.userMessages++;
	if (message?.role === "toolResult") stats.toolResults++;
	if (message?.role === "assistant") {
		const calls = countToolCalls(message.content);
		stats.assistantMessages++;
		stats.toolCalls += calls;
		addUsage(stats, message.usage);
		const { provider, model } = usageModel(message.provider, message.responseModel ?? message.model);
		const perModel = modelStats(models, provider, model);
		perModel.assistantMessages++;
		perModel.toolCalls += calls;
		addUsage(perModel, message.usage);
		return;
	}

	const auxiliaryUsage = message?.role === "toolResult" ? message.usage
		: entry.type === "branch_summary" || entry.type === "compaction" ? entry.usage : undefined;
	if (auxiliaryUsage) {
		addUsage(stats, auxiliaryUsage);
		addUsage(modelStats(models, "Tools", "summaries"), auxiliaryUsage);
	}
}

export function rollupEntries(entries: SessionEntry[], range?: TimeRange) {
	const stats = emptyStats();
	const models = new Map<string, ModelRollup>();
	const standalone = emptyStandaloneUsage();
	for (const entry of entries) {
		const timestamp = entryTimestamp(entry);
		if (!range || (timestamp >= range.since && timestamp < range.until)) addEntry(stats, entry, models, standalone);
	}
	return { stats, models: sortedModels(models), standalone };
}

export function messageTotal(stats: TokenStats): number {
	return stats.userMessages + stats.assistantMessages + stats.toolResults;
}

export function rollupSessionFile(session: SessionFile, range: TimeRange): SessionRollup | undefined {
	const entries = session.entries;
	if (entries.length === 0) return undefined;

	const nameEntry = entries.filter((entry) => entry?.type === "session_info" && typeof entry.name === "string").pop();
	const { stats, models, standalone } = rollupEntries(entries, range);

	if (messageTotal(stats) === 0 && stats.totalTokens === 0 && stats.totalCost === 0) return undefined;

	return {
		file: session.file,
		name: nameEntry?.name ?? session.file,
		cwd: session.header?.cwd,
		stats,
		models,
		standalone,
	};
}

export interface UsageRollupResult {
	standalone: StandaloneUsage;
	stats: TokenStats;
	models: ModelRollup[];
	sessions: SessionRollup[];
}

export function rollupSessions(sessions: SessionFile[], range: TimeRange): UsageRollupResult {
	const stats = emptyStats();
	const modelMap = new Map<string, ModelRollup>();
	const sessionRollups: SessionRollup[] = [];
	const standalone = emptyStandaloneUsage();

	for (const session of sessions) {
		const rollup = rollupSessionFile(session, range);
		if (!rollup) continue;
		sessionRollups.push(rollup);
		addStats(stats, rollup.stats);
		addStats(standalone.cacheWarming, rollup.standalone.cacheWarming);
		addStats(standalone.other, rollup.standalone.other);
		mergeModelRollups(modelMap, rollup.models);
	}

	return { stats, models: sortedModels(modelMap), sessions: sessionRollups, standalone };
}
