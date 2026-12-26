import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import apiClient from "../api/client";

const Login = () => {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const navigate = useNavigate();
    const location = useLocation();

    const registerMessage = location.state?.message || "";

    const handleLogin = async (e) => {
        e.preventDefault();
        setError("");

        if (!email.trim() || !password) {
            setError("Please enter your email and password.");
            return;
        }

        try {
            setLoading(true);

            await apiClient.post("/api/auth/login", {
                email: email.trim(),
                password: password
            });

            navigate("/dashboard");

        } catch (err) {
            setError(
                err.response?.data?.message ||
                "Unable to connect to server. Please try again."
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-asphalt text-ink flex flex-col">
            {/* Navbar */}
            <nav className="border-b border-line bg-charcoal">
                <div className="max-w-7xl mx-auto px-6 h-20 flex justify-between items-center">
                    <Link to="/" className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-xl bg-amber-500 flex items-center justify-center text-charcoal font-black text-lg">
                            P
                        </div>
                        <span className="text-xl font-bold tracking-tight">
                            ProductPulse <span className="text-amber-400">AI</span>
                        </span>
                    </Link>

                    <div className="flex items-center gap-3">
                        <span className="hidden sm:block text-sm text-ink-secondary">
                            New to ProductPulse?
                        </span>

                        <Link
                            to="/register"
                            className="bg-surface border border-line-strong rounded-xl px-4 py-2 text-sm font-medium text-ink hover:border-amber-500/60 transition"
                        >
                            Create Account
                        </Link>
                    </div>
                </div>
            </nav>

            {/* Main Section */}
            <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-12 md:py-16 flex items-center">
                <div className="grid lg:grid-cols-2 gap-12 items-center w-full">
                    {/* Left Content */}
                    <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-amber-400 mb-4">
                            Your Business Workspace
                        </p>

                        <h1 className="text-4xl md:text-5xl xl:text-6xl font-bold leading-tight tracking-tight">
                            Welcome Back.
                            <span className="text-amber-400">
                                {" "}Let&apos;s Grow Smarter.
                            </span>
                        </h1>

                        <p className="text-ink-secondary text-base md:text-lg leading-relaxed mt-6 max-w-xl">
                            Sign in to access your business workspace, upload e-commerce CSV data,
                            and monitor real-time sales analytics.
                        </p>

                        <div className="mt-10 space-y-5">
                            <div className="flex gap-4 items-start">
                                <div className="h-10 w-10 shrink-0 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center font-bold text-sm">
                                    01
                                </div>

                                <div>
                                    <h3 className="font-semibold text-ink">
                                        Business Analytics
                                    </h3>
                                    <p className="text-sm text-ink-secondary mt-1">
                                        Track revenue, orders, products, customers, and monthly trends.
                                    </p>
                                </div>
                            </div>

                            <div className="flex gap-4 items-start">
                                <div className="h-10 w-10 shrink-0 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center font-bold text-sm">
                                    02
                                </div>

                                <div>
                                    <h3 className="font-semibold text-ink">
                                        Multi-Dataset CSV Imports
                                    </h3>
                                    <p className="text-sm text-ink-secondary mt-1">
                                        Keep Orders, Order Items, Products, and Customers neatly organized.
                                    </p>
                                </div>
                            </div>

                            <div className="flex gap-4 items-start">
                                <div className="h-10 w-10 shrink-0 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center font-bold text-sm">
                                    03
                                </div>

                                <div>
                                    <h3 className="font-semibold text-ink">
                                        AI-Ready Foundation
                                    </h3>
                                    <p className="text-sm text-ink-secondary mt-1">
                                        Structured data ready for demand forecasting and customer insights.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Login Form */}
                    <div className="w-full max-w-md mx-auto lg:ml-auto bg-card border border-line rounded-2xl p-6 sm:p-8 shadow-2xl">
                        <div className="mb-7">
                            <p className="text-xs text-amber-400 font-bold uppercase tracking-widest mb-2">
                                Welcome Back
                            </p>

                            <h2 className="text-2xl font-bold text-ink">
                                Sign In
                            </h2>

                            <p className="text-sm text-ink-secondary mt-1.5">
                                Enter your account details to continue.
                            </p>
                        </div>

                        {registerMessage && (
                            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 mb-5 text-sm text-emerald-300">
                                {registerMessage}
                            </div>
                        )}

                        <form onSubmit={handleLogin} className="space-y-5">
                            <div>
                                <label className="block text-sm text-ink-secondary mb-2">
                                    Email Address
                                </label>

                                <input
                                    type="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="Enter your email"
                                    required
                                    className="w-full bg-surface border border-line-strong rounded-xl px-4 py-3 text-sm text-ink placeholder:text-ink-muted outline-none focus:border-amber-400 transition"
                                />
                            </div>

                            <div>
                                <label className="block text-sm text-ink-secondary mb-2">
                                    Password
                                </label>

                                <div className="relative">
                                    <input
                                        type={showPassword ? "text" : "password"}
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        placeholder="Enter your password"
                                        required
                                        className="w-full bg-surface border border-line-strong rounded-xl px-4 py-3 pr-16 text-sm text-ink placeholder:text-ink-muted outline-none focus:border-amber-400 transition"
                                    />

                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-amber-400 font-semibold hover:text-amber-300"
                                    >
                                        {showPassword ? "Hide" : "Show"}
                                    </button>
                                </div>
                            </div>

                            {error && (
                                <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-300">
                                    {error}
                                </div>
                            )}

                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full bg-amber-500 hover:bg-amber-400 text-charcoal rounded-xl py-3.5 text-sm font-bold transition disabled:opacity-50"
                            >
                                {loading ? "Signing In..." : "Sign In"}
                            </button>
                        </form>

                        <p className="text-sm text-ink-secondary text-center mt-7">
                            Don&apos;t have an account?
                            <Link
                                to="/register"
                                className="text-amber-400 ml-1 font-semibold hover:underline"
                            >
                                Create Account
                            </Link>
                        </p>
                    </div>
                </div>
            </main>

            {/* Footer */}
            <footer className="border-t border-line bg-charcoal/50">
                <div className="max-w-7xl mx-auto px-6 py-5 flex flex-wrap justify-between gap-3 text-xs text-ink-muted">
                    <p>© 2026 ProductPulse AI</p>
                    <p>AI-Powered E-Commerce Intelligence Platform</p>
                </div>
            </footer>
        </div>
    );
};

export default Login;
