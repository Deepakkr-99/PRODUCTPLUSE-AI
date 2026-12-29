import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import apiClient from "../api/client";
import { formatCompactCurrency, formatCount, formatCurrency } from "../utils/formatters";

const DemandForecasting = ({ cachedData = {}, onDataLoaded }) => {
    const navigate = useNavigate();
    const [horizon, setHorizon] = useState(3);
    const [data, setData] = useState(cachedData[3] || null);
    const [loading, setLoading] = useState(!cachedData[3]);
    const [error, setError] = useState("");
    const [mlOffline, setMlOffline] = useState(false);
    const [showInfo, setShowInfo] = useState(false);

    const fetchForecast = useCallback(async (selectedHorizon, forceRefresh = false) => {
        try {
            setLoading(true);
            setError("");
            setMlOffline(false);

            const refreshParam = forceRefresh ? "&refresh=true" : "";
            const response = await apiClient.get(`/api/ml/demand?horizon=${selectedHorizon}${refreshParam}`);
            setData(response.data);
            if (onDataLoaded) {
                onDataLoaded(selectedHorizon, response.data);
            }
        } catch (err) {
            if (err.response?.status === 401) {
                navigate("/login");
                return;
            }
            if (err.response?.status === 503 || err.response?.data?.mlOffline) {
                setMlOffline(true);
            }
            setData(null);
            setError(
                err.response?.data?.message ||
                "Unable to load demand forecast."
            );
        } finally {
            setLoading(false);
        }
    }, [navigate, onDataLoaded]);

    useEffect(() => {
        // Reuse already-loaded forecast data when switching menus or back to a loaded horizon
        if (cachedData[horizon]) {
            return;
        }

        const timer = setTimeout(() => {
            fetchForecast(horizon, false);
        }, 0);

        return () => clearTimeout(timer);
    }, [fetchForecast, horizon, cachedData]);

    const handleHorizonChange = (nextHorizon) => {
        setHorizon(nextHorizon);
        setError("");
        setMlOffline(false);
        if (cachedData[nextHorizon]) {
            setData(cachedData[nextHorizon]);
            setLoading(false);
        } else {
            setData(null);
            setLoading(true);
        }
    };

    const currency = data?.currency || null;
    const symbol = data?.currencySymbol || "";

    const historyRows = (data?.history || []).map((row) => ({
        monthKey: row.monthKey,
        month: row.month,
        value: Number(row.revenue) || 0,
        orders: Number(row.orders) || 0,
        units: Number(row.units) || 0,
        isForecast: false
    }));

    const forecastRows = (data?.forecast || []).map((row) => ({
        monthKey: row.monthKey,
        month: row.month,
        value: Number(row.predictedRevenue) || 0,
        orders: Number(row.predictedOrders) || 0,
        units: Number(row.predictedUnits) || 0,
        isForecast: true
    }));

    const timeline = [...historyRows.slice(-12), ...forecastRows];
    const maxValue = Math.max(...timeline.map((item) => item.value), 0);

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                    <h2 className="text-lg font-bold text-ink">
                        Demand Forecasting
                    </h2>
                    <p className="text-xs text-ink-secondary mt-1">
                        Chronologically validated forecasts generated strictly from your uploaded sales history.
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <select
                        value={horizon}
                        onChange={(e) => handleHorizonChange(Number(e.target.value))}
                        className="bg-surface border border-line rounded-xl px-3 py-2 text-xs font-medium text-ink outline-none focus:border-amber-400"
                    >
                        <option value={1}>Next 1 Month</option>
                        <option value={2}>Next 2 Months</option>
                        <option value={3}>Next 3 Months</option>
                    </select>

                    <button
                        onClick={() => fetchForecast(horizon, true)}
                        disabled={loading}
                        className="px-3.5 py-2 rounded-xl bg-surface hover:bg-surface-hover border border-line text-xs font-semibold text-ink-secondary hover:text-amber-400 transition disabled:opacity-50"
                    >
                        {loading ? "Refreshing..." : "↻ Refresh"}
                    </button>
                </div>
            </div>

            {loading ? (
                <div className="bg-card border border-line rounded-2xl p-10 flex flex-col items-center justify-center gap-3">
                    <div className="h-9 w-9 border-3 border-line-strong border-t-amber-400 rounded-full animate-spin" />
                    <p className="text-sm text-ink-secondary">
                        Evaluating forecasting models on your sales history...
                    </p>
                </div>
            ) : error ? (
                <div className="bg-card border border-line rounded-2xl p-8 text-center">
                    <p className={`text-base font-bold ${mlOffline ? "text-amber-400" : "text-red-400"}`}>
                        {mlOffline ? "ML Service Offline" : "Forecast Unavailable"}
                    </p>
                    <p className="text-sm text-ink-secondary mt-2 max-w-lg mx-auto">
                        {error}
                    </p>
                    <button
                        onClick={() => fetchForecast(horizon, true)}
                        className="mt-5 bg-amber-500 hover:bg-amber-400 text-charcoal px-5 py-2.5 rounded-xl text-sm font-bold transition"
                    >
                        Try Again
                    </button>
                </div>
            ) : !data?.available ? (
                <div className="bg-card border border-dashed border-line-strong rounded-2xl p-10 text-center">
                    <div className="text-4xl text-amber-400 mb-4">↗</div>
                    <h3 className="text-lg font-bold text-ink">
                        More Sales History Needed
                    </h3>
                    <p className="text-sm text-ink-secondary mt-2 max-w-lg mx-auto leading-relaxed">
                        {data?.message || "Upload at least 3 months of sales CSV data with order dates to generate validated demand forecasts."}
                    </p>
                    <p className="text-xs text-ink-muted mt-4">
                        Use the <strong className="text-amber-400">+ Upload Business Data</strong> button at the top of the dashboard to add your CSV datasets.
                    </p>
                </div>
            ) : (
                <>
                    {/* Summary KPIs */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                        <div className="bg-card border border-line rounded-2xl p-5">
                            <p className="text-xs uppercase tracking-wider text-ink-muted font-semibold">
                                Months Analyzed
                            </p>
                            <p className="text-2xl font-bold text-ink mt-3">
                                {data.monthsAnalyzed}
                            </p>
                            <p className="text-[11px] text-ink-muted mt-1.5 truncate" title={data.sourceFile}>
                                Source: {data.sourceFile || "Sales CSV"}
                            </p>
                        </div>

                        <div className="bg-card border border-line rounded-2xl p-5">
                            <p className="text-xs uppercase tracking-wider text-ink-muted font-semibold">
                                Selected Model
                            </p>
                            <p className="text-base font-bold text-amber-400 mt-3 leading-snug">
                                {data.methodLabel}
                            </p>
                            <p className="text-[11px] text-ink-muted mt-1.5">
                                {data.hasUntouchedTest
                                    ? `Selection: ${data.metrics?.selectionMonths || 0} mo · Untouched test: ${data.metrics?.testMonths || 0} mo`
                                    : data.validationLabel || "Limited validation (no untouched test period)"}
                            </p>
                        </div>

                        <div className="bg-card border border-line rounded-2xl p-5">
                            <p className="text-xs uppercase tracking-wider text-ink-muted font-semibold">
                                Forecast Error (WAPE, lower is better)
                            </p>
                            <p className="text-2xl font-bold text-ink mt-3">
                                {data.metrics?.revenueWape != null ? `${data.metrics.revenueWape}%` : "—"}
                            </p>
                            <p className="text-[11px] text-ink-muted mt-1.5">
                                {data.metrics?.revenueBaselineWape != null
                                    ? `Seasonal Naive baseline: ${data.metrics.revenueBaselineWape}% WAPE`
                                    : "Seasonal Naive baseline: N/A (<12 mo train)"}
                            </p>
                            <p className="text-[10px] text-ink-muted mt-0.5">
                                {data.hasUntouchedTest ? "Untouched test WAPE" : "Limited validation"} · Confidence: {data.confidence}
                            </p>
                        </div>

                        <div className="bg-card border border-line rounded-2xl p-5">
                            <p className="text-xs uppercase tracking-wider text-ink-muted font-semibold">
                                Next Month Revenue
                            </p>
                            <p className="text-2xl font-bold text-amber-300 mt-3">
                                {forecastRows[0]
                                    ? formatCurrency(forecastRows[0].value, currency, symbol)
                                    : "—"}
                            </p>
                            <p className="text-[11px] text-ink-muted mt-1.5">
                                {forecastRows[0]
                                    ? `${forecastRows[0].month} · ~${formatCount(forecastRows[0].orders, currency)} orders`
                                    : ""}
                            </p>
                        </div>
                    </div>

                    {/* Boundary / Validation Notices */}
                    {data.worseThanBaseline && (
                        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 leading-relaxed">
                            <strong>Warning:</strong>{" "}
                            {data.baselineWarning ||
                                `Selected model test WAPE (${data.metrics?.revenueWape}%) is worse than the Seasonal Naive baseline (${data.metrics?.revenueBaselineWape}%) on the untouched test period. Model selection was not changed using test data.`}
                        </div>
                    )}

                    {!data.hasUntouchedTest && (
                        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
                            <strong>Limited validation:</strong> Fewer than 24 complete months are available, so there is no separate untouched test period. Treat the WAPE shown above as exploratory rather than a fully independent test score.
                        </div>
                    )}

                    {data.excludedBoundaryMonth && (
                        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
                            Excluded incomplete trailing month <strong>{data.excludedBoundaryMonth.month}</strong> ({data.excludedBoundaryMonth.orders} orders) from model fitting so it does not artificially pull the forecast downward.
                        </div>
                    )}

                    {/* History + Forecast Chart */}
                    <div className="bg-card border border-line rounded-2xl p-5 sm:p-6">
                        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                            <div>
                                <h3 className="text-base font-bold text-ink">
                                    Historical vs Forecast Revenue
                                </h3>
                                <p className="text-xs text-ink-secondary mt-1">
                                    {data.note}
                                </p>
                            </div>

                            <div className="flex items-center gap-4 text-[11px] text-ink-secondary shrink-0">
                                <span className="flex items-center gap-1.5">
                                    <span className="h-2.5 w-2.5 rounded-sm bg-amber-500/80" />
                                    Actual{data.lastActualMonth ? ` (through ${data.lastActualMonth})` : ""}
                                </span>
                                <span className="flex items-center gap-1.5">
                                    <span className="h-2.5 w-2.5 rounded-sm bg-sky-400/90" />
                                    Forecast
                                </span>
                            </div>
                        </div>

                        <div className="relative h-64 pt-6 pb-2 border-b border-line">
                            <div className="absolute inset-x-0 top-6 bottom-8 flex flex-col justify-between pointer-events-none">
                                <div className="border-t border-dashed border-line flex items-center">
                                    <span className="text-[10px] text-ink-muted -mt-4 bg-card pr-1.5">
                                        {formatCompactCurrency(maxValue, currency, symbol)}
                                    </span>
                                </div>
                                <div className="border-t border-dashed border-line flex items-center">
                                    <span className="text-[10px] text-ink-muted -mt-4 bg-card pr-1.5">
                                        {formatCompactCurrency(maxValue / 2, currency, symbol)}
                                    </span>
                                </div>
                                <div className="border-t border-transparent" />
                            </div>

                            <div className="relative h-full pl-12 flex items-end gap-2.5 overflow-x-auto pb-1">
                                {timeline.map((item) => {
                                    const pct = maxValue > 0 ? Math.max((item.value / maxValue) * 100, 3) : 3;
                                    return (
                                        <div
                                            key={`${item.monthKey}-${item.isForecast ? "f" : "h"}`}
                                            className="flex-1 min-w-12 h-full flex flex-col justify-end items-center group"
                                            title={`${item.month}${item.isForecast ? " (Forecast)" : ""}: ${formatCurrency(item.value, currency, symbol)} · ${item.orders} orders · ${item.units} units`}
                                        >
                                            <span className="text-[10px] text-ink-muted group-hover:text-ink mb-1.5 whitespace-nowrap">
                                                {formatCompactCurrency(item.value, currency, symbol)}
                                            </span>
                                            <div className="w-full flex-1 flex items-end justify-center min-h-0">
                                                <div
                                                    className={`w-full max-w-10 rounded-t-md transition-colors ${
                                                        item.isForecast
                                                            ? "bg-sky-400/90 group-hover:bg-sky-300"
                                                            : "bg-amber-500/80 group-hover:bg-amber-400"
                                                    }`}
                                                    style={{ height: `${pct}%` }}
                                                />
                                            </div>
                                            <span className={`text-[10px] mt-2 whitespace-nowrap ${item.isForecast ? "text-sky-300 font-semibold" : "text-ink-secondary"}`}>
                                                {item.month}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Forecast breakdown table */}
                        <div className="mt-6 overflow-x-auto border border-line rounded-xl">
                            <table className="w-full text-xs text-left">
                                <thead className="bg-surface text-amber-400 uppercase tracking-wider">
                                    <tr>
                                        <th className="px-4 py-3 font-semibold">Forecast Month</th>
                                        <th className="px-4 py-3 font-semibold">Predicted Revenue</th>
                                        <th className="px-4 py-3 font-semibold">Predicted Orders</th>
                                        <th className="px-4 py-3 font-semibold">Predicted Units</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {forecastRows.map((row) => (
                                        <tr key={row.monthKey} className="border-t border-line hover:bg-surface/40">
                                            <td className="px-4 py-3 font-semibold text-sky-300 whitespace-nowrap">
                                                {row.month}
                                            </td>
                                            <td className="px-4 py-3 text-ink whitespace-nowrap">
                                                {formatCurrency(row.value, currency, symbol)}
                                            </td>
                                            <td className="px-4 py-3 text-ink-secondary whitespace-nowrap">
                                                {formatCount(row.orders, currency)}
                                            </td>
                                            <td className="px-4 py-3 text-ink-secondary whitespace-nowrap">
                                                {formatCount(row.units, currency)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Product-level forecasts */}
                    <div className="bg-card border border-line rounded-2xl p-5 sm:p-6">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                            <div>
                                <h3 className="text-base font-bold text-ink">
                                    Product-Level Demand Forecast
                                </h3>
                                <p className="text-xs text-ink-secondary mt-1">
                                    Only products with at least 4 active months of sales are forecasted.
                                    {data.skippedProductsCount > 0 && ` (${data.skippedProductsCount} sparse product(s) skipped.)`}
                                </p>
                            </div>
                        </div>

                        {!data.productForecasts?.length ? (
                            <p className="text-sm text-ink-secondary py-6 text-center border border-dashed border-line-strong rounded-xl bg-surface/30">
                                No individual product has 4+ active sales months yet. Keep uploading monthly sales data for product-level predictions.
                            </p>
                        ) : (
                            <div className="overflow-x-auto border border-line rounded-xl">
                                <table className="w-full text-xs text-left">
                                    <thead className="bg-surface text-amber-400 uppercase tracking-wider">
                                        <tr>
                                            <th className="px-4 py-3 font-semibold">Product</th>
                                            <th className="px-4 py-3 font-semibold">Active Months</th>
                                            <th className="px-4 py-3 font-semibold">Recent Avg / Mo</th>
                                            <th className="px-4 py-3 font-semibold">Next Month Forecast</th>
                                            <th className="px-4 py-3 font-semibold">Method</th>
                                            <th className="px-4 py-3 font-semibold">Confidence</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {data.productForecasts.map((prod) => (
                                            <tr key={prod.productId} className="border-t border-line hover:bg-surface/40">
                                                <td className="px-4 py-3 font-medium text-ink max-w-xs truncate" title={prod.productName}>
                                                    {prod.productName}
                                                    {prod.category && (
                                                        <span className="block text-[10px] text-ink-muted">{prod.category}</span>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3 text-ink-secondary">{prod.activeMonths}</td>
                                                <td className="px-4 py-3 text-ink-secondary">{prod.recentMonthlyAvg} units</td>
                                                <td className="px-4 py-3 font-bold text-amber-400">{prod.nextMonthForecast} units</td>
                                                <td className="px-4 py-3 text-ink-muted">{prod.methodLabel}</td>
                                                <td className="px-4 py-3 text-ink-secondary">{prod.confidence}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        <button
                            onClick={() => setShowInfo(!showInfo)}
                            className="text-xs text-amber-400 mt-5 font-semibold"
                        >
                            {showInfo ? "Hide methodology" : "How does forecasting work?"}
                        </button>

                        {showInfo && (
                            <div className="mt-3 space-y-4 text-xs text-ink-secondary leading-relaxed max-w-4xl">
                                <p>
                                    ProductPulse AI zero-fills missing months in your uploaded history, excludes incomplete trailing months, and evaluates Weighted Moving Average, Exponential Smoothing, Ridge Trend (with sin/cos seasonality when 12+ training months exist), and Seasonal Naive (same month from the previous year when 12+ training months exist). When 24+ months are available, model selection is strictly separated from the final untouched test period (for 36 months: months 13–24 select the model, months 25–36 report final WAPE alongside the Seasonal Naive baseline).
                                </p>

                                {data.metrics?.validationMonths > 0 && (
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        <div className="rounded-xl border border-line bg-surface/60 p-3">
                                            <p className="text-[11px] font-semibold text-amber-400">
                                                Revenue ({data.hasUntouchedTest ? "Untouched Test" : "Limited Validation"})
                                            </p>
                                            <p className="mt-1 text-ink">{data.metrics.revenueMethodLabel || data.methodLabel}</p>
                                            <p className="mt-1 text-[11px] text-ink-muted">
                                                Selected WAPE: {data.metrics.revenueWape != null ? `${data.metrics.revenueWape}%` : "—"} · Baseline: {data.metrics.revenueBaselineWape != null ? `${data.metrics.revenueBaselineWape}%` : "N/A"}
                                            </p>
                                        </div>
                                        <div className="rounded-xl border border-line bg-surface/60 p-3">
                                            <p className="text-[11px] font-semibold text-amber-400">
                                                Orders ({data.hasUntouchedTest ? "Untouched Test" : "Limited Validation"})
                                            </p>
                                            <p className="mt-1 text-ink">{data.metrics.ordersMethodLabel || "—"}</p>
                                            <p className="mt-1 text-[11px] text-ink-muted">
                                                Selected WAPE: {data.metrics.ordersWape != null ? `${data.metrics.ordersWape}%` : "—"} · Baseline: {data.metrics.ordersBaselineWape != null ? `${data.metrics.ordersBaselineWape}%` : "N/A"}
                                            </p>
                                        </div>
                                        <div className="rounded-xl border border-line bg-surface/60 p-3">
                                            <p className="text-[11px] font-semibold text-amber-400">
                                                Units ({data.hasUntouchedTest ? "Untouched Test" : "Limited Validation"})
                                            </p>
                                            <p className="mt-1 text-ink">{data.metrics.unitsMethodLabel || "—"}</p>
                                            <p className="mt-1 text-[11px] text-ink-muted">
                                                Selected WAPE: {data.metrics.unitsWape != null ? `${data.metrics.unitsWape}%` : "—"} · Baseline: {data.metrics.unitsBaselineWape != null ? `${data.metrics.unitsBaselineWape}%` : "N/A"}
                                            </p>
                                        </div>
                                    </div>
                                )}

                                {Array.isArray(data.modelComparison) && data.modelComparison.length > 0 && (
                                    <div className="overflow-x-auto border border-line rounded-xl">
                                        <table className="w-full text-[11px] text-left">
                                            <thead className="bg-surface text-amber-400 uppercase tracking-wider">
                                                <tr>
                                                    <th className="px-3 py-2 font-semibold">Candidate Model (Selection Window)</th>
                                                    <th className="px-3 py-2 font-semibold">Selection MAE</th>
                                                    <th className="px-3 py-2 font-semibold">Selection WAPE</th>
                                                    <th className="px-3 py-2 font-semibold">Selection MAPE</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {data.modelComparison.map((row) => (
                                                    <tr key={row.method} className="border-t border-line">
                                                        <td className="px-3 py-2 text-ink">{row.methodLabel}</td>
                                                        <td className="px-3 py-2">{formatCurrency(row.mae, currency, symbol)}</td>
                                                        <td className="px-3 py-2">{row.wape != null ? `${row.wape}%` : "—"}</td>
                                                        <td className="px-3 py-2">{row.mape != null ? `${row.mape}%` : "—"}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </>
            )}
        </div>
    );
};

export default DemandForecasting;
