const importModel = require("../models/import.model");
const importRecordModel = require("../models/importRecord.model");
const mlService = require("../services/ml.service");
const {
    CURRENCY_SYMBOLS,
    HEADER_ALIASES,
    findHeader,
    detectDatasetType,
    detectCurrencyFromSample,
    parseDateValue,
    getMonthKey,
    formatExcludedStatusesLabel,
    getTrimmedString,
    getNumericField,
    getNormalizedStatusExpr,
    getIsCanceledExpr
} = require("../utils/dataHelpers");

// Load seller's non-empty imports with stored record counts and detected dataset types
const getSellerImports = async (owner) => {
    const rawImports = await importModel
        .find({ owner })
        .select("fileName totalRecords headers detectedType detectedCurrency createdAt")
        .sort({ createdAt: -1 })
        .lean();

    if (rawImports.length === 0) return [];

    const counts = await importRecordModel.aggregate([
        { $match: { owner } },
        { $group: { _id: "$importId", count: { $sum: 1 } } }
    ]);

    const countMap = new Map();
    counts.forEach((item) => countMap.set(String(item._id), item.count));

    return rawImports
        .map((file) => ({
            ...file,
            storedRecords: countMap.get(String(file._id)) || 0,
            detectedType: file.detectedType || detectDatasetType(file.headers)
        }))
        .filter((file) => file.storedRecords > 0);
};

// Pick the best single revenue source file (avoids double counting prices + payments)
const selectRevenueFile = (imports) => {
    const candidates = [];

    for (const file of imports) {
        if (file.detectedType === "products" || file.detectedType === "customers") continue;

        const orderCol = findHeader(file.headers, HEADER_ALIASES.orderId);
        const revCol = findHeader(file.headers, HEADER_ALIASES.revenue);
        const priceCol = findHeader(file.headers, HEADER_ALIASES.price);
        const payCol = findHeader(file.headers, HEADER_ALIASES.paymentValue);

        if (revCol) {
            candidates.push({ file, amountCol: revCol, orderCol, priority: 1 });
        } else if (priceCol && orderCol) {
            candidates.push({ file, amountCol: priceCol, orderCol, priority: 2 });
        } else if (payCol) {
            candidates.push({ file, amountCol: payCol, orderCol, priority: 3 });
        }
    }

    if (candidates.length === 0) return null;

    candidates.sort((a, b) => {
        if (a.priority !== b.priority) return a.priority - b.priority;
        if (b.file.storedRecords !== a.file.storedRecords) {
            return b.file.storedRecords - a.file.storedRecords;
        }
        return new Date(b.file.createdAt) - new Date(a.file.createdAt);
    });

    return candidates[0];
};

// Resolve currency reliably for a revenue file (returns null when ambiguous/absent)
const resolveCurrency = async (owner, file) => {
    if (!file) return null;
    if (file.detectedCurrency) return file.detectedCurrency;

    const sampleDocs = await importRecordModel
        .find({ owner, importId: file._id })
        .select("data")
        .limit(200)
        .lean();

    return detectCurrencyFromSample(
        file.headers,
        sampleDocs.map((doc) => doc.data || {})
    );
};

// Build a deduplicated productId -> { name, category } lookup from seller's catalog or sales CSV
const loadProductCatalogMap = async (owner, imports, preferredFileId = null) => {
    const catalogFiles = imports.filter(
        (f) => f.detectedType === "products" || (
            findHeader(f.headers, HEADER_ALIASES.productId) &&
            (findHeader(f.headers, HEADER_ALIASES.productName) || findHeader(f.headers, HEADER_ALIASES.category))
        )
    );

    const lookup = new Map();
    if (catalogFiles.length === 0) return lookup;

    // Prefer dedicated products catalog file first, then preferred sales file, then largest file
    catalogFiles.sort((a, b) => {
        if (a.detectedType === "products" && b.detectedType !== "products") return -1;
        if (b.detectedType === "products" && a.detectedType !== "products") return 1;
        if (preferredFileId) {
            const aMatch = String(a._id) === String(preferredFileId) ? 1 : 0;
            const bMatch = String(b._id) === String(preferredFileId) ? 1 : 0;
            if (bMatch !== aMatch) return bMatch - aMatch;
        }
        return b.storedRecords - a.storedRecords;
    });

    const catalog = catalogFiles[0];
    const idCol = findHeader(catalog.headers, HEADER_ALIASES.productId);
    const nameCol = findHeader(catalog.headers, HEADER_ALIASES.productName);
    const catCol = findHeader(catalog.headers, HEADER_ALIASES.category);

    if (!idCol || (!nameCol && !catCol)) return lookup;

    // Group by productId BEFORE limiting so all unique products across large sales CSVs (200k+ rows) are included
    const rows = await importRecordModel.aggregate([
        { $match: { owner, importId: catalog._id } },
        {
            $project: {
                _id: 0,
                productId: getTrimmedString(idCol),
                productName: nameCol ? getTrimmedString(nameCol) : { $literal: "" },
                category: catCol ? getTrimmedString(catCol) : { $literal: "" }
            }
        },
        { $match: { productId: { $ne: "" } } },
        {
            $group: {
                _id: "$productId",
                productName: { $max: "$productName" },
                category: { $max: "$category" }
            }
        },
        { $limit: 50000 }
    ]).allowDiskUse(true);

    rows.forEach((row) => {
        lookup.set(row._id, {
            name: row.productName || null,
            category: row.category || null
        });
    });

    return lookup;
};

// Format ML service offline / timeout errors clearly without falling back to fake data
const handleMlError = (res, error, moduleLabel) => {
    console.error(`${moduleLabel} Error:`, error?.response?.data || error?.message || error);

    if (
        error?.code === "ECONNREFUSED" ||
        error?.code === "ECONNABORTED" ||
        error?.code === "ENOTFOUND" ||
        error?.code === "ETIMEDOUT"
    ) {
        return res.status(503).json({
            available: false,
            mlOffline: true,
            message: "ML analysis service is currently offline. Start the Python ML service on port 8000 and try again."
        });
    }

    return res.status(500).json({
        available: false,
        message: `${moduleLabel} failed. Please try again.`
    });
};

// CUSTOMER SEGMENTATION (Seller-scoped MongoDB RFM -> FastAPI K-Means)
const segmentation = async (req, res) => {
    try {
        const owner = req.user._id;
        const imports = await getSellerImports(owner);

        if (imports.length === 0) {
            return res.json({
                available: false,
                message: "Upload customer or order data to generate customer segments.",
                totalCustomers: 0,
                segments: []
            });
        }

        // Identify the orders/sales file that links customer_id with order_id
        const orderCustomerFiles = imports
            .filter((f) => f.detectedType !== "products" && f.detectedType !== "customers")
            .map((f) => ({
                file: f,
                orderCol: findHeader(f.headers, HEADER_ALIASES.orderId),
                uniqueCustCol: findHeader(f.headers, HEADER_ALIASES.uniqueCustomer),
                custCol: findHeader(f.headers, HEADER_ALIASES.customerId),
                dateCol: findHeader(f.headers, HEADER_ALIASES.date),
                statusCol: findHeader(f.headers, HEADER_ALIASES.status),
                amountCol:
                    findHeader(f.headers, HEADER_ALIASES.revenue) ||
                    findHeader(f.headers, HEADER_ALIASES.price) ||
                    findHeader(f.headers, HEADER_ALIASES.paymentValue)
            }))
            .filter((item) => item.orderCol && (item.uniqueCustCol || item.custCol));

        if (orderCustomerFiles.length === 0) {
            return res.json({
                available: false,
                message: "Upload an orders or sales CSV containing both Order ID and Customer ID columns for segmentation.",
                totalCustomers: 0,
                segments: []
            });
        }

        // Prefer a combined sales file with unique customer + amount, otherwise largest orders file
        orderCustomerFiles.sort((a, b) => {
            const scoreA = (a.uniqueCustCol ? 4 : 0) + (a.amountCol ? 2 : 0) + (a.dateCol ? 1 : 0);
            const scoreB = (b.uniqueCustCol ? 4 : 0) + (b.amountCol ? 2 : 0) + (b.dateCol ? 1 : 0);
            if (scoreB !== scoreA) return scoreB - scoreA;
            return b.file.storedRecords - a.file.storedRecords;
        });

        const base = orderCustomerFiles[0];

        // Check if a separate customers master file maps customer_id -> customer_unique_id
        const customerMaster = imports.find(
            (f) =>
                f._id.toString() !== base.file._id.toString() &&
                findHeader(f.headers, HEADER_ALIASES.customerId) &&
                findHeader(f.headers, HEADER_ALIASES.uniqueCustomer)
        );

        const revChoice = selectRevenueFile(imports);
        const useSeparateRev =
            revChoice &&
            revChoice.orderCol &&
            revChoice.file._id.toString() !== base.file._id.toString();

        const currencyFile = useSeparateRev ? revChoice.file : base.amountCol ? base.file : null;
        const currency = await resolveCurrency(owner, currencyFile);

        // 1. Aggregate orders (customerId, orderId, dates, revenue if in base file), excluding excluded statuses
        const orderDocs = await importRecordModel.aggregate([
            { $match: { owner, importId: base.file._id } },
            {
                $project: {
                    _id: 0,
                    orderId: getTrimmedString(base.orderCol),
                    customerId: getTrimmedString(base.uniqueCustCol || base.custCol),
                    rawCustJoin: base.custCol ? getTrimmedString(base.custCol) : { $literal: "" },
                    dateStr: base.dateCol ? getTrimmedString(base.dateCol) : { $literal: "" },
                    isCanceled: getIsCanceledExpr(base.statusCol),
                    amount: !useSeparateRev && base.amountCol ? getNumericField(base.amountCol) : { $literal: 0 }
                }
            },
            {
                $match: {
                    orderId: { $ne: "" },
                    customerId: { $ne: "" },
                    isCanceled: false
                }
            },
            {
                $group: {
                    _id: "$orderId",
                    customerId: { $first: "$customerId" },
                    rawCustJoin: { $first: "$rawCustJoin" },
                    dates: { $addToSet: "$dateStr" },
                    revenue: { $sum: { $ifNull: ["$amount", 0] } }
                }
            }
        ]).allowDiskUse(true);

        // Count unique excluded orders and exact excluded statuses for transparent reporting
        let excludedOrdersCount = 0;
        let excludedStatusesLabel = "";
        if (base.statusCol) {
            const exclAgg = await importRecordModel.aggregate([
                { $match: { owner, importId: base.file._id } },
                {
                    $project: {
                        _id: 0,
                        orderId: getTrimmedString(base.orderCol),
                        statusNorm: getNormalizedStatusExpr(base.statusCol),
                        isCanceled: getIsCanceledExpr(base.statusCol)
                    }
                },
                { $match: { orderId: { $ne: "" }, isCanceled: true } },
                {
                    $group: {
                        _id: "$orderId",
                        excludedStatus: { $max: "$statusNorm" }
                    }
                },
                {
                    $group: {
                        _id: null,
                        ordersCount: { $sum: 1 },
                        statusesFound: { $addToSet: "$excludedStatus" }
                    }
                }
            ]).allowDiskUse(true);

            if (exclAgg.length > 0) {
                excludedOrdersCount = exclAgg[0].ordersCount || 0;
                excludedStatusesLabel = formatExcludedStatusesLabel(exclAgg[0].statusesFound || []);
            }
        }

        if (orderDocs.length === 0) {
            return res.json({
                available: false,
                message: "No eligible customer order records found for segmentation.",
                totalCustomers: 0,
                excludedOrdersCount,
                excludedStatusesLabel,
                segments: []
            });
        }

        // 2. If base file lacks customer_unique_id, map customer_id -> customer_unique_id from master file
        const uniqueMap = new Map();
        if (!base.uniqueCustCol && customerMaster) {
            const mCustCol = findHeader(customerMaster.headers, HEADER_ALIASES.customerId);
            const mUniqueCol = findHeader(customerMaster.headers, HEADER_ALIASES.uniqueCustomer);

            const masterRows = await importRecordModel.aggregate([
                { $match: { owner, importId: customerMaster._id } },
                {
                    $project: {
                        _id: 0,
                        custId: getTrimmedString(mCustCol),
                        uniqueId: getTrimmedString(mUniqueCol)
                    }
                },
                { $match: { custId: { $ne: "" }, uniqueId: { $ne: "" } } }
            ]).allowDiskUse(true);

            masterRows.forEach((row) => uniqueMap.set(row.custId, row.uniqueId));
        }

        // 3. If revenue lives in a separate file (e.g. order_items), SUM revenue per order_id in MongoDB
        const orderRevMap = new Map();
        if (useSeparateRev) {
            const revRows = await importRecordModel.aggregate([
                { $match: { owner, importId: revChoice.file._id } },
                {
                    $project: {
                        _id: 0,
                        orderId: getTrimmedString(revChoice.orderCol),
                        amount: getNumericField(revChoice.amountCol)
                    }
                },
                { $match: { orderId: { $ne: "" }, amount: { $ne: null } } },
                {
                    $group: {
                        _id: "$orderId",
                        total: { $sum: "$amount" }
                    }
                }
            ]).allowDiskUse(true);

            revRows.forEach((row) => orderRevMap.set(row._id, Number(row.total) || 0));
        }

        // 4. Roll up compact RFM table per real customer
        const customerMap = new Map();
        let maxDate = null;
        let missingDateOrdersCount = 0;

        for (const order of orderDocs) {
            const resolvedCustomerId =
                (!base.uniqueCustCol && uniqueMap.get(order.rawCustJoin)) ||
                order.customerId;

            if (!customerMap.has(resolvedCustomerId)) {
                customerMap.set(resolvedCustomerId, {
                    customerId: resolvedCustomerId,
                    orders: 0,
                    monetary: 0,
                    lastDate: null
                });
            }

            const entry = customerMap.get(resolvedCustomerId);
            entry.orders += 1;
            entry.monetary += useSeparateRev
                ? (orderRevMap.get(order._id) || 0)
                : (Number(order.revenue) || 0);

            let parsedLatest = null;
            for (const rawDate of (order.dates || [])) {
                if (!rawDate) continue;
                const parsed = parseDateValue(rawDate);
                if (parsed && (!parsedLatest || parsed > parsedLatest)) {
                    parsedLatest = parsed;
                }
            }

            if (parsedLatest) {
                if (!entry.lastDate || parsedLatest > entry.lastDate) {
                    entry.lastDate = parsedLatest;
                }
                if (!maxDate || parsedLatest > maxDate) {
                    maxDate = parsedLatest;
                }
            } else if (base.dateCol) {
                missingDateOrdersCount += 1;
            }
        }

        const referenceDate = maxDate ? maxDate.toISOString().slice(0, 10) : null;
        const customersPayload = [];

        for (const item of customerMap.values()) {
            const recencyDays =
                maxDate && item.lastDate
                    ? Math.max(0, Math.round((maxDate - item.lastDate) / (1000 * 60 * 60 * 24)))
                    : null;

            customersPayload.push({
                customerId: item.customerId,
                recencyDays: recencyDays,
                frequency: item.orders,
                monetary: Number(item.monetary.toFixed(2))
            });
        }

        // 5. Run dynamic RFM K-Means in FastAPI on this seller's own data
        const mlResult = await mlService.predictSegmentation({
            customers: customersPayload,
            referenceDate: referenceDate
        });

        return res.json({
            ...mlResult,
            eligibleOrdersCount: orderDocs.length,
            excludedOrdersCount,
            excludedStatusesLabel,
            missingDateOrdersCount,
            currency: currency,
            currencySymbol: currency ? CURRENCY_SYMBOLS[currency] : "",
            customerKeyUsed: base.uniqueCustCol
                ? base.uniqueCustCol
                : uniqueMap.size > 0
                    ? `${findHeader(customerMaster.headers, HEADER_ALIASES.uniqueCustomer)} (joined from ${customerMaster.fileName})`
                    : base.custCol
        });
    } catch (error) {
        return handleMlError(res, error, "Customer Segmentation");
    }
};

// DEMAND FORECASTING (Seller-scoped monthly series -> FastAPI validated forecast)
const demand = async (req, res) => {
    try {
        const owner = req.user._id;
        const rawHorizon = Number(req.query.horizon);
        const horizon = Number.isInteger(rawHorizon) && rawHorizon >= 1 && rawHorizon <= 3 ? rawHorizon : 3;

        const imports = await getSellerImports(owner);
        if (imports.length === 0) {
            return res.json({
                available: false,
                message: "Upload sales data (with order dates and amounts or quantities) to generate demand forecasts.",
                horizon,
                history: [],
                forecast: [],
                productForecasts: []
            });
        }

        const revChoice = selectRevenueFile(imports);
        const salesCandidate = revChoice ? revChoice.file : imports.find((f) => f.detectedType === "sales" || f.detectedType === "order_items");

        if (!salesCandidate) {
            return res.json({
                available: false,
                message: "No sales or order items dataset found for demand forecasting.",
                horizon,
                history: [],
                forecast: [],
                productForecasts: []
            });
        }

        const amountCol = revChoice ? revChoice.amountCol : null;
        const orderCol = findHeader(salesCandidate.headers, HEADER_ALIASES.orderId);
        const productCol =
            findHeader(salesCandidate.headers, HEADER_ALIASES.productId) ||
            findHeader(salesCandidate.headers, HEADER_ALIASES.productName);
        const qtyCol = findHeader(salesCandidate.headers, HEADER_ALIASES.quantity);
        const directDateCol = findHeader(salesCandidate.headers, HEADER_ALIASES.date);
        const directStatusCol = findHeader(salesCandidate.headers, HEADER_ALIASES.status);

        const currency = await resolveCurrency(owner, salesCandidate);

        // Locate date file if sales/order_items file has no date column
        let dateFile = null;
        if (!directDateCol && orderCol) {
            const dateCandidates = imports
                .filter((f) => f._id.toString() !== salesCandidate._id.toString())
                .map((f) => ({
                    file: f,
                    orderCol: findHeader(f.headers, HEADER_ALIASES.orderId),
                    dateCol: findHeader(f.headers, HEADER_ALIASES.date),
                    statusCol: findHeader(f.headers, HEADER_ALIASES.status)
                }))
                .filter((c) => c.orderCol && c.dateCol)
                .sort((a, b) => b.file.storedRecords - a.file.storedRecords);

            dateFile = dateCandidates[0] || null;
        }

        if (!directDateCol && !dateFile) {
            return res.json({
                available: false,
                message: "Order date data is required for demand forecasting. Upload a sales CSV with dates or an Orders CSV with matching order_id values.",
                horizon,
                history: [],
                forecast: [],
                productForecasts: []
            });
        }

        // Build order_id -> { monthKey, isCanceled } map when dates live in separate file
        const orderMonthMap = new Map();
        const canceledOrderSet = new Set();

        // Track excluded unique orders & statuses for consistent reporting
        let excludedOrdersCount = 0;
        let excludedStatusesLabel = "";

        if (!directDateCol && dateFile) {
            const orderRows = await importRecordModel.aggregate([
                { $match: { owner, importId: dateFile.file._id } },
                {
                    $project: {
                        _id: 0,
                        orderId: getTrimmedString(dateFile.orderCol),
                        datePrefix: { $substrCP: [getTrimmedString(dateFile.dateCol), 0, 10] },
                        statusNorm: getNormalizedStatusExpr(dateFile.statusCol),
                        isCanceled: getIsCanceledExpr(dateFile.statusCol)
                    }
                },
                { $match: { orderId: { $ne: "" } } }
            ]).allowDiskUse(true);

            const excludedStatusesSet = new Set();
            orderRows.forEach((row) => {
                if (row.isCanceled) {
                    canceledOrderSet.add(row.orderId);
                    if (row.statusNorm) excludedStatusesSet.add(row.statusNorm);
                    return;
                }
                const mk = getMonthKey(row.datePrefix);
                if (mk) orderMonthMap.set(row.orderId, mk);
            });
            excludedOrdersCount = canceledOrderSet.size;
            excludedStatusesLabel = formatExcludedStatusesLabel(Array.from(excludedStatusesSet));
        } else if (directStatusCol && orderCol) {
            const exclAgg = await importRecordModel.aggregate([
                { $match: { owner, importId: salesCandidate._id } },
                {
                    $project: {
                        _id: 0,
                        orderId: getTrimmedString(orderCol),
                        statusNorm: getNormalizedStatusExpr(directStatusCol),
                        isCanceled: getIsCanceledExpr(directStatusCol)
                    }
                },
                { $match: { orderId: { $ne: "" }, isCanceled: true } },
                {
                    $group: {
                        _id: "$orderId",
                        excludedStatus: { $max: "$statusNorm" }
                    }
                },
                {
                    $group: {
                        _id: null,
                        ordersCount: { $sum: 1 },
                        statusesFound: { $addToSet: "$excludedStatus" }
                    }
                }
            ]).allowDiskUse(true);

            if (exclAgg.length > 0) {
                excludedOrdersCount = exclAgg[0].ordersCount || 0;
                excludedStatusesLabel = formatExcludedStatusesLabel(exclAgg[0].statusesFound || []);
            }
        }

        // Aggregate store monthly totals AND per-product monthly units in MongoDB
        const monthlyMap = new Map();
        const productMonthlyMap = new Map();
        const productTotalsMap = new Map();

        if (directDateCol) {
            const storeRows = await importRecordModel.aggregate([
                { $match: { owner, importId: salesCandidate._id } },
                {
                    $project: {
                        _id: 0,
                        datePrefix: { $substrCP: [getTrimmedString(directDateCol), 0, 10] },
                        isCanceled: getIsCanceledExpr(directStatusCol),
                        orderId: orderCol ? getTrimmedString(orderCol) : { $literal: "" },
                        amount: amountCol ? getNumericField(amountCol) : { $literal: 0 },
                        qty: qtyCol ? getNumericField(qtyCol) : { $literal: 1 }
                    }
                },
                { $match: { datePrefix: { $ne: "" }, isCanceled: false } },
                {
                    $group: {
                        _id: { datePrefix: "$datePrefix", orderId: "$orderId" },
                        revenue: { $sum: { $ifNull: ["$amount", 0] } },
                        units: { $sum: { $ifNull: ["$qty", qtyCol ? 0 : 1] } }
                    }
                }
            ]).allowDiskUse(true);

            const monthOrderSets = new Map();

            storeRows.forEach((row) => {
                const mk = getMonthKey(row._id.datePrefix);
                if (!mk) return;
                const prev = monthlyMap.get(mk) || { revenue: 0, orders: 0, units: 0 };
                monthlyMap.set(mk, {
                    revenue: prev.revenue + (Number(row.revenue) || 0),
                    units: prev.units + (Number(row.units) || 0),
                    orders: prev.orders
                });

                if (row._id.orderId) {
                    if (!monthOrderSets.has(mk)) monthOrderSets.set(mk, new Set());
                    monthOrderSets.get(mk).add(row._id.orderId);
                }
            });

            monthOrderSets.forEach((orderSet, mk) => {
                const cur = monthlyMap.get(mk);
                if (cur) cur.orders = orderSet.size;
            });

            if (productCol) {
                const prodRows = await importRecordModel.aggregate([
                    { $match: { owner, importId: salesCandidate._id } },
                    {
                        $project: {
                            _id: 0,
                            productId: getTrimmedString(productCol),
                            datePrefix: { $substrCP: [getTrimmedString(directDateCol), 0, 10] },
                            isCanceled: getIsCanceledExpr(directStatusCol),
                            amount: amountCol ? getNumericField(amountCol) : { $literal: 0 },
                            qty: qtyCol ? getNumericField(qtyCol) : { $literal: 1 }
                        }
                    },
                    { $match: { productId: { $ne: "" }, datePrefix: { $ne: "" }, isCanceled: false } },
                    {
                        $group: {
                            _id: { productId: "$productId", datePrefix: "$datePrefix" },
                            units: { $sum: { $ifNull: ["$qty", qtyCol ? 0 : 1] } },
                            revenue: { $sum: { $ifNull: ["$amount", 0] } }
                        }
                    }
                ]).allowDiskUse(true);

                prodRows.forEach((row) => {
                    const mk = getMonthKey(row._id.datePrefix);
                    if (!mk) return;
                    const pid = row._id.productId;
                    const units = Number(row.units) || 0;
                    const rev = Number(row.revenue) || 0;
                    productTotalsMap.set(pid, (productTotalsMap.get(pid) || 0) + units);

                    if (!productMonthlyMap.has(pid)) productMonthlyMap.set(pid, new Map());
                    const pm = productMonthlyMap.get(pid);
                    const prev = pm.get(mk) || { units: 0, revenue: 0 };
                    pm.set(mk, { units: prev.units + units, revenue: prev.revenue + rev });
                });
            }
        } else {
            // Case B: Group by (orderId, productId) inside MongoDB first so payload is small
            const lineRows = await importRecordModel.aggregate([
                { $match: { owner, importId: salesCandidate._id } },
                {
                    $project: {
                        _id: 0,
                        orderId: getTrimmedString(orderCol),
                        productId: productCol ? getTrimmedString(productCol) : { $literal: "" },
                        amount: amountCol ? getNumericField(amountCol) : { $literal: 0 },
                        qty: qtyCol ? getNumericField(qtyCol) : { $literal: 1 }
                    }
                },
                { $match: { orderId: { $ne: "" } } },
                {
                    $group: {
                        _id: { orderId: "$orderId", productId: "$productId" },
                        revenue: { $sum: { $ifNull: ["$amount", 0] } },
                        units: { $sum: { $ifNull: ["$qty", qtyCol ? 0 : 1] } }
                    }
                }
            ]).allowDiskUse(true);

            const monthOrderSets = new Map();

            lineRows.forEach((row) => {
                const orderId = row._id.orderId;
                if (canceledOrderSet.has(orderId)) return;
                const mk = orderMonthMap.get(orderId);
                if (!mk) return;

                const rev = Number(row.revenue) || 0;
                const units = Number(row.units) || 0;

                const prev = monthlyMap.get(mk) || { revenue: 0, orders: 0, units: 0 };
                monthlyMap.set(mk, {
                    revenue: prev.revenue + rev,
                    units: prev.units + units,
                    orders: prev.orders
                });

                if (!monthOrderSets.has(mk)) monthOrderSets.set(mk, new Set());
                monthOrderSets.get(mk).add(orderId);

                const pid = row._id.productId;
                if (pid) {
                    productTotalsMap.set(pid, (productTotalsMap.get(pid) || 0) + units);
                    if (!productMonthlyMap.has(pid)) productMonthlyMap.set(pid, new Map());
                    const pm = productMonthlyMap.get(pid);
                    const pPrev = pm.get(mk) || { units: 0, revenue: 0 };
                    pm.set(mk, { units: pPrev.units + units, revenue: pPrev.revenue + rev });
                }
            });

            monthOrderSets.forEach((orderSet, mk) => {
                const cur = monthlyMap.get(mk);
                if (cur) cur.orders = orderSet.size;
            });
        }

        const monthlyTotals = Array.from(monthlyMap.entries())
            .sort((a, b) => a[0].localeCompare(b[0]))
            .map(([monthKey, stats]) => ({
                monthKey,
                revenue: Number(stats.revenue.toFixed(2)),
                orders: stats.orders,
                units: stats.units
            }));

        // Select top 40 products by volume with at least 4 distinct months for product forecasting
        const catalogMap = await loadProductCatalogMap(owner, imports, salesCandidate._id);
        const topProductIds = Array.from(productTotalsMap.entries())
            .filter(([pid]) => (productMonthlyMap.get(pid)?.size || 0) >= 4)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 40)
            .map(([pid]) => pid);

        const productHistories = topProductIds.map((pid) => {
            const meta = catalogMap.get(pid) || {};
            const pm = productMonthlyMap.get(pid);
            return {
                productId: pid,
                productName: meta.name || pid,
                category: meta.category || null,
                history: Array.from(pm.entries())
                    .sort((a, b) => a[0].localeCompare(b[0]))
                    .map(([monthKey, vals]) => ({
                        monthKey,
                        units: vals.units,
                        revenue: Number(vals.revenue.toFixed(2))
                    }))
            };
        });

        const skippedCount = Math.max(0, productTotalsMap.size - topProductIds.length);

        const mlResult = await mlService.predictDemand({
            monthlyTotals,
            productHistories,
            horizon
        });

        return res.json({
            ...mlResult,
            skippedProductsCount: (mlResult.skippedProductsCount || 0) + skippedCount,
            excludedOrdersCount,
            excludedStatusesLabel,
            currency: currency,
            currencySymbol: currency ? CURRENCY_SYMBOLS[currency] : "",
            sourceFile: salesCandidate.fileName
        });
    } catch (error) {
        return handleMlError(res, error, "Demand Forecasting");
    }
};

// AI RECOMMENDATIONS (Strictly from sales/order-item rows -> FastAPI Market Basket)
const recommendations = async (req, res) => {
    try {
        const owner = req.user._id;
        const imports = await getSellerImports(owner);

        if (imports.length === 0) {
            return res.json({
                available: false,
                message: "Upload product sales or order items data to receive recommendations.",
                totalProducts: 0,
                topProducts: [],
                bundles: [],
                suggestions: []
            });
        }

        // STRICTLY exclude catalog-only ("products") and "customers" files so catalog rows never inflate sales!
        const salesFiles = imports
            .filter(
                (f) =>
                    (f.detectedType === "order_items" || f.detectedType === "sales") &&
                    (findHeader(f.headers, HEADER_ALIASES.productId) ||
                        findHeader(f.headers, HEADER_ALIASES.productName))
            )
            .sort((a, b) => {
                // Prefer order_items / sales with explicit price/revenue and order_id
                const aScore =
                    (findHeader(a.headers, HEADER_ALIASES.orderId) ? 2 : 0) +
                    (findHeader(a.headers, HEADER_ALIASES.revenue) || findHeader(a.headers, HEADER_ALIASES.price) ? 2 : 0);
                const bScore =
                    (findHeader(b.headers, HEADER_ALIASES.orderId) ? 2 : 0) +
                    (findHeader(b.headers, HEADER_ALIASES.revenue) || findHeader(b.headers, HEADER_ALIASES.price) ? 2 : 0);
                if (bScore !== aScore) return bScore - aScore;
                return b.storedRecords - a.storedRecords;
            });

        if (salesFiles.length === 0) {
            return res.json({
                available: false,
                message: "Upload an order items or sales CSV containing product ID/name columns (separate from your product catalog) to generate sales recommendations.",
                totalProducts: 0,
                topProducts: [],
                bundles: [],
                suggestions: []
            });
        }

        const salesFile = salesFiles[0];
        const productCol =
            findHeader(salesFile.headers, HEADER_ALIASES.productId) ||
            findHeader(salesFile.headers, HEADER_ALIASES.productName);
        const productNameCol = findHeader(salesFile.headers, HEADER_ALIASES.productName);
        const categoryCol = findHeader(salesFile.headers, HEADER_ALIASES.category);
        const orderCol = findHeader(salesFile.headers, HEADER_ALIASES.orderId);
        const amountCol =
            findHeader(salesFile.headers, HEADER_ALIASES.revenue) ||
            findHeader(salesFile.headers, HEADER_ALIASES.price);
        const qtyCol = findHeader(salesFile.headers, HEADER_ALIASES.quantity);
        const statusCol = findHeader(salesFile.headers, HEADER_ALIASES.status);

        const currency = await resolveCurrency(owner, salesFile);
        const catalogMap = await loadProductCatalogMap(owner, imports, salesFile._id);

        // 1. Product sales summary in MongoDB (eligible orders only, productName/category read directly when present)
        const prodAgg = await importRecordModel.aggregate([
            { $match: { owner, importId: salesFile._id } },
            {
                $project: {
                    _id: 0,
                    product: getTrimmedString(productCol),
                    productName: productNameCol ? getTrimmedString(productNameCol) : { $literal: "" },
                    category: categoryCol ? getTrimmedString(categoryCol) : { $literal: "" },
                    orderId: orderCol ? getTrimmedString(orderCol) : { $literal: "" },
                    amount: amountCol ? getNumericField(amountCol) : { $literal: 0 },
                    qty: qtyCol ? getNumericField(qtyCol) : { $literal: 1 },
                    isCanceled: getIsCanceledExpr(statusCol)
                }
            },
            { $match: { product: { $ne: "" }, isCanceled: false } },
            {
                $group: {
                    _id: "$product",
                    productName: { $max: "$productName" },
                    category: { $max: "$category" },
                    salesRecords: { $sum: 1 },
                    quantity: { $sum: { $ifNull: ["$qty", qtyCol ? 0 : 1] } },
                    revenue: { $sum: { $ifNull: ["$amount", 0] } },
                    orders: { $addToSet: "$orderId" }
                }
            }
        ]).allowDiskUse(true);

        if (prodAgg.length === 0) {
            return res.json({
                available: false,
                message: "No valid eligible product sales records found.",
                totalProducts: 0,
                topProducts: [],
                bundles: [],
                suggestions: []
            });
        }

        // Track excluded unique orders & statuses for honest reporting
        let excludedOrdersCount = 0;
        let excludedStatusesLabel = "";
        if (orderCol && statusCol) {
            const exclAgg = await importRecordModel.aggregate([
                { $match: { owner, importId: salesFile._id } },
                {
                    $project: {
                        _id: 0,
                        orderId: getTrimmedString(orderCol),
                        statusNorm: getNormalizedStatusExpr(statusCol),
                        isCanceled: getIsCanceledExpr(statusCol)
                    }
                },
                { $match: { orderId: { $ne: "" }, isCanceled: true } },
                {
                    $group: {
                        _id: "$orderId",
                        excludedStatus: { $max: "$statusNorm" }
                    }
                },
                {
                    $group: {
                        _id: null,
                        ordersCount: { $sum: 1 },
                        statusesFound: { $addToSet: "$excludedStatus" }
                    }
                }
            ]).allowDiskUse(true);

            if (exclAgg.length > 0) {
                excludedOrdersCount = exclAgg[0].ordersCount || 0;
                excludedStatusesLabel = formatExcludedStatusesLabel(exclAgg[0].statusesFound || []);
            }
        }

        const totalProducts = prodAgg.length;
        const lowActivityCount = prodAgg.filter((p) => p.salesRecords <= 1).length;

        const topProducts = prodAgg
            .map((p) => {
                const meta = catalogMap.get(p._id) || {};
                const validOrders = (p.orders || []).filter((id) => id !== "").length;
                return {
                    product: p._id,
                    productName: p.productName || meta.name || p._id,
                    category: p.category || meta.category || null,
                    orders: orderCol ? validOrders : p.salesRecords,
                    salesRecords: p.salesRecords,
                    quantity: Number((Number(p.quantity) || 0).toFixed(2)),
                    revenue: Number((Number(p.revenue) || 0).toFixed(2))
                };
            })
            .sort((a, b) => (b.revenue - a.revenue) || (b.quantity - a.quantity))
            .slice(0, 10);

        // 2. Exact market-basket counts over 100% of eligible orders (NO 10,000-order truncation!)
        let totalOrders = 0;
        let multiItemOrders = 0;
        let cappedLargeOrdersCount = 0;
        const productToIdx = new Map();
        const idxToProduct = [];
        const itemOrderCountMap = new Map(); // pid -> exact eligible order count across ALL orders
        const pairCountMap = new Map(); // "idxA:idxB" -> exact co-occurrence count across ALL multi-item orders
        const MAX_BASKET_PAIR_SIZE = 100; // Safety guard only for extreme pathological wholesale orders

        const getProductIdx = (pid) => {
            if (!productToIdx.has(pid)) {
                productToIdx.set(pid, idxToProduct.length);
                idxToProduct.push(pid);
            }
            return productToIdx.get(pid);
        };

        if (orderCol) {
            const basketCursor = importRecordModel.aggregate([
                { $match: { owner, importId: salesFile._id } },
                {
                    $project: {
                        _id: 0,
                        orderId: getTrimmedString(orderCol),
                        product: getTrimmedString(productCol),
                        isCanceled: getIsCanceledExpr(statusCol)
                    }
                },
                { $match: { orderId: { $ne: "" }, product: { $ne: "" }, isCanceled: false } },
                {
                    $group: {
                        _id: "$orderId",
                        products: { $addToSet: "$product" }
                    }
                }
            ]).allowDiskUse(true).cursor({ batchSize: 1000 });

            for await (const doc of basketCursor) {
                const rawProducts = Array.isArray(doc.products) ? doc.products : [];
                if (rawProducts.length === 0) continue;

                // Ensure each distinct product_id is counted once per eligible order
                const uniqueProducts = [...new Set(rawProducts.map((p) => String(p).trim()).filter(Boolean))];
                if (uniqueProducts.length === 0) continue;

                totalOrders += 1;

                // Increment single-product order frequency across ALL eligible orders (single + multi-item)
                for (let i = 0; i < uniqueProducts.length; i++) {
                    const pid = uniqueProducts[i];
                    itemOrderCountMap.set(pid, (itemOrderCountMap.get(pid) || 0) + 1);
                }

                if (uniqueProducts.length >= 2) {
                    multiItemOrders += 1;

                    let basketForPairs = uniqueProducts;
                    if (basketForPairs.length > MAX_BASKET_PAIR_SIZE) {
                        cappedLargeOrdersCount += 1;
                        basketForPairs = basketForPairs.slice(0, MAX_BASKET_PAIR_SIZE);
                    }

                    const indices = basketForPairs.map(getProductIdx).sort((a, b) => a - b);
                    for (let i = 0; i < indices.length; i++) {
                        const a = indices[i];
                        for (let j = i + 1; j < indices.length; j++) {
                            const key = `${a}:${indices[j]}`;
                            pairCountMap.set(key, (pairCountMap.get(key) || 0) + 1);
                        }
                    }
                }
            }
        }

        // Apply sensible minimum co-order threshold matching the Python ML service
        const minCoOrders =
            multiItemOrders >= 1000 ? 5 :
                multiItemOrders >= 100 ? 3 :
                    multiItemOrders >= 20 ? 2 : 1;

        // Keep top 250 candidate pairs meeting threshold (exact counts from ALL eligible orders!)
        const pairCounts = Array.from(pairCountMap.entries())
            .filter(([, count]) => count >= minCoOrders)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 250)
            .map(([key, count]) => {
                const sep = key.indexOf(":");
                const idxA = Number(key.slice(0, sep));
                const idxB = Number(key.slice(sep + 1));
                return {
                    productA: idxToProduct[idxA],
                    productB: idxToProduct[idxB],
                    count
                };
            });

        // Build exact itemOrderCounts, clean productNames, and separate productCategories for referenced products
        const itemOrderCounts = {};
        const productNames = {};
        const productCategories = {};

        const attachProductMeta = (pid, fallbackName = null, fallbackCat = null) => {
            const meta = catalogMap.get(pid) || {};
            const cleanName = fallbackName || meta.name || null;
            const cleanCategory = fallbackCat || meta.category || null;
            if (cleanName) productNames[pid] = cleanName;
            if (cleanCategory) productCategories[pid] = cleanCategory;
            if (itemOrderCountMap.has(pid)) {
                itemOrderCounts[pid] = itemOrderCountMap.get(pid);
            }
        };

        topProducts.forEach((p) => {
            attachProductMeta(p.product, p.productName !== p.product ? p.productName : null, p.category);
        });
        pairCounts.forEach((pair) => {
            attachProductMeta(pair.productA);
            attachProductMeta(pair.productB);
        });

        const mlResult = await mlService.predictRecommendations({
            topProducts,
            orderBaskets: [],
            pairCounts,
            itemOrderCounts,
            totalOrders,
            multiItemOrders,
            lowActivityCount,
            totalProducts,
            productNames,
            productCategories
        });

        return res.json({
            ...mlResult,
            excludedOrdersCount,
            excludedStatusesLabel,
            cappedLargeOrdersCount,
            currency: currency,
            currencySymbol: currency ? CURRENCY_SYMBOLS[currency] : "",
            sourceFile: salesFile.fileName
        });
    } catch (error) {
        return handleMlError(res, error, "AI Recommendations");
    }
};

module.exports = {
    segmentation,
    demand,
    recommendations
};
