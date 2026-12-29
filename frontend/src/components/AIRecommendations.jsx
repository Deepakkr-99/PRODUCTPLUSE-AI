import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import apiClient from "../api/client";
import { formatCount, formatCurrency } from "../utils/formatters";

const AIRecommendations = ({ cachedData = null, onDataLoaded }) => {
    const navigate = useNavigate();
    const [data, setData] = useState(cachedData);
    const [loading, setLoading] = useState(!cachedData);
    const [error, setError] = useState("");
    const [mlOffline, setMlOffline] = useState(false);

    const fetchRecommendations = useCallback(async (forceRefresh = false) => {
        try {
            setLoading(true);
            setError("");
            setMlOffline(false);

            const refreshParam = forceRefresh ? "?refresh=true" : "";
            const response = await apiClient.get(`/api/ml/recommendations${refreshParam}`);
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
                "Unable to load AI recommendations."
            );
        } finally {
            setLoading(false);
        }
    }, [navigate, onDataLoaded]);

    useEffect(() => {
        // Reuse already-loaded recommendations data when switching menus
        if (cachedData) return;

        const timer = setTimeout(() => {
            fetchRecommendations(false);
        }, 0);

        return () => clearTimeout(timer);
    }, [fetchRecommendations, cachedData]);

    const currency = data?.currency || null;
    const symbol = data?.currencySymbol || "";
    const suggestions = data?.suggestions || [];
    const topProducts = data?.topProducts || [];
    const bundles = data?.bundles || [];

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                    <h2 className="text-lg font-bold text-ink">
                        AI Recommendations
                    </h2>
                    <p className="text-xs text-ink-secondary mt-1">
                        Top performers, cross-sell bundles, and actionable suggestions from your own sales rows.
                    </p>
                </div>

                <button
                    onClick={() => fetchRecommendations(true)}
                    disabled={loading}
                    className="self-start sm:self-auto px-3.5 py-2 rounded-xl bg-surface hover:bg-surface-hover border border-line text-xs font-semibold text-ink-secondary hover:text-amber-400 transition disabled:opacity-50"
                >
                    {loading ? "Refreshing..." : "↻ Refresh"}
                </button>
            </div>

            {loading ? (
                <div className="bg-card border border-line rounded-2xl p-10 flex flex-col items-center justify-center gap-3">
                    <div className="h-9 w-9 border-3 border-line-strong border-t-amber-400 rounded-full animate-spin" />
                    <p className="text-sm text-ink-secondary">
                        Analyzing product performance and order baskets...
                    </p>
                </div>
            ) : error ? (
                <div className="bg-card border border-line rounded-2xl p-8 text-center">
                    <p className={`text-base font-bold ${mlOffline ? "text-amber-400" : "text-red-400"}`}>
                        {mlOffline ? "ML Service Offline" : "Recommendations Unavailable"}
                    </p>
                    <p className="text-sm text-ink-secondary mt-2 max-w-lg mx-auto">
                        {error}
                    </p>
                    <button
                        onClick={() => fetchRecommendations(true)}
                        className="mt-5 bg-amber-500 hover:bg-amber-400 text-charcoal px-5 py-2.5 rounded-xl text-sm font-bold transition"
                    >
                        Try Again
                    </button>
                </div>
            ) : !data?.available ? (
                <div className="bg-card border border-dashed border-line-strong rounded-2xl p-10 text-center">
                    <div className="h-12 w-12 mx-auto rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center text-2xl mb-4">
                        ✧
                    </div>
                    <h3 className="text-lg font-bold text-ink">
                        Sales Product Data Required
                    </h3>
                    <p className="text-sm text-ink-secondary mt-2 max-w-lg mx-auto leading-relaxed">
                        {data?.message || "Upload an order items or sales CSV to generate product recommendations."}
                    </p>
                    <p className="text-xs text-ink-muted mt-4">
                        Use the <strong className="text-amber-400">+ Upload Business Data</strong> button at the top of the dashboard to add your CSV datasets.
                    </p>
                </div>
            ) : (
                <>
                    {/* Summary KPIs */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="bg-card border border-line rounded-2xl p-5">
                            <p className="text-xs uppercase tracking-wider text-ink-muted font-semibold">
                                Products Analyzed
                            </p>
                            <p className="text-2xl font-bold text-ink mt-3">
                                {formatCount(data.totalProducts, currency)}
                            </p>
                            <p className="text-[11px] text-ink-muted mt-1.5 truncate" title={data.sourceFile}>
                                Source: {data.sourceFile || "Sales CSV"}
                            </p>
                        </div>

                        <div className="bg-card border border-line rounded-2xl p-5">
                            <p className="text-xs uppercase tracking-wider text-ink-muted font-semibold">
                                Multi-Item Orders
                            </p>
                            <p className="text-2xl font-bold text-amber-400 mt-3">
                                {formatCount(data.multiItemOrders, currency)}
                            </p>
                            <p className="text-[11px] text-ink-muted mt-1.5">
                                {data.totalOrdersAnalyzed > 0
                                    ? `of ${formatCount(data.totalOrdersAnalyzed, currency)} eligible orders (2+ distinct products)`
                                    : "Orders containing 2+ distinct products"}
                            </p>
                        </div>

                        <div className="bg-card border border-line rounded-2xl p-5">
                            <p className="text-xs uppercase tracking-wider text-ink-muted font-semibold">
                                Reliable Bundle Patterns
                            </p>
                            <p className="text-2xl font-bold text-amber-300 mt-3">
                                {data.significantBundlesCount ?? 0}
                            </p>
                            <p className="text-[11px] text-ink-muted mt-1.5">
                                {data.totalTestedPairs
                                    ? `Tested ${formatCount(data.totalTestedPairs, currency)} pairs (Bonferroni)`
                                    : "Market-basket co-purchase pairs"}
                            </p>
                        </div>
                    </div>

                    {/* Actionable Suggestions */}
                    <div className="bg-card border border-line rounded-2xl p-5 sm:p-6">
                        <h3 className="text-base font-bold text-ink mb-4">
                            Key Business Recommendations
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {suggestions.map((item, index) => (
                                <div
                                    key={index}
                                    className="rounded-xl border border-line bg-surface/60 p-4"
                                >
                                    <p className="text-xs font-bold uppercase tracking-wider text-amber-400 mb-2">
                                        {item.type || "Insight"}
                                    </p>
                                    <h4 className="font-semibold text-sm text-ink">
                                        {item.title || `Recommendation ${index + 1}`}
                                    </h4>
                                    <p className="mt-2 text-xs text-ink-secondary leading-relaxed">
                                        {item.description || ""}
                                    </p>
                                </div>
                            ))}
                        </div>
                        {data.note && (
                            <p className="text-[11px] text-ink-muted mt-4">
                                {data.note}
                                {data.excludedOrdersCount > 0
                                    ? ` Excluded ${formatCount(data.excludedOrdersCount, currency)} ${data.excludedStatusesLabel || "cancelled/refunded"} order(s).`
                                    : ""}
                            </p>
                        )}
                    </div>

                    {/* Top Performing Products */}
                    {topProducts.length > 0 && (
                        <div className="bg-card border border-line rounded-2xl p-5 sm:p-6">
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                                <h3 className="text-base font-bold text-ink">
                                    Top Performing Products
                                </h3>
                                {!currency && (
                                    <span className="text-[11px] text-ink-muted">
                                        Currency not specified in CSV
                                    </span>
                                )}
                            </div>

                            <div className="overflow-x-auto border border-line rounded-xl">
                                <table className="w-full text-xs text-left">
                                    <thead className="bg-surface text-amber-400 uppercase tracking-wider">
                                        <tr>
                                            <th className="px-4 py-3 font-semibold">Product</th>
                                            <th className="px-4 py-3 font-semibold">Orders</th>
                                            <th className="px-4 py-3 font-semibold">Units Sold</th>
                                            <th className="px-4 py-3 font-semibold">Revenue</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {topProducts.map((prod) => (
                                            <tr key={prod.product} className="border-t border-line hover:bg-surface/40">
                                                <td className="px-4 py-3 font-medium text-ink max-w-xs truncate" title={prod.productName || prod.product}>
                                                    {prod.productName || prod.product}
                                                    {prod.category && (
                                                        <span className="block text-[10px] text-ink-muted">{prod.category}</span>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3 text-ink-secondary">
                                                    {formatCount(prod.orders || prod.salesRecords || 0, currency)}
                                                </td>
                                                <td className="px-4 py-3 text-ink-secondary">
                                                    {formatCount(prod.quantity || 0, currency)}
                                                </td>
                                                <td className="px-4 py-3 font-semibold text-amber-400">
                                                    {formatCurrency(prod.revenue, currency, symbol)}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* Co-Purchase Bundle Pairs */}
                    <div className="bg-card border border-line rounded-2xl p-5 sm:p-6">
                        <h3 className="text-base font-bold text-ink mb-1">
                            Frequently Bought Together (Bundle Pairs)
                        </h3>
                        <p className="text-xs text-ink-secondary mb-4">
                            Computed from distinct products per eligible order using one-sided Fisher&apos;s exact test with Bonferroni correction across all product pairs (including zero co-orders). Associations do not guarantee sales growth.
                        </p>

                        {!data.hasReliableBundles && (
                            <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
                                <strong>No reliable bundle pattern found.</strong>
                                {bundles.length > 0 && " Pairs shown below did not pass statistical significance after multiple-comparison correction and may be random chance."}
                            </div>
                        )}

                        {bundles.length === 0 ? (
                            <p className="text-sm text-ink-secondary py-6 text-center border border-dashed border-line-strong rounded-xl bg-surface/30">
                                No reliable bundle pattern found.
                            </p>
                        ) : (
                            <div className="overflow-x-auto border border-line rounded-xl">
                                <table className="w-full text-xs text-left">
                                    <thead className="bg-surface text-amber-400 uppercase tracking-wider">
                                        <tr>
                                            <th className="px-4 py-3 font-semibold">Product Pair</th>
                                            <th className="px-4 py-3 font-semibold">Co-Orders</th>
                                            <th className="px-4 py-3 font-semibold">Support</th>
                                            <th className="px-4 py-3 font-semibold">Confidence</th>
                                            <th className="px-4 py-3 font-semibold">Lift</th>
                                            <th className="px-4 py-3 font-semibold">p-adj</th>
                                            <th className="px-4 py-3 font-semibold">Reliability</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {bundles.map((pair, idx) => (
                                            <tr key={idx} className="border-t border-line hover:bg-surface/40">
                                                <td className="px-4 py-3 text-ink font-medium">
                                                    <div className="flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-2">
                                                        <div>
                                                            <span className="text-ink">{pair.productAName}</span>
                                                            {pair.productACategory && (
                                                                <span className="block text-[10px] font-normal text-ink-muted">{pair.productACategory}</span>
                                                            )}
                                                        </div>
                                                        <span className="text-amber-400 font-bold hidden sm:inline">+</span>
                                                        <div>
                                                            <span className="text-ink">{pair.productBName}</span>
                                                            {pair.productBCategory && (
                                                                <span className="block text-[10px] font-normal text-ink-muted">{pair.productBCategory}</span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3 font-semibold text-amber-400 whitespace-nowrap">
                                                    {formatCount(pair.count, currency)}
                                                </td>
                                                <td className="px-4 py-3 text-ink-secondary whitespace-nowrap">
                                                    {pair.supportPct}%
                                                </td>
                                                <td className="px-4 py-3 text-ink-secondary whitespace-nowrap" title={pair.bestDirection || ""}>
                                                    {pair.confidencePct}%
                                                    {pair.confidenceAToB != null && pair.confidenceBToA != null && (
                                                        <span className="block text-[10px] text-ink-muted">
                                                            A→B {pair.confidenceAToB}% · B→A {pair.confidenceBToA}%
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3 text-sky-300 font-semibold whitespace-nowrap">
                                                    {pair.lift}x
                                                </td>
                                                <td className="px-4 py-3 text-ink-muted whitespace-nowrap">
                                                    {pair.adjustedPValue != null ? pair.adjustedPValue : "—"}
                                                </td>
                                                <td className="px-4 py-3 whitespace-nowrap">
                                                    <span
                                                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                                            pair.isSignificant
                                                                ? pair.strength === "Strong"
                                                                    ? "bg-amber-500/15 border-amber-500/35 text-amber-300"
                                                                    : "bg-sky-500/10 border-sky-500/25 text-sky-300"
                                                                : "bg-surface border-line-strong text-ink-muted"
                                                        }`}
                                                    >
                                                        {pair.isSignificant
                                                            ? pair.strength
                                                            : pair.reliabilityLabel || "May be random chance"}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </>
            )}
        </div>
    );
};

export default AIRecommendations;
