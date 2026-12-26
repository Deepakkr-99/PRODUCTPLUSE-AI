const Sidebar = ({
    menuItems,
    activeMenu,
    onMenuClick,
    onLogout,
    mobileMenuOpen,
    onCloseMobile
}) => {
    const sidebarContent = (
        <>
            {/* Brand */}
            <div className="h-20 flex items-center px-6 border-b border-line shrink-0">
                <div className="h-9 w-9 rounded-xl bg-amber-500 flex items-center justify-center text-charcoal font-black text-lg mr-3 shadow-sm">
                    P
                </div>

                <div className="min-w-0">
                    <h1 className="text-lg font-bold tracking-tight text-ink leading-none">
                        ProductPulse <span className="text-amber-400">AI</span>
                    </h1>
                    <p className="text-[11px] text-ink-muted mt-1">
                        Decision Support
                    </p>
                </div>
            </div>

            {/* Navigation */}
            <div className="px-4 pt-7 flex-1 overflow-y-auto">
                <p className="text-[11px] font-semibold tracking-widest text-ink-muted uppercase px-3 mb-3">
                    Modules
                </p>

                <nav className="space-y-1.5">
                    {menuItems.map((item) => {
                        const isActive = activeMenu === item.name;

                        return (
                            <button
                                key={item.name}
                                onClick={() => onMenuClick(item.name)}
                                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition text-left ${
                                    isActive
                                        ? "bg-amber-500 text-charcoal font-semibold shadow-sm"
                                        : "text-ink-secondary hover:text-ink hover:bg-surface"
                                }`}
                            >
                                <span className="text-base w-5 text-center shrink-0">
                                    {item.icon}
                                </span>

                                <span className="truncate flex-1">
                                    {item.name}
                                </span>
                            </button>
                        );
                    })}
                </nav>

                {/* Info Card */}
                <div className="mt-9 rounded-2xl bg-card border border-line p-4">
                    <div className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/10 text-amber-400 text-base mb-3">
                        ✧
                    </div>

                    <p className="text-sm font-semibold text-ink">
                        Smarter decisions
                    </p>

                    <p className="text-xs text-ink-secondary mt-1.5 leading-relaxed">
                        Upload CSV datasets to track real revenue, orders, customers, and sales trends.
                    </p>
                </div>
            </div>

            {/* Sign out */}
            <div className="p-4 border-t border-line shrink-0">
                <button
                    onClick={onLogout}
                    className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm text-ink-secondary hover:text-red-400 hover:bg-surface rounded-xl transition"
                >
                    <span>↪</span>
                    Sign out
                </button>
            </div>
        </>
    );

    return (
        <>
            <aside className="hidden lg:flex shrink-0 flex-col bg-charcoal border-r border-line w-64 sticky top-0 h-screen">
                {sidebarContent}
            </aside>

            {mobileMenuOpen && (
                <div className="fixed inset-0 z-50 lg:hidden">
                    <button
                        className="absolute inset-0 bg-black/75"
                        onClick={onCloseMobile}
                        aria-label="Close menu"
                    />

                    <aside className="relative h-full bg-charcoal border-r border-line flex flex-col w-72 max-w-[85vw]">
                        <div className="flex justify-end px-4 pt-3">
                            <button
                                onClick={onCloseMobile}
                                className="text-ink-secondary hover:text-ink text-2xl px-2"
                                aria-label="Close sidebar"
                            >
                                ×
                            </button>
                        </div>

                        {sidebarContent}
                    </aside>
                </div>
            )}
        </>
    );
};

export default Sidebar;
