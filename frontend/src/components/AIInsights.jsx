
const AIInsights = () => {
    const insights = [
        {
            name: "Demand Forecasting",
            description: "Forecast store and product demand from uploaded history"
        },
        {
            name: "Customer Segmentation",
            description: "Discover customer groups using RFM clustering"
        },
        {
            name: "AI Recommendations",
            description: "Identify top products and cross-sell bundles"
        }
    ];

    return (
        <div className="xl:col-span-2 bg-card border border-line rounded-2xl p-5 sm:p-6">
            <div className="flex items-center justify-between mb-6">
                <div>
                    <h3 className="font-bold text-ink">AI Insights</h3>
                    <p className="text-xs text-ink-muted mt-1">
                        Intelligence for your business
                    </p>
                </div>

                <span className="text-amber-400 text-xl">✧</span>
            </div>

            <div className="space-y-3">
                {insights.map((item) => (
                    <div
                        key={item.name}
                        className="rounded-xl border border-line bg-surface p-4"
                    >
                        <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-ink">
                                {item.name}
                            </p>

                            <span className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 rounded">
                                Active
                            </span>
                        </div>

                        <p className="text-xs text-ink-secondary mt-2">
                            {item.description}
                        </p>
                    </div>
                ))}
            </div>
        </div>
    );
};

export default AIInsights;
