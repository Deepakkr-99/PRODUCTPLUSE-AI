// Shared helpers for CSV classification, currency detection, and date/number parsing

const SUPPORTED_CURRENCIES = ["INR", "USD", "BRL", "EUR"];

const CURRENCY_SYMBOLS = {
    INR: "₹",
    USD: "$",
    BRL: "R$",
    EUR: "€"
};

// Standardize header names for flexible matching (e.g. "Order ID" -> "orderid")
const normalizeKey = (header) => {
    return String(header || "")
        .replace(/^\uFEFF/, "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
};

// Find the first matching column name from a list of normalized aliases
const findHeader = (headers, aliases) => {
    if (!Array.isArray(headers)) {
        return null;
    }

    for (let i = 0; i < headers.length; i++) {
        const key = normalizeKey(headers[i]);
        if (aliases.includes(key)) {
            return headers[i];
        }
    }

    return null;
};

// Column alias groups reused across analytics and ML controllers
const HEADER_ALIASES = {
    orderId: ["orderid", "ordernumber", "transactionid", "invoiceno", "invoicenumber"],
    orderItemId: ["orderitemid", "lineitemid", "itemid"],
    productId: ["productid", "sku", "productcode", "itemcode"],
    productName: ["productname", "product", "itemname", "title", "description"],
    category: ["productcategorynameenglish", "productcategoryname", "productcategory", "category", "categoryname"],
    uniqueCustomer: ["customeruniqueid", "customeremail", "email"],
    customerId: ["customerid", "buyerid", "userid", "customer"],
    revenue: ["revenue", "salesamount", "totalamount", "totalprice", "ordervalue", "amount", "sales", "linetotal"],
    price: ["price", "unitprice", "itemprice", "sellingprice"],
    cost: ["linecost", "totalcost", "unitcost", "cost", "cogs"],
    profit: ["grossprofit", "netprofit", "profit", "marginamount"],
    freight: ["freightvalue", "shipping", "shippingcost", "deliverycharge"],
    paymentValue: ["paymentvalue", "paidamount"],
    paymentType: ["paymenttype", "paymentmethod"],
    quantity: ["quantity", "qty", "productquantity", "unitssold", "units", "count"],
    date: [
        "orderdate",
        "purchasedate",
        "orderpurchasedate",
        "orderpurchasetimestamp",
        "transactiondate",
        "saledate",
        "invoicedate",
        "date",
        "createdat",
        "timestamp"
    ],
    status: ["orderstatus", "status"],
    currency: ["currency", "currencycode", "curr"]
};

// Classify a CSV file by its headers so catalog rows and sales rows are never mixed
const detectDatasetType = (headers) => {
    if (!Array.isArray(headers) || headers.length === 0) {
        return "other";
    }

    const hasOrderId = Boolean(findHeader(headers, HEADER_ALIASES.orderId));
    const hasOrderItemId = Boolean(findHeader(headers, HEADER_ALIASES.orderItemId));
    const hasProductId = Boolean(findHeader(headers, HEADER_ALIASES.productId));
    const hasProductName = Boolean(findHeader(headers, HEADER_ALIASES.productName));
    const hasCategory = Boolean(findHeader(headers, HEADER_ALIASES.category));
    const hasCustomer = Boolean(
        findHeader(headers, HEADER_ALIASES.uniqueCustomer) ||
        findHeader(headers, HEADER_ALIASES.customerId)
    );
    const hasDate = Boolean(findHeader(headers, HEADER_ALIASES.date));
    const hasRevenue = Boolean(findHeader(headers, HEADER_ALIASES.revenue));
    const hasPrice = Boolean(findHeader(headers, HEADER_ALIASES.price));
    const hasPaymentValue = Boolean(findHeader(headers, HEADER_ALIASES.paymentValue));
    const hasStatus = Boolean(findHeader(headers, HEADER_ALIASES.status));

    // Order payments file (e.g. olist_order_payments_dataset.csv)
    if (hasPaymentValue && hasOrderId && !hasPrice && !hasProductId) {
        return "payments";
    }

    // Combined single-file sales CSV (order + revenue/price + date)
    if (hasDate && (hasRevenue || hasPrice) && (hasOrderId || hasProductId || hasProductName)) {
        return "sales";
    }

    // Order line-items file (e.g. olist_order_items_dataset.csv)
    if (hasOrderId && (hasProductId || hasProductName) && (hasPrice || hasRevenue || hasOrderItemId)) {
        return "order_items";
    }

    // Orders header file (e.g. olist_orders_dataset.csv)
    if (hasOrderId && (hasDate || hasStatus) && !hasPrice && !hasRevenue && !hasPaymentValue) {
        return "orders";
    }

    // Customer master file (e.g. olist_customers_dataset.csv)
    if (hasCustomer && !hasOrderId && !hasPrice && !hasRevenue) {
        return "customers";
    }

    // Product catalog file (e.g. olist_products_dataset.csv)
    if ((hasProductId || hasProductName || hasCategory) && !hasOrderId && !hasDate) {
        return "products";
    }

    // Fallback sales file if it has explicit revenue column
    if (hasRevenue && (hasDate || hasProductId || hasProductName)) {
        return "sales";
    }

    return "other";
};

// Map currency strings/symbols to supported ISO codes (returns null when ambiguous)
const mapCurrencyToken = (raw) => {
    const text = String(raw || "").trim();
    if (!text) return null;

    const upper = text.toUpperCase();
    if (upper === "INR" || upper === "RS" || upper === "RS." || text.includes("₹")) {
        return "INR";
    }
    if (upper === "BRL" || upper.includes("R$") || text.includes("R$")) {
        return "BRL";
    }
    if (upper === "EUR" || text.includes("€")) {
        return "EUR";
    }
    if (upper === "USD" || upper === "US$" || upper.includes("USD")) {
        return "USD";
    }
    // Check "$": unambiguous only if not prefixed with R$ / C$ / A$ / CA$ / AU$ / MX$ / S$
    if (text.includes("$") && !/(^|[^a-zA-Z])(R|C|CA|A|AU|MX|S|NZ|HK)\$/i.test(text)) {
        return "USD";
    }
    return null;
};

// Detect currency ONLY when there is reliable evidence in the CSV (never guesses!)
const detectCurrencyFromSample = (headers, rows) => {
    if (!Array.isArray(headers) || !Array.isArray(rows) || rows.length === 0) {
        return null;
    }

    const sample = rows.slice(0, 200);

    // Priority 1: Explicit currency column (must be uniform across valid values)
    const currencyHeader = findHeader(headers, HEADER_ALIASES.currency);
    if (currencyHeader) {
        const found = new Set();
        for (const row of sample) {
            const val = row?.[currencyHeader];
            if (val === undefined || val === null || String(val).trim() === "") continue;
            const mapped = mapCurrencyToken(val);
            if (!mapped) {
                // Unknown or unsupported currency code — do not guess
                return null;
            }
            found.add(mapped);
        }
        if (found.size === 1) {
            return Array.from(found)[0];
        }
        return null;
    }

    // Priority 2: Explicit currency code in monetary header names (e.g. "price_inr", "Revenue (USD)")
    const moneyHeaders = headers.filter((h) => {
        const key = normalizeKey(h);
        return (
            HEADER_ALIASES.revenue.includes(key) ||
            HEADER_ALIASES.price.includes(key) ||
            HEADER_ALIASES.paymentValue.includes(key) ||
            key.includes("price") ||
            key.includes("revenue") ||
            key.includes("amount") ||
            key.includes("sales")
        );
    });

    const headerCurrencies = new Set();
    for (const h of moneyHeaders) {
        const upper = String(h).toUpperCase();
        if (/\bINR\b/.test(upper) || h.includes("₹") || /\bRS\b/.test(upper)) headerCurrencies.add("INR");
        if (/\bBRL\b/.test(upper) || upper.includes("R$")) headerCurrencies.add("BRL");
        if (/\bEUR\b/.test(upper) || h.includes("€")) headerCurrencies.add("EUR");
        if (/\bUSD\b/.test(upper) || upper.includes("US$")) headerCurrencies.add("USD");
    }
    if (headerCurrencies.size === 1) {
        return Array.from(headerCurrencies)[0];
    }
    if (headerCurrencies.size > 1) {
        return null;
    }

    // Priority 3: Currency symbol consistently present inside monetary cell values
    const valueCurrencies = new Set();
    for (const row of sample) {
        for (const h of moneyHeaders) {
            const val = row?.[h];
            if (val === undefined || val === null || String(val).trim() === "") continue;
            const mapped = mapCurrencyToken(val);
            if (mapped) {
                valueCurrencies.add(mapped);
            }
        }
    }

    if (valueCurrencies.size === 1) {
        return Array.from(valueCurrencies)[0];
    }

    return null;
};

// Parse numeric value safely from formatted CSV strings
const parseNumericValue = (value) => {
    if (value === null || value === undefined) return null;
    const cleaned = String(value)
        .replace(/R\$/gi, "")
        .replace(/\b(INR|USD|BRL|EUR|RS\.?)\b/gi, "")
        .replace(/[₹$€£,\s]/g, "")
        .trim();

    if (!cleaned) return null;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
};

// Parse a valid Date object from common CSV formats (ISO, YYYY/MM/DD, DD/MM/YYYY, MM/DD/YYYY)
const parseDateValue = (value) => {
    if (!value) return null;
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value;
    }

    const text = String(value).trim();
    if (!text) return null;

    // 1. ISO format: 2017-10-02 or 2017-10-02 10:56:33 or 2017/10/02
    const isoMatch = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (isoMatch) {
        const year = Number(isoMatch[1]);
        const month = Number(isoMatch[2]);
        const day = Number(isoMatch[3]);
        if (year >= 1990 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
            return new Date(Date.UTC(year, month - 1, day));
        }
    }

    // 2. Year-month only: 2017-10
    const ymMatch = text.match(/^(\d{4})[-/](\d{1,2})$/);
    if (ymMatch) {
        const year = Number(ymMatch[1]);
        const month = Number(ymMatch[2]);
        if (year >= 1990 && year <= 2100 && month >= 1 && month <= 12) {
            return new Date(Date.UTC(year, month - 1, 1));
        }
    }

    // 3. Slash/dash date: DD/MM/YYYY or MM/DD/YYYY
    const dmyMatch = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
    if (dmyMatch) {
        const a = Number(dmyMatch[1]);
        const b = Number(dmyMatch[2]);
        const year = Number(dmyMatch[3]);
        if (year >= 1990 && year <= 2100) {
            // If first part > 12, it must be DD/MM/YYYY; if second > 12, it must be MM/DD/YYYY.
            // Otherwise default to DD/MM/YYYY (standard international / Indian format).
            let day = a;
            let month = b;
            if (b > 12 && a <= 12) {
                month = a;
                day = b;
            }
            if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
                return new Date(Date.UTC(year, month - 1, day));
            }
        }
    }

    // 4. Fallback for readable dates like "Oct 2, 2017"
    const parsed = new Date(text);
    if (Number.isNaN(parsed.getTime())) {
        return null;
    }

    const year = parsed.getUTCFullYear();
    if (year < 1990 || year > 2100) return null;
    return parsed;
};

// Extract "YYYY-MM" month key safely from a date value
const getMonthKey = (value) => {
    const parsed = parseDateValue(value);
    if (!parsed) return null;
    const year = parsed.getUTCFullYear();
    const month = String(parsed.getUTCMonth() + 1).padStart(2, "0");
    return `${year}-${month}`;
};

// Format "2017-10" -> "Oct 2017"
const formatMonthLabel = (monthKey) => {
    const parts = String(monthKey).split("-");
    const year = Number(parts[0]);
    const monthIndex = Number(parts[1]) - 1;
    const date = new Date(Date.UTC(year, monthIndex, 1));
    return date.toLocaleString("en-US", {
        month: "short",
        year: "numeric",
        timeZone: "UTC"
    });
};

// Shared list of order statuses excluded from eligible revenue/order/ML calculations
const EXCLUDED_STATUSES = [
    "canceled",
    "cancelled",
    "refunded",
    "fully_refunded",
    "fully refunded",
    "returned",
    "unavailable"
];

// Statuses that remain counted at full line_total (no refund amount column in CSV)
const PARTIALLY_REFUNDED_STATUSES = [
    "partially_refunded",
    "partially refunded",
    "partial_refund",
    "partial refund"
];

const PARTIAL_REFUND_NOTICE =
    "Partially refunded orders are counted at full line_total because the CSV does not contain the actual refund amount.";

// Check whether an order_status value represents an excluded order
const isCanceledStatus = (status) => {
    if (!status) return false;
    const norm = String(status).trim().toLowerCase();
    return EXCLUDED_STATUSES.includes(norm);
};

// Check whether an order_status value represents a partially refunded order
const isPartiallyRefundedStatus = (status) => {
    if (!status) return false;
    const norm = String(status).trim().toLowerCase();
    return PARTIALLY_REFUNDED_STATUSES.includes(norm);
};

// Build an honest human-readable label using only the excluded statuses actually found
const formatExcludedStatusesLabel = (statusesFound = []) => {
    const cleaned = [...new Set(
        (Array.isArray(statusesFound) ? statusesFound : [])
            .map((s) => String(s || "").trim().toLowerCase())
            .filter(Boolean)
            .map((s) => (s === "canceled" ? "cancelled" : s))
    )].sort();

    if (cleaned.length > 0) {
        return cleaned.join("/");
    }
    return "cancelled/refunded";
};

// MongoDB helper to read a CSV field safely even if header has spaces or dots
const getDataField = (fieldName) => ({
    $getField: {
        field: fieldName,
        input: "$data"
    }
});

// MongoDB helper to convert a CSV field to a trimmed string
const getTrimmedString = (fieldName) => ({
    $trim: {
        input: {
            $toString: {
                $ifNull: [getDataField(fieldName), ""]
            }
        }
    }
});

// MongoDB helper to convert a formatted numeric CSV field to double
const getNumericField = (fieldName) => {
    const strip = (input, find) => ({
        $replaceAll: { input, find, replacement: "" }
    });

    let expr = {
        $toString: {
            $ifNull: [getDataField(fieldName), ""]
        }
    };

    expr = strip(expr, ",");
    expr = strip(expr, "R$");
    expr = strip(expr, { $literal: "$" });
    expr = strip(expr, "₹");
    expr = strip(expr, "€");
    expr = strip(expr, "£");
    expr = strip(expr, "INR");
    expr = strip(expr, "USD");
    expr = strip(expr, "BRL");
    expr = strip(expr, "EUR");
    expr = strip(expr, " ");

    return {
        $convert: {
            input: { $trim: { input: expr } },
            to: "double",
            onError: null,
            onNull: null
        }
    };
};

// MongoDB helper returning normalized lowercase status string
const getNormalizedStatusExpr = (statusColumn) => {
    if (!statusColumn) return { $literal: "" };
    return {
        $toLower: getTrimmedString(statusColumn)
    };
};

// MongoDB helper returning true when order_status indicates an excluded order
const getIsCanceledExpr = (statusColumn) => {
    if (!statusColumn) {
        return { $literal: false };
    }

    return {
        $in: [
            getNormalizedStatusExpr(statusColumn),
            EXCLUDED_STATUSES
        ]
    };
};

// MongoDB helper returning true when order_status indicates a partially refunded order
const getIsPartiallyRefundedExpr = (statusColumn) => {
    if (!statusColumn) {
        return { $literal: false };
    }

    return {
        $in: [
            getNormalizedStatusExpr(statusColumn),
            PARTIALLY_REFUNDED_STATUSES
        ]
    };
};

module.exports = {
    SUPPORTED_CURRENCIES,
    CURRENCY_SYMBOLS,
    HEADER_ALIASES,
    EXCLUDED_STATUSES,
    PARTIALLY_REFUNDED_STATUSES,
    PARTIAL_REFUND_NOTICE,
    normalizeKey,
    findHeader,
    detectDatasetType,
    detectCurrencyFromSample,
    parseNumericValue,
    parseDateValue,
    getMonthKey,
    formatMonthLabel,
    isCanceledStatus,
    isPartiallyRefundedStatus,
    formatExcludedStatusesLabel,
    getDataField,
    getTrimmedString,
    getNumericField,
    getNormalizedStatusExpr,
    getIsCanceledExpr,
    getIsPartiallyRefundedExpr
};
