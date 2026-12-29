
import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import apiClient from "../api/client";
import { formatCount, formatCurrency, formatDatasetType } from "../utils/formatters";

import Sidebar from "../components/Sidebar";
import Navbar from "../components/Navbar";
import MetricCard from "../components/MetricCard";
import WorkspaceBanner from "../components/WorkspaceBanner";
import SalesAnalytics from "../components/SalesAnalytics";
import NoticeAlert from "../components/NoticeAlert";
import DemandForecasting from "../components/DemandForecasting";
import CustomerSegmentation from "../components/CustomerSegmentation";
import AIRecommendations from "../components/AIRecommendations";

const Dashboard = () => {
    const navigate = useNavigate();

    const [workspace, setWorkspace] = useState(null);
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    const [analyticsLoading, setAnalyticsLoading] = useState(true);
    const [analyticsError, setAnalyticsError] = useState("");

    const [error, setError] = useState("");

    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [activeMenu, setActiveMenu] = useState("Overview");
    const [notice, setNotice] = useState("");
    const [noticeType, setNoticeType] = useState("warning");

    // Simple frontend cache so switching dashboard menus keeps already-loaded ML results
    const [segmentationCache, setSegmentationCache] = useState(null);
    const [demandCache, setDemandCache] = useState({});
    const [recommendationsCache, setRecommendationsCache] = useState(null);

    const handleDemandLoaded = useCallback((horizon, result) => {
        setDemandCache((prev) => ({
            ...prev,
            [horizon]: result
        }));
    }, []);

    const [analytics, setAnalytics] = useState({
        totalFiles: 0,
        totalRecords: 0,
        storedRecords: 0,
        totalOrders: 0,
        totalOrdersAllStatuses: 0,
        eligibleOrdersCount: null,
        totalProducts: 0,
        totalCustomers: 0,
        totalRevenue: null,
        totalGrossProfit: null,
        hasCostData: false,
        hasProfitData: false,
        averageOrderValue: null,
        aovNote: "",
        currency: null,
        currencySymbol: "",
        currencyNote: "",
        excludedOrdersCount: 0,
        excludedStatusesLabel: "",
        hasPartiallyRefunded: false,
        partiallyRefundedOrdersCount: 0,
        partialRefundNotice: "",
        salesTrend: [],
        topProducts: [],
        revenueSource: null,
        revenueNote: "",
        metricsInfo: {},
        incompleteFiles: [],
        files: []
    });

    const menuItems = [
        { name: "Overview", icon: "⌂" },
        { name: "Business Analytics", icon: "▥" },
        { name: "Demand Forecasting", icon: "↗" },
        { name: "Customer Segmentation", icon: "♙" },
        { name: "AI Recommendations", icon: "✧" }
    ];

    // Load workspace
    useEffect(() => {
        const setupWorkspace = async () => {
            try {
                setLoading(true);
                setError("");

                const response = await apiClient.get("/api/workspaces");

                let currentWorkspace = response.data.workspace;

                if (!currentWorkspace) {
                    const createResponse = await apiClient.post("/api/workspaces", {});

                    currentWorkspace = createResponse.data.workspace;
                }

                setWorkspace(currentWorkspace);

            } catch (err) {
                if (err.response?.status === 401) {
                    navigate("/login");
                    return;
                }

                setError(
                    err.response?.data?.message ||
                    "Unable to load your workspace."
                );

            } finally {
                setLoading(false);
            }
        };

        setupWorkspace();
    }, [navigate]);

    // Load user profile
    useEffect(() => {
        const fetchProfile = async () => {
            try {
                const response = await apiClient.get("/api/auth/me");

                setUser(response.data.user);

            } catch (err) {
                if (err.response?.status === 401) {
                    navigate("/login");
                }
            }
        };

        fetchProfile();
    }, [navigate]);

    // Load business analytics
    const fetchAnalytics = useCallback(async () => {
        try {
            setAnalyticsLoading(true);
            setAnalyticsError("");

            const response = await apiClient.get("/api/analytics");

            const data = response.data;

            setAnalytics({
                totalFiles: Number(data.totalFiles) || 0,
                totalRecords: Number(data.totalRecords) || 0,
                storedRecords: Number(data.storedRecords ?? data.totalRecords) || 0,
                totalOrders: Number(data.totalOrders) || 0,
                totalOrdersAllStatuses: Number(data.totalOrdersAllStatuses ?? data.totalOrders) || 0,
                eligibleOrdersCount:
                    data.eligibleOrdersCount !== undefined && data.eligibleOrdersCount !== null
                        ? Number(data.eligibleOrdersCount)
                        : null,
                totalProducts: Number(data.totalProducts) || 0,
                totalCustomers: Number(data.totalCustomers) || 0,
                totalRevenue:
                    data.totalRevenue !== undefined && data.totalRevenue !== null
                        ? Number(data.totalRevenue)
                        : null,
                totalGrossProfit:
                    data.totalGrossProfit !== undefined && data.totalGrossProfit !== null
                        ? Number(data.totalGrossProfit)
                        : null,
                hasCostData: Boolean(data.hasCostData),
                hasProfitData: Boolean(data.hasProfitData),
                averageOrderValue:
                    data.averageOrderValue !== undefined && data.averageOrderValue !== null
                        ? Number(data.averageOrderValue)
                        : null,
                aovNote: data.aovNote || "",
                currency: data.currency || null,
                currencySymbol: data.currencySymbol || "",
                currencyNote: data.currencyNote || "",
                excludedOrdersCount: Number(data.excludedOrdersCount) || 0,
                excludedStatusesLabel: data.excludedStatusesLabel || "",
                hasPartiallyRefunded: Boolean(data.hasPartiallyRefunded),
                partiallyRefundedOrdersCount: Number(data.partiallyRefundedOrdersCount) || 0,
                partialRefundNotice: data.partialRefundNotice || "",
                salesTrend: Array.isArray(data.salesTrend) ? data.salesTrend : [],
                topProducts: Array.isArray(data.topProducts) ? data.topProducts : [],
                revenueSource: data.revenueSource || null,
                revenueNote: data.revenueNote || "",
                metricsInfo: data.metricsInfo || {},
                incompleteFiles: Array.isArray(data.incompleteFiles)
                    ? data.incompleteFiles
                    : [],
                files: Array.isArray(data.files) ? data.files : []
            });

            if (
                Array.isArray(data.incompleteFiles) &&
                data.incompleteFiles.length > 0
            ) {
                const first = data.incompleteFiles[0];

                setNoticeType("warning");
                setNotice(
                    `Incomplete dataset detected: "${first.fileName}" has ${formatCount(first.storedRecords, data.currency)} of ${formatCount(first.expectedRecords, data.currency)} records stored. Analytics reflect the available stored rows.`
                );
            } else {
                setNotice("");
            }

        } catch (err) {
            if (err.response?.status === 401) {
                navigate("/login");
                return;
            }

            const message =
                err.response?.data?.message ||
                "Unable to load business analytics. Please check that the backend is running.";

            setAnalyticsError(message);
            setNoticeType("error");
            setNotice(message);

        } finally {
            setAnalyticsLoading(false);
        }
    }, [navigate]);

    useEffect(() => {
        const timer = setTimeout(() => {
            fetchAnalytics();
        }, 0);

        return () => clearTimeout(timer);
    }, [fetchAnalytics]);

    // Logout
    const handleLogout = async () => {
        try {
            await apiClient.post("/api/auth/logout", {});

            navigate("/login");

        } catch {
            setNoticeType("error");
            setNotice("Unable to logout. Please try again.");
        }
    };

    // Sidebar navigation
    const handleMenuClick = (name) => {
        setActiveMenu(name);
        setMobileMenuOpen(false);
    };

    // Loading screen
    if (loading) {
        return (
            <div className="min-h-screen bg-asphalt flex items-center justify-center text-ink">
                <div className="text-center">
                    <div className="h-12 w-12 border-4 border-line-strong border-t-amber-400 rounded-full animate-spin mx-auto mb-5" />

                    <h2 className="text-lg font-semibold">
                        Preparing your workspace
                    </h2>

                    <p className="text-sm text-ink-secondary mt-2">
                        Please wait while we load your business dashboard.
                    </p>
                </div>
            </div>
        );
    }

    // Error screen
    if (error) {
        return (
            <div className="min-h-screen bg-asphalt flex flex-col items-center justify-center text-ink p-6">
                <div className="bg-card border border-line rounded-2xl p-8 text-center max-w-md w-full">
                    <div className="h-12 w-12 mx-auto rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 flex items-center justify-center text-2xl font-bold mb-4">
                        !
                    </div>

                    <h2 className="text-xl font-bold mb-2">
                        Workspace unavailable
                    </h2>

                    <p className="text-sm text-red-400 mb-6">
                        {error}
                    </p>

                    <div className="flex flex-col sm:flex-row gap-3 justify-center">
                        <button
                            onClick={() => window.location.reload()}
                            className="bg-amber-500 hover:bg-amber-400 text-charcoal px-6 py-3 rounded-xl font-bold text-sm transition"
                        >
                            Try Again
                        </button>

                        <button
                            onClick={() => navigate("/login")}
                            className="bg-surface hover:bg-surface-hover border border-line-strong text-ink px-6 py-3 rounded-xl font-semibold text-sm transition"
                        >
                            Go to Login
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    // Business metrics
    const metrics = [
        {
            title: "Total Revenue",
            icon: analytics.currencySymbol || "#",
            detail: analyticsError
                ? "Error"
                : analytics.totalRevenue !== null
                    ? formatCurrency(analytics.totalRevenue, analytics.currency, analytics.currencySymbol)
                    : "Not available",
            subtitle: analyticsError
                ? "Unable to fetch revenue"
                : [
                    analytics.revenueNote || "Calculated from available sales amount data",
                    analytics.totalRevenue !== null && !analytics.currency ? "(currency not specified in CSV)" : ""
                ].filter(Boolean).join(" ")
        },
        {
            title: "Total Orders",
            icon: "▤",
            detail: analyticsError
                ? "Error"
                : analytics.totalOrders > 0
                    ? formatCount(analytics.totalOrders, analytics.currency)
                    : "Not available",
            subtitle: analyticsError
                ? "Unable to fetch orders"
                : analytics.metricsInfo?.orders || "Unique eligible orders across uploaded files"
        },
        {
            title: "Total Products",
            icon: "▦",
            detail: analyticsError
                ? "Error"
                : analytics.totalProducts > 0
                    ? formatCount(analytics.totalProducts, analytics.currency)
                    : "Not available",
            subtitle: analyticsError
                ? "Unable to fetch products"
                : analytics.metricsInfo?.products || "Unique products across uploaded files"
        },
        {
            title: "Total Customers",
            icon: "♙",
            detail: analyticsError
                ? "Error"
                : analytics.totalCustomers > 0
                    ? formatCount(analytics.totalCustomers, analytics.currency)
                    : "Not available",
            subtitle: analyticsError
                ? "Unable to fetch customers"
                : analytics.metricsInfo?.customers || "Unique customers across uploaded files"
        }
    ];

    // Reusable metric section
    const showMetrics = () => (
        <section className="mb-8">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
                <div>
                    <h2 className="text-lg font-bold text-ink">
                        Business Performance
                    </h2>

                    <p className="text-xs text-ink-secondary mt-1">
                        Key metrics calculated from your uploaded CSV datasets.
                    </p>
                </div>

                <button
                    onClick={fetchAnalytics}
                    disabled={analyticsLoading}
                    className="self-start sm:self-auto px-3.5 py-2 rounded-xl bg-surface hover:bg-surface-hover border border-line text-xs font-semibold text-ink-secondary hover:text-amber-400 transition disabled:opacity-50"
                >
                    {analyticsLoading ? "Refreshing..." : "↻ Refresh Analytics"}
                </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
                {metrics.map((item) => (
                    <MetricCard
                        key={item.title}
                        title={item.title}
                        icon={item.icon}
                        detail={item.detail}
                        subtitle={item.subtitle}
                        loading={analyticsLoading}
                    />
                ))}
            </div>

            {!analyticsLoading && !analyticsError && analytics.hasPartiallyRefunded && (
                <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-300 leading-relaxed">
                    {analytics.partialRefundNotice || "Partially refunded orders are counted at full line_total because the CSV does not contain the actual refund amount."}{" "}
                    {analytics.partiallyRefundedOrdersCount > 0 && (
                        <span className="text-amber-200/90">
                            ({formatCount(analytics.partiallyRefundedOrdersCount, analytics.currency)} partially refunded order{analytics.partiallyRefundedOrdersCount === 1 ? "" : "s"} detected.)
                        </span>
                    )}
                </div>
            )}
        </section>
    );

    // Uploaded files summary card
    const showDataSummaryCard = () => (
        <div className="bg-card border border-line rounded-2xl p-5 sm:p-6 flex flex-col justify-between h-full">
            <div>
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <h3 className="text-base font-bold text-ink">
                            Your Business Data
                        </h3>

                        <p className="text-xs text-ink-secondary mt-1">
                            Uploaded CSV datasets overview
                        </p>
                    </div>

                    <span className="h-9 w-9 rounded-xl bg-surface border border-line flex items-center justify-center text-amber-400 text-sm">
                        ▤
                    </span>
                </div>

                <div className="grid grid-cols-2 gap-3 mt-6">
                    <div className="rounded-xl bg-surface border border-line p-4">
                        <p className="text-[11px] uppercase tracking-wider text-ink-muted">
                            Uploaded Files
                        </p>

                        <p className="text-2xl font-bold text-ink mt-1.5">
                            {analyticsLoading
                                ? "..."
                                : analyticsError
                                    ? "—"
                                    : analytics.totalFiles}
                        </p>
                    </div>

                    <div className="rounded-xl bg-surface border border-line p-4">
                        <p className="text-[11px] uppercase tracking-wider text-ink-muted">
                            Total Records
                        </p>

                        <p className="text-2xl font-bold text-ink mt-1.5">
                            {analyticsLoading
                                ? "..."
                                : analyticsError
                                    ? "—"
                                    : formatCount(analytics.storedRecords, analytics.currency)}
                        </p>
                    </div>
                </div>

                <div className="mt-5 space-y-2.5 max-h-48 overflow-y-auto pr-1">
                    {analyticsLoading ? (
                        <div className="space-y-2">
                            <div className="h-12 rounded-xl bg-surface animate-pulse" />
                            <div className="h-12 rounded-xl bg-surface animate-pulse" />
                        </div>
                    ) : analytics.files.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-line-strong bg-surface/30 p-4 text-center">
                            <p className="text-xs text-ink-secondary">
                                No datasets uploaded yet.
                            </p>
                        </div>
                    ) : (
                        analytics.files.map((file) => (
                            <div
                                key={file._id}
                                className="flex items-center justify-between gap-3 rounded-xl bg-surface/70 border border-line px-3.5 py-2.5"
                            >
                                <div className="min-w-0">
                                    <p className="text-xs font-medium text-ink truncate">
                                        {file.fileName}
                                    </p>

                                    <p className="text-[11px] text-ink-muted mt-0.5">
                                        {formatDatasetType(file.detectedType)} · {formatCount(file.storedRecords, analytics.currency)} rows · {file.headersCount} cols
                                    </p>
                                </div>

                                <span
                                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 border ${
                                        file.isComplete
                                            ? "bg-surface border-line-strong text-ink-secondary"
                                            : "bg-amber-500/10 border-amber-500/25 text-amber-300"
                                    }`}
                                >
                                    {file.isComplete ? "Complete" : "Partial"}
                                </span>
                            </div>
                        ))
                    )}
                </div>
            </div>

            <button
                onClick={() => navigate("/upload-data")}
                className="w-full mt-6 bg-amber-500 hover:bg-amber-400 text-charcoal rounded-xl py-3 text-sm font-bold transition"
            >
                Manage Business Data
            </button>
        </div>
    );

    // Section content
    const renderSection = () => {
        switch (activeMenu) {
            case "Overview":
                return (
                    <>
                        {showMetrics()}

                        <section className="grid grid-cols-1 xl:grid-cols-5 gap-5">
                            <div className="xl:col-span-3 min-w-0">
                                <SalesAnalytics
                                    sales={analytics.salesTrend}
                                    loading={analyticsLoading}
                                    error={analyticsError}
                                    note={analytics.metricsInfo?.salesTrend}
                                    currency={analytics.currency}
                                    currencySymbol={analytics.currencySymbol}
                                    onRetry={fetchAnalytics}
                                />
                            </div>

                            <div className="xl:col-span-2 min-w-0">
                                {showDataSummaryCard()}
                            </div>
                        </section>
                    </>
                );

            case "Business Analytics":
                return (
                    <div className="space-y-6">
                        {showMetrics()}

                        <SalesAnalytics
                            sales={analytics.salesTrend}
                            loading={analyticsLoading}
                            error={analyticsError}
                            note={analytics.metricsInfo?.salesTrend}
                            currency={analytics.currency}
                            currencySymbol={analytics.currencySymbol}
                            onRetry={fetchAnalytics}
                        />

                        {/* Average Order Value + Top-Selling Products */}
                        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
                            <div className="bg-card border border-line rounded-2xl p-5 sm:p-6">
                                <p className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                                    Average Order Value
                                </p>
                                <p className="text-3xl font-bold text-amber-400 mt-4">
                                    {analyticsError
                                        ? "Error"
                                        : analytics.averageOrderValue !== null
                                            ? formatCurrency(analytics.averageOrderValue, analytics.currency, analytics.currencySymbol)
                                            : "Not available"}
                                </p>
                                <p className="text-xs text-ink-muted mt-3 leading-relaxed">
                                    {analyticsError
                                        ? "Unable to calculate Average Order Value right now."
                                        : analytics.aovNote || "Calculated as Total Revenue divided by unique eligible orders."}
                                </p>
                                {!analyticsError && analytics.hasProfitData && analytics.totalGrossProfit !== null && (
                                    <div className="mt-4 pt-4 border-t border-line">
                                        <p className="text-[11px] uppercase tracking-wider text-ink-muted">
                                            Gross Profit (Eligible Orders)
                                        </p>
                                        <p className="text-lg font-bold text-ink mt-1">
                                            {formatCurrency(analytics.totalGrossProfit, analytics.currency, analytics.currencySymbol)}
                                        </p>
                                    </div>
                                )}
                            </div>

                            <div className="xl:col-span-2 bg-card border border-line rounded-2xl p-5 sm:p-6">
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                                    <div>
                                        <h3 className="text-base font-bold text-ink">
                                            Top-Selling Products
                                        </h3>
                                        <p className="text-xs text-ink-secondary mt-1">
                                            Ranked from your sales or order items data (catalog-only rows excluded).
                                        </p>
                                    </div>
                                </div>

                                {!analytics.topProducts?.length ? (
                                    <div className="rounded-xl border border-dashed border-line-strong bg-surface/30 p-6 text-center text-xs text-ink-secondary">
                                        No product sales rows found yet. Upload an order items or sales CSV with product and price columns.
                                    </div>
                                ) : (
                                    <div className="overflow-x-auto border border-line rounded-xl">
                                        <table className="w-full text-xs text-left">
                                            <thead className="bg-surface text-amber-400 uppercase tracking-wider">
                                                <tr>
                                                    <th className="px-4 py-3 font-semibold">Product</th>
                                                    <th className="px-4 py-3 font-semibold">Orders</th>
                                                    <th className="px-4 py-3 font-semibold">Units</th>
                                                    <th className="px-4 py-3 font-semibold">Revenue</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {analytics.topProducts.map((prod) => (
                                                    <tr key={prod.product} className="border-t border-line hover:bg-surface/40">
                                                        <td className="px-4 py-3 font-medium text-ink max-w-xs truncate" title={prod.productName || prod.product}>
                                                            {prod.productName || prod.product}
                                                            {prod.category && (
                                                                <span className="block text-[10px] text-ink-muted">{prod.category}</span>
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-3 text-ink-secondary">
                                                            {formatCount(prod.orders, analytics.currency)}
                                                        </td>
                                                        <td className="px-4 py-3 text-ink-secondary">
                                                            {formatCount(prod.quantity, analytics.currency)}
                                                        </td>
                                                        <td className="px-4 py-3 font-semibold text-amber-400">
                                                            {formatCurrency(prod.revenue, analytics.currency, analytics.currencySymbol)}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                );

            case "Demand Forecasting":
                return (
                    <DemandForecasting
                        cachedData={demandCache}
                        onDataLoaded={handleDemandLoaded}
                    />
                );

            case "Customer Segmentation":
                return (
                    <CustomerSegmentation
                        cachedData={segmentationCache}
                        onDataLoaded={setSegmentationCache}
                    />
                );

            case "AI Recommendations":
                return (
                    <AIRecommendations
                        cachedData={recommendationsCache}
                        onDataLoaded={setRecommendationsCache}
                    />
                );

            default:
                return null;
        }
    };

    return (
        <div className="min-h-screen bg-asphalt text-ink flex">
            <Sidebar
                menuItems={menuItems}
                activeMenu={activeMenu}
                onMenuClick={handleMenuClick}
                onLogout={handleLogout}
                mobileMenuOpen={mobileMenuOpen}
                onCloseMobile={() => setMobileMenuOpen(false)}
            />

            <main className="flex-1 min-w-0">
                <Navbar
                    activeMenu={activeMenu}
                    workspace={workspace}
                    user={user}
                    onLogout={handleLogout}
                    onOpenMobileMenu={() => setMobileMenuOpen(true)}
                />

                <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 py-8 lg:py-10">
                    <section className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6 mb-8">
                        <div>
                            <p className="text-xs text-amber-400 font-bold tracking-widest uppercase mb-2.5">
                                {activeMenu}
                            </p>

                            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-ink">
                                {activeMenu === "Overview"
                                    ? `Welcome back${user?.name ? `, ${user.name}` : ""}`
                                    : activeMenu}
                            </h1>

                            <p className="text-sm text-ink-secondary mt-2.5">
                                {activeMenu === "Overview"
                                    ? "Monitor your e-commerce performance with ProductPulse AI."
                                    : `Explore and manage your ${activeMenu.toLowerCase()} workspace.`}
                            </p>
                        </div>

                        <button
                            onClick={() => navigate("/upload-data")}
                            className="self-start lg:self-auto bg-amber-500 hover:bg-amber-400 text-charcoal px-6 py-3 rounded-xl text-sm font-bold transition"
                        >
                            + Upload Business Data
                        </button>
                    </section>

                    <NoticeAlert
                        notice={notice}
                        type={noticeType}
                        onClose={() => setNotice("")}
                    />

                    <div className="mb-8">
                        <WorkspaceBanner
                            workspaceName={workspace?.name}
                            totalFiles={analytics.totalFiles}
                        />
                    </div>

                    {renderSection()}

                    <footer className="mt-12 pt-6 border-t border-line flex flex-col sm:flex-row justify-between gap-3 text-xs text-ink-muted">
                        <p>
                            © 2026 ProductPulse AI. All rights reserved.
                        </p>

                        <p>
                            AI-Powered E-Commerce Intelligence & Decision Support
                        </p>
                    </footer>
                </div>
            </main>
        </div>
    );
};

export default Dashboard;
