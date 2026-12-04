// L2 overlay 面板数据加载：把 index.ts 中的面板数据构造抽出来，让入口文件只负责注册。

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { getLocalDateString } from "./date-utils.ts";
import { readDaySummary } from "./day-cache.ts";
import { t } from "./locale.ts";
import { reportLabelsFor } from "./report-labels.ts";
import { resolveSessionRoot } from "./session-scan.ts";
import { buildRangeReport } from "./insights.ts";
import type { UiLocale } from "./types.ts";

export interface PanelDataPayload {
	numericTitle: string;
	numericBody: string;
	dailyTitle: string;
	dailyBody: string;
	dailyPreviewHint: string;
}

export async function loadInsightsPanelData(locale: UiLocale, now: Date, ctx?: ExtensionContext): Promise<PanelDataPayload> {
	const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
	const todayRange = { label: t(locale, "rangeToday"), since: todayStart, until: now.getTime() + 1 };
	const yesterdayDate = new Date(now);
	yesterdayDate.setDate(yesterdayDate.getDate() - 1);
	const yesterday = getLocalDateString(yesterdayDate);
	const sessionRoot = resolveSessionRoot({
		sessionManager: ctx?.sessionManager,
		cwd: ctx?.cwd,
		projectTrusted: ctx?.isProjectTrusted?.(),
	});
	const [numeric, cachedDaily] = await Promise.all([
		buildRangeReport(todayRange, locale, ctx),
		readDaySummary(yesterday, undefined, sessionRoot),
	]);
	return {
		numericTitle: numeric.title,
		numericBody: numeric.body,
		dailyTitle: reportLabelsFor(locale).reportTitle(yesterday),
		dailyBody: cachedDaily?.reportMarkdown || t(locale, "dailyPreviewUnavailable"),
		dailyPreviewHint: t(locale, "dailyPreviewHint"),
	};
}
