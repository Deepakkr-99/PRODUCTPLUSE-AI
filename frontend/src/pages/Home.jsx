import { useState } from "react";
import { Link } from "react-router-dom";

const features = [
    {
        number: "01",
        title: "Business Analytics",
        description:
            "Track unique orders, products, customers, total revenue, and monthly sales trends calculated directly from your uploaded CSV datasets."
    },
    {
        number: "02",
        title: "Demand Forecasting",
        description:
            "Estimate future store and eligible product demand from your own sales history using time-based validation and transparent error metrics."
    },
    {
        number: "03",
        title: "Customer Segmentation",
        description:
            "Group your buyers using Recency, Frequency, and Monetary Value so you can understand high-value, regular, and inactive customers."
    },
    {
        number: "04",
        title: "AI Recommendations",
        description:
            "Identify top-performing products, slow-moving items, declining trends, and frequently bought-together combinations supported by your orders."
    },
    {
        number: "05",
        title: "Centralized CSV Data Management",
        description:
            "Upload single or multi-file e-commerce CSVs from one place. Each file stays organized under your own account with automatic column detection."
    }
];

const steps = [
    {
        step: "1",
        title: "Create your account",
        description:
            "Register a private seller account to unlock your own dedicated business workspace."
    },
    {
        step: "2",
        title: "Upload your business CSV data",
        description:
            "Use the central Upload Business Data page to import orders, order items, products, customers, or sales files."
    },
    {
        step: "3",
        title: "Let the system process your data",
        description:
            "ProductPulse AI validates headers, checks duplicates, detects currency when available, and links matching IDs safely."
    },
    {
        step: "4",
        title: "Explore business analytics",
        description:
            "Monitor revenue trends, order volume, top-selling products, and uploaded dataset status from one dashboard."
    },
    {
        step: "5",
        title: "Get useful business insights",
        description:
            "Open Demand Forecasting, Customer Segmentation, and AI Recommendations to support smarter business decisions."
    }
];

const benefits = [
    {
        title: "Private Seller Isolation",
        description:
            "Every imported CSV record and metric is linked strictly to the logged-in seller account."
    },
    {
        title: "No Manual Configuration",
        description:
            "Flexible header matching identifies common order, customer, product, date, and revenue column names automatically."
    },
    {
        title: "Honest Data Reporting",
        description:
            "Missing columns, insufficient sales history, and unspecified currencies are clearly explained instead of guessed."
    },
    {
        title: "One Central Upload Flow",
        description:
            "Upload datasets once from a single management page and every supported module reads from that same data."
    }
];

const Home = () => {
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    const closeMenu = () => {
        setMobileMenuOpen(false);
    };

    return (
        <div id="home" className="min-h-screen bg-asphalt text-ink">
            {/* Header */}
            <header className="sticky top-0 z-40 border-b border-line bg-charcoal/95 backdrop-blur">
                <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between gap-4">
                    <a href="#home" className="flex items-center gap-3 shrink-0">
                        <div className="h-9 w-9 rounded-xl bg-amber-500 flex items-center justify-center text-charcoal font-black text-lg">
                            P
                        </div>
                        <span className="text-xl font-bold tracking-tight">
                            ProductPulse <span className="text-amber-400">AI</span>
                        </span>
                    </a>

                    {/* Desktop Navigation */}
                    <nav className="hidden md:flex items-center gap-7 text-sm text-ink-secondary">
                        <a href="#home" className="hover:text-ink transition">
                            Home
                        </a>
                        <a href="#features" className="hover:text-ink transition">
                            Features
                        </a>
                        <a href="#how-it-works" className="hover:text-ink transition">
                            How It Works
                        </a>
                        <a href="#about" className="hover:text-ink transition">
                            About
                        </a>
                    </nav>

                    {/* Auth Buttons */}
                    <div className="hidden md:flex items-center gap-3">
                        <Link
                            to="/login"
                            className="px-4 py-2 rounded-xl border border-line-strong bg-surface text-sm font-medium text-ink hover:border-amber-500/60 transition"
                        >
                            Login
                        </Link>
                        <Link
                            to="/register"
                            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-charcoal text-sm font-bold transition"
                        >
                            Get Started
                        </Link>
                    </div>

                    {/* Mobile Menu Toggle */}
                    <button
                        type="button"
                        onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                        className="md:hidden text-2xl text-ink-secondary hover:text-ink px-2 py-1 rounded-lg hover:bg-surface transition"
                        aria-label="Toggle navigation menu"
                    >
                        {mobileMenuOpen ? "×" : "☰"}
                    </button>
                </div>

                {/* Mobile Navigation */}
                {mobileMenuOpen && (
                    <div className="md:hidden border-t border-line bg-charcoal px-6 py-4 space-y-3">
                        <a href="#home" onClick={closeMenu} className="block text-sm text-ink-secondary hover:text-ink py-1">
                            Home
                        </a>
                        <a href="#features" onClick={closeMenu} className="block text-sm text-ink-secondary hover:text-ink py-1">
                            Features
                        </a>
                        <a href="#how-it-works" onClick={closeMenu} className="block text-sm text-ink-secondary hover:text-ink py-1">
                            How It Works
                        </a>
                        <a href="#about" onClick={closeMenu} className="block text-sm text-ink-secondary hover:text-ink py-1">
                            About
                        </a>
                        <div className="pt-3 border-t border-line flex flex-col sm:flex-row gap-3">
                            <Link
                                to="/login"
                                onClick={closeMenu}
                                className="text-center px-4 py-2.5 rounded-xl border border-line-strong bg-surface text-sm font-medium text-ink"
                            >
                                Login
                            </Link>
                            <Link
                                to="/register"
                                onClick={closeMenu}
                                className="text-center px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-charcoal text-sm font-bold"
                            >
                                Get Started
                            </Link>
                        </div>
                    </div>
                )}
            </header>

            {/* Hero Section */}
            <section className="max-w-7xl mx-auto px-6 py-16 md:py-24">
                <div className="grid lg:grid-cols-2 gap-12 items-center">
                    <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-amber-400 mb-4">
                            E-Commerce Business Intelligence SaaS
                        </p>

                        <h1 className="text-4xl sm:text-5xl xl:text-6xl font-bold leading-tight tracking-tight text-ink">
                            Smarter E-Commerce Decisions with{" "}
                            <span className="text-amber-400">
                                Business Intelligence.
                            </span>
                        </h1>

                        <p className="text-ink-secondary text-base sm:text-lg leading-relaxed mt-6 max-w-xl">
                            Built for e-commerce sellers and business owners. Upload your own sales,
                            order, product, and customer CSV datasets to explore analytics, forecasts,
                            customer segments, and practical recommendations in one workspace.
                        </p>

                        <div className="mt-8 flex flex-wrap gap-4">
                            <Link
                                to="/register"
                                className="px-6 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-charcoal text-sm font-bold transition"
                            >
                                Get Started
                            </Link>
                            <a
                                href="#features"
                                className="px-6 py-3.5 rounded-xl border border-line-strong bg-surface hover:bg-surface-hover text-ink text-sm font-semibold transition"
                            >
                                Explore Features
                            </a>
                        </div>
                    </div>

                    {/* Interface Preview (Layout Illustration Only) */}
                    <div className="bg-card border border-line rounded-2xl p-6 shadow-2xl">
                        <div className="flex items-center justify-between border-b border-line pb-4 mb-5">
                            <div>
                                <p className="text-xs font-bold uppercase tracking-wider text-amber-400">
                                    Seller Workspace
                                </p>
                                <h2 className="text-base font-semibold text-ink mt-1">
                                    Business Intelligence Modules
                                </h2>
                            </div>
                            <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-surface border border-line text-ink-muted">
                                Interface Preview
                            </span>
                        </div>

                        <div className="grid grid-cols-2 gap-3 mb-5">
                            <div className="rounded-xl bg-surface border border-line p-4">
                                <p className="text-[11px] uppercase tracking-wider text-ink-muted">
                                    Revenue
                                </p>
                                <p className="text-sm font-semibold text-ink mt-2">
                                    From your CSV data
                                </p>
                            </div>
                            <div className="rounded-xl bg-surface border border-line p-4">
                                <p className="text-[11px] uppercase tracking-wider text-ink-muted">
                                    Orders & Customers
                                </p>
                                <p className="text-sm font-semibold text-ink mt-2">
                                    Unique counts by ID
                                </p>
                            </div>
                        </div>

                        {/* Stylized Trend Bars */}
                        <div className="rounded-xl bg-asphalt border border-line p-4 mb-5">
                            <div className="flex items-center justify-between mb-3">
                                <p className="text-xs font-medium text-ink-secondary">
                                    Monthly Trend & Forecast View
                                </p>
                                <span className="text-[11px] text-amber-400">
                                    Seller-Specific
                                </span>
                            </div>
                            <div className="h-24 flex items-end gap-2">
                                {[35, 48, 42, 60, 56, 72, 68, 84, 78, 92].map((height, idx) => (
                                    <div
                                        key={idx}
                                        className={`flex-1 rounded-t ${
                                            idx >= 8 ? "bg-amber-300/70" : "bg-amber-500/80"
                                        }`}
                                        style={{ height: `${height}%` }}
                                    />
                                ))}
                            </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2.5 text-center text-[11px]">
                            <div className="rounded-lg bg-surface border border-line py-2 px-1 text-ink-secondary">
                                Forecasting
                            </div>
                            <div className="rounded-lg bg-surface border border-line py-2 px-1 text-ink-secondary">
                                Segmentation
                            </div>
                            <div className="rounded-lg bg-surface border border-line py-2 px-1 text-ink-secondary">
                                Recommendations
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Features Section */}
            <section id="features" className="border-t border-line bg-charcoal/40 py-16 md:py-20">
                <div className="max-w-7xl mx-auto px-6">
                    <div className="max-w-2xl mb-12">
                        <p className="text-xs font-bold uppercase tracking-widest text-amber-400 mb-3">
                            Platform Features
                        </p>
                        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-ink">
                            Everything a Seller Needs to Read Their Data
                        </h2>
                        <p className="text-sm sm:text-base text-ink-secondary mt-3 leading-relaxed">
                            ProductPulse AI connects your uploaded business CSVs directly to
                            analytics and decision-support modules without manual coding.
                        </p>
                    </div>

                    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
                        {features.map((feature) => (
                            <div
                                key={feature.number}
                                className="rounded-2xl bg-card border border-line p-6 hover:border-amber-500/50 transition"
                            >
                                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-bold">
                                    {feature.number}
                                </span>
                                <h3 className="text-lg font-semibold text-ink mt-4">
                                    {feature.title}
                                </h3>
                                <p className="text-sm text-ink-secondary mt-2 leading-relaxed">
                                    {feature.description}
                                </p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* How It Works Section */}
            <section id="how-it-works" className="border-t border-line py-16 md:py-20">
                <div className="max-w-7xl mx-auto px-6">
                    <div className="max-w-2xl mb-12">
                        <p className="text-xs font-bold uppercase tracking-widest text-amber-400 mb-3">
                            How It Works
                        </p>
                        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-ink">
                            From CSV Files to Clear Business Insights
                        </h2>
                    </div>

                    <div className="space-y-4">
                        {steps.map((item) => (
                            <div
                                key={item.step}
                                className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-2xl bg-card border border-line px-6 py-5"
                            >
                                <div className="h-10 w-10 shrink-0 rounded-xl bg-amber-500 text-charcoal flex items-center justify-center font-black text-base">
                                    {item.step}
                                </div>
                                <div>
                                    <h3 className="text-base font-semibold text-ink">
                                        {item.title}
                                    </h3>
                                    <p className="text-sm text-ink-secondary mt-1">
                                        {item.description}
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* About & Benefits Section */}
            <section id="about" className="border-t border-line bg-charcoal/40 py-16 md:py-20">
                <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-2 gap-12 items-start">
                    <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-amber-400 mb-3">
                            About ProductPulse AI
                        </p>
                        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-ink">
                            Built for E-Commerce Sellers, Not Shoppers
                        </h2>
                        <p className="text-sm sm:text-base text-ink-secondary mt-5 leading-relaxed">
                            ProductPulse AI is a seller-focused business intelligence and decision
                            support platform. Instead of offering a storefront, it gives online
                            store owners a private workspace to turn exported CSV spreadsheets into
                            structured sales analytics, demand estimates, customer groups, and
                            product insights.
                        </p>
                        <p className="text-sm sm:text-base text-ink-secondary mt-4 leading-relaxed">
                            Powered by React, Express, MongoDB Atlas, and a Python FastAPI ML
                            service, the platform keeps each seller&apos;s data separated and
                            reports honest limitations whenever additional data is needed.
                        </p>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-4">
                        {benefits.map((item) => (
                            <div
                                key={item.title}
                                className="rounded-2xl bg-card border border-line p-5"
                            >
                                <h3 className="text-sm font-semibold text-amber-400">
                                    {item.title}
                                </h3>
                                <p className="text-xs text-ink-secondary mt-2 leading-relaxed">
                                    {item.description}
                                </p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* Call To Action Section */}
            <section className="border-t border-line py-16 md:py-20">
                <div className="max-w-4xl mx-auto px-6 text-center">
                    <p className="text-xs font-bold uppercase tracking-widest text-amber-400 mb-3">
                        Ready to Start
                    </p>
                    <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-ink">
                        Turn Your Store CSV Data into Clear Decisions
                    </h2>
                    <p className="text-sm sm:text-base text-ink-secondary mt-4 max-w-2xl mx-auto leading-relaxed">
                        Create your account, upload your e-commerce datasets from one central page,
                        and explore your private analytics dashboard.
                    </p>
                    <div className="mt-8 flex flex-wrap justify-center gap-4">
                        <Link
                            to="/register"
                            className="px-7 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-charcoal text-sm font-bold transition"
                        >
                            Get Started
                        </Link>
                        <Link
                            to="/login"
                            className="px-7 py-3.5 rounded-xl border border-line-strong bg-surface hover:bg-surface-hover text-ink text-sm font-semibold transition"
                        >
                            Sign In
                        </Link>
                    </div>
                </div>
            </section>

            {/* Footer */}
            <footer className="border-t border-line bg-charcoal">
                <div className="max-w-7xl mx-auto px-6 py-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-8">
                    <div>
                        <div className="flex items-center gap-2.5">
                            <div className="h-8 w-8 rounded-lg bg-amber-500 flex items-center justify-center text-charcoal font-black">
                                P
                            </div>
                            <span className="text-lg font-bold tracking-tight">
                                ProductPulse <span className="text-amber-400">AI</span>
                            </span>
                        </div>
                        <p className="text-xs text-ink-muted mt-3 leading-relaxed max-w-xs">
                            Seller-focused e-commerce business intelligence and decision support
                            platform for turning CSV data into actionable insights.
                        </p>
                    </div>

                    <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-ink-secondary mb-3">
                            Navigation
                        </h3>
                        <ul className="space-y-2 text-sm text-ink-muted">
                            <li>
                                <a href="#home" className="hover:text-ink transition">Home</a>
                            </li>
                            <li>
                                <a href="#features" className="hover:text-ink transition">Features</a>
                            </li>
                            <li>
                                <a href="#how-it-works" className="hover:text-ink transition">How It Works</a>
                            </li>
                            <li>
                                <a href="#about" className="hover:text-ink transition">About</a>
                            </li>
                        </ul>
                    </div>

                    <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-ink-secondary mb-3">
                            Account
                        </h3>
                        <ul className="space-y-2 text-sm text-ink-muted">
                            <li>
                                <Link to="/login" className="hover:text-ink transition">Login</Link>
                            </li>
                            <li>
                                <Link to="/register" className="hover:text-ink transition">Get Started</Link>
                            </li>
                        </ul>
                    </div>
                </div>

                <div className="border-t border-line">
                    <div className="max-w-7xl mx-auto px-6 py-5 flex flex-wrap justify-between gap-3 text-xs text-ink-muted">
                        <p>© 2026 ProductPulse AI. All rights reserved.</p>
                        <p>E-Commerce Business Intelligence & Decision Support</p>
                    </div>
                </div>
            </footer>
        </div>
    );
};

export default Home;
