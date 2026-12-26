import { useState } from "react";
import { formatCompactCurrency, formatCount, formatCurrency } from "../utils/formatters";

const SalesAnalytics = ({
    sales = [],
    loading = false,
    error = "",
    note = "",
    currency = null,
    currencySymbol = "",
    onRetry
}) => {
    const [chartMode, setChartMode] = useState("revenue"); // "revenue" | "orders"

    const getValue = (item) => {
        if (chartMode === "orders") {
            return Number(item.orders) || 0;
        }
        return Number(item.revenue) || 0;
    };

    const formatAxisValue = (val) => {
        if (chartMode === "orders") {
            return formatCount(Math.round(Number(val) || 0), currency);
        }
        return formatCompactCurrency(val, currency, currencySymbol);
    };

    const maxValue = Math.max(...sales.map((item) => getValue(item)), 0);

    const peakMonth = sales.reduce((best, item) => {
        if (!best || getValue(item) > getValue(best)) {
            return item;
        }
        return best;
    }, null);

    const hasOrderCounts = sales.some((item) => (Number(item.orders) || 0) > 0);

    return (
        <div className="bg-card border border-line rounded-2xl p-5 sm:p-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6">
                <div>
                    <h3 className="text-base font-bold text-ink">
                        {chartMode === "orders" ? "Monthly Order Trend" : "Sales Analytics"}
                    </h3>
                    <p className="text-xs text-ink-secondary mt-1">
                        {note || "Monthly sales performance from your uploaded datasets"}
                    </p>
                </div>

                {!loading && !error && sales.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {hasOrderCounts && (
                            <div className="inline-flex rounded-lg bg-surface border border-line p-0.5 text-[11px]">
                                <button
                                    type="button"
                                    onClick={() => setChartMode("revenue")}
                                    className={`px-2.5 py-1 rounded-md font-semibold transition ${
                                        chartMode === "revenue"
                                            ? "bg-amber-500 text-charcoal"
                                            : "text-ink-secondary hover:text-ink"
                                    }`}
                                >
                                    Revenue
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setChartMode("orders")}
                                    className={`px-2.5 py-1 rounded-md font-semibold transition ${
                                        chartMode === "orders"
                                            ? "bg-amber-500 text-charcoal"
                                            : "text-ink-secondary hover:text-ink"
                                    }`}
                                >
                                    Orders
                                </button>
                            </div>
                        )}
                        <span className="text-[11px] font-medium bg-surface border border-line text-ink-secondary px-2.5 py-1 rounded-lg">
                            {sales.length} months
                        </span>
                        {peakMonth && (
                            <span className="text-[11px] font-medium bg-amber-500/10 border border-amber-500/25 text-amber-300 px-2.5 py-1 rounded-lg">
                                Peak: {peakMonth.month}
                            </span>
                        )}
                    </div>
                )}
            </div>

            {/* States */}
            {loading ? (
                <div className="h-64 rounded-xl bg-surface/50 border border-line flex flex-col items-center justify-center gap-3">
                    <div className="h-8 w-8 border-3 border-line-strong border-t-amber-400 rounded-full animate-spin" />
                    <p className="text-sm text-ink-secondary">
                        Calculating monthly sales data...
                    </p>
                </div>
            ) : error ? (
                <div className="h-64 rounded-xl bg-red-500/5 border border-red-500/25 flex flex-col items-center justify-center text-center px-5">
                    <p className="text-sm font-semibold text-red-400">
                        Unable to load sales analytics
                    </p>
                    <p className="text-xs text-ink-secondary mt-2 max-w-sm">
                        {error}
                    </p>
                    {onRetry && (
                        <button
                            onClick={onRetry}
                            className="mt-4 bg-amber-500 hover:bg-amber-400 text-charcoal px-4 py-2 rounded-lg text-xs font-bold transition"
                        >
                            Retry
                        </button>
                    )}
                </div>
            ) : sales.length === 0 ? (
                <div className="h-64 border border-dashed border-line-strong rounded-xl flex flex-col items-center justify-center text-center px-5 bg-surface/30">
                    <div className="h-12 w-12 rounded-xl bg-surface border border-line flex items-center justify-center text-xl text-amber-400 mb-3">
                        ▥
                    </div>

                    <p className="text-sm font-semibold text-ink">
                        Monthly sales data not available
                    </p>

                    <p className="text-xs text-ink-secondary mt-2 max-w-sm leading-relaxed">
                        Upload a sales CSV with amount and date columns, or upload both Orders and Order Items datasets with matching order_id values.
                    </p>
                </div>
            ) : (
                <div>
                    {/* Chart Area */}
                    <div className="relative h-64 pt-6 pb-2 border-b border-line">
                        {/* Horizontal reference lines */}
                        <div className="absolute inset-x-0 top-6 bottom-8 flex flex-col justify-between pointer-events-none">
                            <div className="border-t border-dashed border-line flex items-center">
                                <span className="text-[10px] text-ink-muted -mt-4 bg-card pr-1.5">
                                    {formatAxisValue(maxValue)}
                                </span>
                            </div>
                            <div className="border-t border-dashed border-line flex items-center">
                                <span className="text-[10px] text-ink-muted -mt-4 bg-card pr-1.5">
                                    {formatAxisValue(maxValue / 2)}
                                </span>
                            </div>
                            <div className="border-t border-transparent" />
                        </div>

                        {/* Bars */}
                        <div className="relative h-full pl-12 flex items-end gap-2.5 sm:gap-3 overflow-x-auto pb-1">
                            {sales.map((item) => {
                                const val = getValue(item);
                                const heightPercent =
                                    maxValue > 0
                                        ? Math.max((val / maxValue) * 100, 3)
                                        : 3;
                                const isPeak = peakMonth && peakMonth.monthKey === item.monthKey;

                                const tooltipText = `${item.month}: ${formatCurrency(item.revenue, currency, currencySymbol)}${
                                    item.orders ? ` (${formatCount(item.orders, currency)} orders)` : ""
                                }`;

                                return (
                                    <div
                                        key={item.monthKey || item.month}
                                        className="flex-1 min-w-11 h-full flex flex-col justify-end items-center group"
                                        title={tooltipText}
                                    >
                                        <span className="text-[10px] text-ink-muted group-hover:text-amber-300 mb-1.5 transition whitespace-nowrap">
                                            {formatAxisValue(val)}
                                        </span>

                                        <div className="w-full flex-1 flex items-end justify-center min-h-0">
                                            <div
                                                className={`w-full max-w-10 rounded-t-md transition-colors ${
                                                    isPeak
                                                        ? "bg-amber-400 group-hover:bg-amber-300"
                                                        : "bg-amber-500/80 group-hover:bg-amber-400"
                                                }`}
                                                style={{ height: `${heightPercent}%` }}
                                            />
                                        </div>

                                        <span className="text-[10px] text-ink-secondary group-hover:text-ink mt-2 text-center leading-tight whitespace-nowrap">
                                            {item.month}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Footer summary */}
                    {peakMonth && (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                            <p>
                                {chartMode === "orders" ? "Highest order month: " : "Highest revenue month: "}
                                <span className="text-ink font-semibold">{peakMonth.month}</span>{" "}
                                (
                                {chartMode === "orders"
                                    ? `${formatCount(peakMonth.orders, currency)} orders`
                                    : formatCurrency(peakMonth.revenue, currency, currencySymbol)}
                                )
                            </p>
                            <p className="text-ink-muted">
                                Hover a bar to view exact revenue and order count
                            </p>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default SalesAnalytics;
