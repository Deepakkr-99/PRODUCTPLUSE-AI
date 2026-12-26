import { useState } from "react";

const Navbar = ({
    activeMenu,
    workspace,
    user,
    onLogout,
    onOpenMobileMenu
}) => {
    const [profileOpen, setProfileOpen] = useState(false);

    const avatarInitial = user?.name
        ? user.name.trim().charAt(0).toUpperCase()
        : "U";

    return (
        <header className="h-20 px-5 sm:px-8 lg:px-10 flex items-center justify-between border-b border-line bg-charcoal sticky top-0 z-30">
            <div className="flex items-center gap-3 min-w-0">
                <button
                    onClick={onOpenMobileMenu}
                    className="lg:hidden text-xl text-ink-secondary hover:text-ink p-2 rounded-lg hover:bg-surface transition"
                    aria-label="Open menu"
                >
                    ☰
                </button>

                <div className="min-w-0">
                    <p className="text-[11px] uppercase tracking-wider text-ink-muted hidden sm:block">
                        E-Commerce Intelligence Platform
                    </p>

                    <h2 className="text-lg sm:text-xl font-bold text-ink truncate">
                        {activeMenu}
                    </h2>
                </div>
            </div>

            <div className="flex items-center gap-3 sm:gap-5 shrink-0">
                <div className="hidden sm:block text-right">
                    <p className="text-sm font-semibold text-ink">
                        {workspace?.name || "My Business"}
                    </p>

                    <p className="text-xs text-ink-muted">
                        Business Workspace
                    </p>
                </div>

                <div className="relative">
                    <button
                        onClick={() => setProfileOpen(!profileOpen)}
                        className="h-10 w-10 rounded-full bg-amber-500 hover:bg-amber-400 text-charcoal font-bold flex items-center justify-center transition"
                        title="My Profile"
                    >
                        {avatarInitial}
                    </button>

                    {profileOpen && (
                        <>
                            <button
                                className="fixed inset-0 z-40 cursor-default"
                                onClick={() => setProfileOpen(false)}
                                aria-label="Close profile"
                            />

                            <div className="absolute right-0 top-14 bg-card border border-line-strong rounded-2xl shadow-2xl p-5 z-50 w-72">
                                <div className="flex items-center gap-3 pb-4 border-b border-line">
                                    <div className="h-11 w-11 shrink-0 rounded-full bg-amber-500 text-charcoal flex items-center justify-center font-bold text-lg">
                                        {avatarInitial}
                                    </div>

                                    <div className="min-w-0">
                                        <p className="font-semibold text-sm text-ink truncate">
                                            {user?.name || "Loading..."}
                                        </p>

                                        <p className="text-xs text-ink-secondary truncate">
                                            {user?.email || ""}
                                        </p>
                                    </div>
                                </div>

                                <p className="text-[11px] uppercase tracking-widest text-ink-muted mt-4 mb-3">
                                    Account Information
                                </p>

                                <div className="space-y-3">
                                    <div>
                                        <p className="text-xs text-ink-muted">
                                            Full Name
                                        </p>
                                        <p className="text-sm text-ink mt-0.5">
                                            {user?.name || "—"}
                                        </p>
                                    </div>

                                    <div>
                                        <p className="text-xs text-ink-muted">
                                            Email Address
                                        </p>
                                        <p className="text-sm text-ink mt-0.5 break-all">
                                            {user?.email || "—"}
                                        </p>
                                    </div>

                                    <div>
                                        <p className="text-xs text-ink-muted">
                                            User ID
                                        </p>
                                        <p className="text-xs text-amber-400 mt-0.5 break-all font-mono">
                                            {user?._id || user?.id || "—"}
                                        </p>
                                    </div>
                                </div>

                                <button
                                    onClick={onLogout}
                                    className="w-full mt-5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500/20 py-2.5 text-sm font-semibold transition"
                                >
                                    Sign out
                                </button>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </header>
    );
};

export default Navbar;
