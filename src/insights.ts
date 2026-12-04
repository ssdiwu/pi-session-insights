// 命令主逻辑（组装扫描 → 聚合 → 渲染）。
// 时间范围扫描本地会话；当前会话读取 Pi 的完整条目历史。
// LLM 时间解析优先，失败回退本地规则。

import type { ExtensionCommandContext, ExtensionContext } from "@earendil-works/pi-coding-agent";

import { t } from "./locale.ts";
import { rollupEntries, rollupSessions } from "./usage-rollup.ts";
import { isSessionRange, parseRange, parseRangeRequest, resolveRangeWithLlm } from "./time-range.ts";
import { rollupDimensions } from "./dimensions.ts";
import { filterAuditUsage, scanAuditUsage } from "./audit-usage.ts";
import { filterDteamUsage, filterDteamUsageByParentSession, scanDteamUsage } from "./dteam-usage.ts";
import { buildReport } from "./format.ts";
import { resolveSessionRoot, scanSessions } from "./session-scan.ts";
import { summarizeSidecars } from "./sidecar-usage.ts";
import type { Report, RangeRequest, TimeRange, UiLocale } from "./types.ts";

export async function buildRangeReport(range: TimeRange, locale: UiLocale, ctx?: ExtensionContext): Promise<Report> {
	const [{ sessions }, auditRecords, dteamRecords] = await Promise.all([
		scanSessions({
			entryRange: range,
			sessionRoot: resolveSessionRoot({
				sessionManager: ctx?.sessionManager,
				cwd: ctx?.cwd,
				projectTrusted: ctx?.isProjectTrusted?.(),
			}),
		}),
		scanAuditUsage(),
		scanDteamUsage(),
	]);
	const { stats, models, sessions: sessionRollups, standalone } = rollupSessions(sessions, range);
	const dimensions = rollupDimensions(sessions, range);
	const sidecars = summarizeSidecars(sessions, filterAuditUsage(auditRecords, range), filterDteamUsage(dteamRecords, range), range);
	return buildReport(t(locale, "title", { range: range.label }), range, stats, sessionRollups, models, locale, dimensions, { standalone, ...sidecars });
}

async function buildCurrentSessionReport(ctx: ExtensionCommandContext | ExtensionContext, locale: UiLocale): Promise<Report> {
	const parentSessionId = ctx.sessionManager.getSessionId();
	const entries = ctx.sessionManager.getEntries();
	const { stats, models, standalone } = rollupEntries(entries);
	const [audits, workers] = await Promise.all([scanAuditUsage(), scanDteamUsage()]);
	const sidecars = summarizeSidecars(
		[{ header: { id: parentSessionId }, entries }],
		audits.filter((record) => record.parentSessionId === parentSessionId),
		filterDteamUsageByParentSession(workers, parentSessionId),
	);
	const name = ctx.sessionManager.getSessionName?.() ?? parentSessionId ?? t(locale, "currentSession");
	return buildReport(t(locale, "title", { range: name }), undefined, stats, [], models, locale, undefined, { standalone, ...sidecars });
}

export async function buildReportForRequest(request: RangeRequest | undefined, ctx: ExtensionCommandContext | ExtensionContext, locale: UiLocale): Promise<Report> {
	const range = parseRangeRequest(request, locale);
	return range === "session" ? buildCurrentSessionReport(ctx, locale) : buildRangeReport(range, locale, ctx);
}

export async function buildInteractiveReport(rangeText: string | undefined, ctx: ExtensionCommandContext | ExtensionContext, locale: UiLocale): Promise<Report> {
	const raw = rangeText?.trim();
	if (!raw) return buildRangeReport(parseRange(undefined, locale) as TimeRange, locale, ctx);
	if (isSessionRange(raw)) return buildCurrentSessionReport(ctx, locale);

	const llmRange = await resolveRangeWithLlm(raw, ctx);
	if (llmRange === "session") return buildCurrentSessionReport(ctx, locale);
	if (llmRange) return buildRangeReport(llmRange, locale, ctx);
	const fallback = parseRange(raw, locale);
	return fallback === "session" ? buildCurrentSessionReport(ctx, locale) : buildRangeReport(fallback, locale, ctx);
}
