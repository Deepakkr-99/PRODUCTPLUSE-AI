const MetricCard = ({ title, icon, detail, subtitle, loading = false }) => {
    const isUnavailable = detail === "Not available" || detail === "Error";

    return (
        <div className="bg-card border border-line rounded-2xl p-5 hover:border-amber-500/60 transition flex flex-col justify-between">
            <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                    {title}
                </p>

                <span className="h-9 w-9 shrink-0 flex items-center justify-center rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 text-base font-bold">
                    {icon}
                </span>
            </div>

            {loading ? (
                <div className="mt-5">
                    <div className="h-8 w-32 bg-surface rounded-lg animate-pulse" />
                    <div className="h-3 w-40 bg-surface rounded mt-3 animate-pulse" />
                </div>
            ) : (
                <>
                    <h4
                        className={`text-2xl font-bold mt-5 tracking-tight break-words ${
                            isUnavailable ? "text-ink-muted text-xl" : "text-ink"
                        }`}
                    >
                        {detail}
                    </h4>

                    <p className="text-xs text-ink-muted mt-2 leading-relaxed">
                        {subtitle || (
                            title === "Total Revenue"
                                ? "Calculated from available sales amount data"
                                : "Unique count from uploaded business data"
                        )}
                    </p>
                </>
            )}
        </div>
    );
};

export default MetricCard;
