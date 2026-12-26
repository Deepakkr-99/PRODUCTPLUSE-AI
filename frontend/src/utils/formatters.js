const CURRENCY_SYMBOLS = {
    INR: "₹",
    USD: "$",
    BRL: "R$",
    EUR: "€"
};

// Format integer/count values consistently (use en-IN only when dataset currency is INR)
export const formatCount = (value, currency = null) => {
    const num = Number(value);
    if (!Number.isFinite(num)) return "0";
    const locale = currency === "INR" ? "en-IN" : "en-US";
    return num.toLocaleString(locale);
};

// Format monetary amount using ONLY a reliably detected currency (never guesses!)
export const formatCurrency = (value, currency = null, symbol = "") => {
    const num = Number(value);
    if (!Number.isFinite(num)) return "Not available";

    const resolvedSymbol = symbol || (currency ? CURRENCY_SYMBOLS[currency] || "" : "");
    const locale = currency === "INR" ? "en-IN" : "en-US";
    const formatted = num.toLocaleString(locale, { maximumFractionDigits: 2 });

    return resolvedSymbol ? `${resolvedSymbol}${formatted}` : formatted;
};

// Format compact labels for charts without assuming Indian suffixes for non-INR data
export const formatCompactCurrency = (value, currency = null, symbol = "") => {
    const num = Number(value) || 0;
    const resolvedSymbol = symbol || (currency ? CURRENCY_SYMBOLS[currency] || "" : "");

    let short;
    if (currency === "INR") {
        if (num >= 10000000) short = `${(num / 10000000).toFixed(1)}Cr`;
        else if (num >= 100000) short = `${(num / 100000).toFixed(1)}L`;
        else if (num >= 1000) short = `${(num / 1000).toFixed(1)}K`;
        else short = num.toFixed(0);
    } else {
        if (num >= 1000000) short = `${(num / 1000000).toFixed(1)}M`;
        else if (num >= 1000) short = `${(num / 1000).toFixed(1)}K`;
        else short = num.toFixed(0);
    }

    return resolvedSymbol ? `${resolvedSymbol}${short}` : short;
};

// Human-friendly labels for detected CSV dataset roles
export const formatDatasetType = (type) => {
    const labels = {
        orders: "Orders",
        order_items: "Order Items",
        customers: "Customers",
        products: "Products",
        payments: "Payments",
        sales: "Sales",
        other: "General CSV"
    };
    return labels[type] || "General CSV";
};
