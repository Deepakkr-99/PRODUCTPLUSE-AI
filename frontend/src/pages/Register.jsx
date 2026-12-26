import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import apiClient from "../api/client";

const Register = () => {
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const navigate = useNavigate();

    const handleRegister = async (e) => {
        e.preventDefault();
        setError("");

        if (!name.trim() || !email.trim() || !password) {
            setError("Please fill in all fields.");
            return;
        }

        if (password.length < 6) {
            setError("Password must be at least 6 characters.");
            return;
        }

        try {
            setLoading(true);

            await apiClient.post("/api/auth/register", {
                name: name.trim(),
                email: email.trim(),
                password: password
            });

            navigate("/login", {
                state: {
                    message: "Account created successfully. Please login."
                }
            });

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
                            Already have an account?
                        </span>

                        <Link
                            to="/login"
                            className="bg-surface border border-line-strong rounded-xl px-4 py-2 text-sm font-medium text-ink hover:border-amber-500/60 transition"
                        >
                            Sign In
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
                            E-Commerce Intelligence Platform
                        </p>

                        <h1 className="text-4xl md:text-5xl xl:text-6xl font-bold leading-tight tracking-tight">
                            Understand Your Business.
                            <span className="text-amber-400">
                                {" "}Grow Smarter.
                            </span>
                        </h1>

                        <p className="text-ink-secondary text-base md:text-lg leading-relaxed mt-6 max-w-xl">
                            Manage your e-commerce datasets, monitor revenue and orders,
                            and prepare your store data for intelligent decision making.
                        </p>

                        <div className="grid sm:grid-cols-2 gap-4 mt-10">
                            <div className="bg-card border border-line rounded-2xl p-5">
                                <h3 className="font-semibold text-amber-400 text-sm">
                                    Business Analytics
                                </h3>
                                <p className="text-xs text-ink-secondary mt-2 leading-relaxed">
                                    Track revenue, unique orders, products, and customers accurately.
                                </p>
                            </div>

                            <div className="bg-card border border-line rounded-2xl p-5">
                                <h3 className="font-semibold text-amber-400 text-sm">
                                    Sales Trends
                                </h3>
                                <p className="text-xs text-ink-secondary mt-2 leading-relaxed">
                                    Visualize monthly sales performance across linked CSV datasets.
                                </p>
                            </div>

                            <div className="bg-card border border-line rounded-2xl p-5">
                                <h3 className="font-semibold text-amber-400 text-sm">
                                    Demand Forecasting
                                </h3>
                                <p className="text-xs text-ink-secondary mt-2 leading-relaxed">
                                    Forecast store demand and eligible products from your own sales history.
                                </p>
                            </div>

                            <div className="bg-card border border-line rounded-2xl p-5">
                                <h3 className="font-semibold text-amber-400 text-sm">
                                    Customer Segmentation
                                </h3>
                                <p className="text-xs text-ink-secondary mt-2 leading-relaxed">
                                    Group customers by recency, frequency, and spend using RFM clustering.
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Register Form */}
                    <div className="w-full max-w-md mx-auto lg:ml-auto bg-card border border-line rounded-2xl p-6 sm:p-8 shadow-2xl">
                        <div className="mb-7">
                            <p className="text-xs text-amber-400 font-bold uppercase tracking-widest mb-2">
                                Get Started
                            </p>

                            <h2 className="text-2xl font-bold text-ink">
                                Create Your Account
                            </h2>

                            <p className="text-sm text-ink-secondary mt-1.5">
                                Enter your details to create your workspace account.
                            </p>
                        </div>

                        <form onSubmit={handleRegister} className="space-y-5">
                            <div>
                                <label className="block text-sm text-ink-secondary mb-2">
                                    Full Name
                                </label>

                                <input
                                    type="text"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="Enter your full name"
                                    required
                                    className="w-full bg-surface border border-line-strong rounded-xl px-4 py-3 text-sm text-ink placeholder:text-ink-muted outline-none focus:border-amber-400 transition"
                                />
                            </div>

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
                                        placeholder="Create a password"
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

                                <p className="text-xs text-ink-muted mt-2">
                                    Password must contain at least 6 characters.
                                </p>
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
                                {loading ? "Creating Account..." : "Create Account"}
                            </button>
                        </form>

                        <p className="text-sm text-ink-secondary text-center mt-7">
                            Already have an account?
                            <Link
                                to="/login"
                                className="text-amber-400 ml-1 font-semibold hover:underline"
                            >
                                Sign In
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

export default Register;
