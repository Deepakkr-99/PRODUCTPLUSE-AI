const WorkspaceBanner = ({ workspaceName, totalFiles = 0 }) => {
    return (
        <section className="rounded-2xl bg-card border border-line p-6 sm:p-7 relative overflow-hidden">
            {/* Subtle amber top highlight */}
            <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-amber-500 via-amber-400/50 to-transparent" />

            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-5">
                <div className="max-w-2xl">
                    <div className="inline-flex items-center gap-2 rounded-full bg-amber-500/10 border border-amber-500/25 px-3 py-1.5 mb-3.5">
                        <span className="h-2 w-2 rounded-full bg-amber-400" />
                        <span className="text-[11px] text-amber-300 font-semibold uppercase tracking-wider">
                            Active Workspace
                        </span>
                    </div>

                    <h3 className="text-xl sm:text-2xl font-bold text-ink tracking-tight">
                        {workspaceName || "My Business"}
                    </h3>

                    <p className="text-sm text-ink-secondary leading-relaxed mt-2">
                        Bring your e-commerce datasets together to track revenue, orders,
                        products, customers, and monthly sales trends from one place.
                    </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                    <div className="rounded-xl bg-surface border border-line px-4 py-3 text-center min-w-28">
                        <p className="text-[11px] uppercase tracking-wider text-ink-muted">
                            Datasets
                        </p>
                        <p className="text-xl font-bold text-amber-400 mt-1">
                            {totalFiles}
                        </p>
                    </div>

                    <div className="rounded-xl bg-surface border border-line px-4 py-3 text-center min-w-28">
                        <p className="text-[11px] uppercase tracking-wider text-ink-muted">
                            Status
                        </p>
                        <p className="text-sm font-semibold text-amber-400 mt-2">
                            Connected
                        </p>
                    </div>
                </div>
            </div>
        </section>
    );
};

export default WorkspaceBanner;
