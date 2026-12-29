import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import apiClient from "../api/client";
import { formatCount, formatCurrency } from "../utils/formatters";

const SEGMENT_COLORS = {
    recent_loyal_high_value: "bg-amber-400",
    recent_high_value: "bg-amber-500/80",
    recent: "bg-sky-400/80",
    cooling_high_value: "bg-amber-500/60",
    cooling: "bg-sky-400/60",
    at_risk_high_value: "bg-rose-400/90",
    at_risk: "bg-rose-400/70",
    inactive_high_value: "bg-slate-400/80",
    inactive: "bg-slate-500/80",
    high_value_repeat: "bg-amber-400",
    high_value: "bg-amber-500/80",
    lower_spend: "bg-sky-400/70"
};

const CustomerSegmentation = ({ cachedData = null, onDataLoaded }) => {
    const navigate = useNavigate();
    const [data, setData] = useState(cachedData);
    const [loading, setLoading] = useState(!cachedData);
    const [error, setError] = useState("");
    const [mlOffline, setMlOffline] = useState(false);

    const fetchSegments = useCallback(async (forceRefresh = false) => {
        try {
            setLoading(true);
            setError("");
            setMlOffline(false);

            const refreshParam = forceRefresh ? "?refresh=true" : "";
            const response = await apiClient.get(`/api/ml/segmentation${refreshParam}`);
            setData(response.data);
            if (onDataLoaded) {
                onDataLoaded(response.data);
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
                "Unable to load customer segmentation."
            );
        } finally {
            setLoading(false);
        }
    }, [navigate, onDataLoaded]);

    useEffect(() => {
        // Reuse already-loaded segmentation data when switching menus
        if (cachedData) return;

        const timer = setTimeout(() => {
            fetchSegments(false);
        }, 0);

        return () => clearTimeout(timer);
    }, [fetchSegments, cachedData]);

    const currency = data?.currency || null;
    const symbol = data?.currencySymbol || "";

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                    <h2 className="text-lg font-bold text-ink">
                        Customer Segmentation
                    </h2>
                    <p className="text-xs text-ink-secondary mt-1">
                        RFM clustering calculated directly from your own uploaded customer and order data.
                    </p>
                </div>

                <button
                    onClick={() => fetchSegments(true)}
                    disabled={loading}
                    className="self-start sm:self-auto px-3.5 py-2 rounded-xl bg-surface hover:bg-surface-hover border border-line text-xs font-semibold text-ink-secondary hover:text-amber-400 transition disabled:opacity-50"
                >
                    {loading ? "Refreshing..." : "↻ Refresh Segments"}
                </button>
            </div>

            {loading ? (
                <div className="bg-card border border-line rounded-2xl p-10 flex flex-col items-center justify-center gap-3">
                    <div className="h-9 w-9 border-3 border-line-strong border-t-amber-400 rounded-full animate-spin" />
                    <p className="text-sm text-ink-secondary">
                        Analyzing your customer purchase patterns...
                    </p>
                </div>
            ) : error ? (
                <div className="bg-card border border-line rounded-2xl p-8 text-center">
                    <p className={`text-base font-bold ${mlOffline ? "text-amber-400" : "text-red-400"}`}>
                        {mlOffline ? "ML Service Offline" : "Segmentation Unavailable"}
                    </p>
                    <p className="text-sm text-ink-secondary mt-2 max-w-lg mx-auto">
                        {error}
                    </p>
                    <button
                        onClick={() => fetchSegments(true)}
                        className="mt-5 bg-amber-500 hover:bg-amber-400 text-charcoal px-5 py-2.5 rounded-xl text-sm font-bold transition"
                    >
                        Try Again
                    </button>
                </div>
            ) : !data?.available || !data?.segments?.length ? (
                <div className="bg-card border border-dashed border-line-strong rounded-2xl p-10 text-center">
                    <div className="h-12 w-12 mx-auto rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center text-2xl mb-4">
                        ♙
                    </div>
                    <h3 className="text-lg font-bold text-ink">
                        Customer Data Required
                    </h3>
                    <p className="text-sm text-ink-secondary mt-2 max-w-lg mx-auto leading-relaxed">
                        {data?.message || "Upload an orders or sales CSV with customer ID and order ID columns to generate segments."}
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
                                Total Customers
                            </p>
                            <p className="text-2xl font-bold text-ink mt-3">
                                {formatCount(data.totalCustomers, currency)}
                            </p>
                            {data.customerKeyUsed && (
                                <p className="text-[11px] text-ink-muted mt-1.5 truncate" title={data.customerKeyUsed}>
                                    Key: {data.customerKeyUsed}
                                </p>
                            )}
                        </div>

                        <div className="bg-card border border-line rounded-2xl p-5">
                            <p className="text-xs uppercase tracking-wider text-ink-muted font-semibold">
                                Repeat Customers
                            </p>
                            <p className="text-2xl font-bold text-amber-300 mt-3">
                                {formatCount(data.repeatCustomers, currency)}
                            </p>
                            <p className="text-[11px] text-ink-muted mt-1.5">
                                {data.totalCustomers
                                    ? `${((data.repeatCustomers / data.totalCustomers) * 100).toFixed(1)}% placed 2+ eligible orders`
                                    : "—"}
                            </p>
                        </div>

                        <div className="bg-card border border-line rounded-2xl p-5">
                            <p className="text-xs uppercase tracking-wider text-ink-muted font-semibold">
                                Avg Customer Spend
                            </p>
                            <p className="text-2xl font-bold text-amber-400 mt-3">
                                {data.averageRevenue != null
                                    ? formatCurrency(data.averageRevenue, currency, symbol)
                                    : "Not available"}
                            </p>
                            <p className="text-[11px] text-ink-muted mt-1.5">
                                {currency ? `Detected: ${currency}` : "Currency not specified in CSV"}
                            </p>
                        </div>

                        <div className="bg-card border border-line rounded-2xl p-5">
                            <p className="text-xs uppercase tracking-wider text-ink-muted font-semibold">
                                Avg Orders / Customer
                            </p>
                            <p className="text-2xl font-bold text-ink mt-3">
                                {Number(data.averageFrequency || 0).toFixed(2)}
                            </p>
                            <p className="text-[11px] text-ink-muted mt-1.5">
                                {data.methodLabel || "RFM Analysis"}
                            </p>
                        </div>
                    </div>

                    {/* Segments Distribution & Details */}
                    <div className="bg-card border border-line rounded-2xl p-5 sm:p-6">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
                            <div>
                                <h3 className="text-base font-bold text-ink">
                                    Customer Segments
                                </h3>
                                <p className="text-xs text-ink-secondary mt-1">
                                    {data.note}
                                    {data.excludedOrdersCount > 0
                                        ? ` Excluded ${formatCount(data.excludedOrdersCount, currency)} ${data.excludedStatusesLabel || "cancelled/refunded"} order(s).`
                                        : ""}
                                </p>
                            </div>

                            {data.silhouetteScore != null && (
                                <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/25 text-amber-300">
                                    Silhouette: {data.silhouetteScore}
                                </span>
                            )}
                        </div>

                        <div className="space-y-4">
                            {data.segments.map((segment) => {
                                const barColor = SEGMENT_COLORS[segment.key] || "bg-amber-400";
                                return (
                                    <div
                                        key={segment.key || segment.name}
                                        className="rounded-xl border border-line bg-surface/60 p-4"
                                    >
                                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-2.5">
                                            <div>
                                                <p className="font-semibold text-ink text-sm">
                                                    {segment.name}
                                                </p>
                                                {segment.description && (
                                                    <p className="text-xs text-ink-secondary mt-0.5">
                                                        {segment.description}
                                                    </p>
                                                )}
                                            </div>

                                            <div className="text-left sm:text-right shrink-0">
                                                <span className="text-lg font-bold text-amber-400">
                                                    {formatCount(segment.count, currency)}
                                                </span>
                                                <span className="text-xs text-ink-muted ml-2">
                                                    ({segment.percentage}%)
                                                </span>
                                            </div>
                                        </div>

                                        <div className="w-full h-2 bg-charcoal rounded-full overflow-hidden mb-3">
                                            <div
                                                className={`h-full rounded-full ${barColor}`}
                                                style={{ width: `${Math.max(Number(segment.percentage) || 0, 2)}%` }}
                                            />
                                        </div>

                                        <div className="flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-ink-muted">
                                            {segment.avgRecency != null && (
                                                <span>
                                                    Avg Recency: <strong className="text-ink-secondary">{segment.avgRecency} days</strong>
                                                </span>
                                            )}
                                            <span>
                                                Avg Frequency: <strong className="text-ink-secondary">{segment.avgFrequency} orders</strong>
                                            </span>
                                            <span>
                                                Avg Spend: <strong className="text-ink-secondary">{formatCurrency(segment.avgMonetary, currency, symbol)}</strong>
                                            </span>
                                            <span>
                                                Total Revenue: <strong className="text-ink-secondary">{formatCurrency(segment.totalRevenue, currency, symbol)}</strong>
                                                {segment.revenueShare != null ? ` (${segment.revenueShare}% share)` : ""}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </>
            )}
        </div>
    );
};

export default CustomerSegmentation;
