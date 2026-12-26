const importModel = require("../models/import.model");
const importRecordModel = require("../models/importRecord.model");
const {
    CURRENCY_SYMBOLS,
    HEADER_ALIASES,
    PARTIAL_REFUND_NOTICE,
    findHeader,
    detectDatasetType,
    detectCurrencyFromSample,
    getMonthKey,
    formatMonthLabel,
    formatExcludedStatusesLabel,
    getDataField,
    getTrimmedString,
    getNumericField,
    getNormalizedStatusExpr,
    getIsCanceledExpr,
    getIsPartiallyRefundedExpr
} = require("../utils/dataHelpers");

// Count unique non-empty values across one or more datasets using MongoDB aggregation
const countUniqueValues = async (owner, fileFieldPairs) => {
    if (fileFieldPairs.length === 0) {
        return 0;
    }

    const importIds = fileFieldPairs.map((item) => item.importId);

    const switchBranches = fileFieldPairs.map((item) => ({
        case: { $eq: ["$importId", item.importId] },
        then: getDataField(item.fieldName)
    }));

    const result = await importRecordModel.aggregate([
        {
            $match: {
                owner: owner,
                importId: { $in: importIds }
            }
        },
        {
            $project: {
                _id: 0,
                value: {
                    $trim: {
                        input: {
                            $toString: {
                                $ifNull: [
                                    {
                                        $switch: {
                                            branches: switchBranches,
                                            default: ""
                                        }
                                    },
                                    ""
                                ]
                            }
                        }
                    }
                }
            }
        },
        {
            $match: {
                value: { $ne: "" }
            }
        },
        {
            $group: {
                _id: "$value"
            }
        },
        {
            $count: "total"
        }
    ]).allowDiskUse(true);

    return result.length > 0 ? result[0].total : 0;
};

// Choose ONE revenue dataset to avoid double counting across multiple files
const selectRevenueSource = (imports) => {
    const candidates = [];

    for (let i = 0; i < imports.length; i++) {
        const file = imports[i];
        if (!file.headers || file.headers.length === 0) continue;
        if ((file.storedRecords || 0) === 0) continue;

        const orderHeader = findHeader(file.headers, HEADER_ALIASES.orderId);
        const explicitHeader = findHeader(file.headers, HEADER_ALIASES.revenue);
        const priceHeader = findHeader(file.headers, HEADER_ALIASES.price);
        const paymentHeader = findHeader(file.headers, HEADER_ALIASES.paymentValue);

        if (explicitHeader) {
            candidates.push({
                file: file,
                column: explicitHeader,
                orderColumn: orderHeader,
                priority: 1,
                label: "Sales amount column"
            });
        } else if (priceHeader && orderHeader) {
            candidates.push({
                file: file,
                column: priceHeader,
                orderColumn: orderHeader,
                priority: 2,
                label: "Order item price"
            });
        } else if (paymentHeader) {
            candidates.push({
                file: file,
                column: paymentHeader,
                orderColumn: orderHeader,
                priority: 3,
                label: "Order payment value"
            });
        }
    }

    if (candidates.length === 0) {
        return null;
    }

    candidates.sort((a, b) => {
        if (a.priority !== b.priority) {
            return a.priority - b.priority;
        }

        if ((b.file.storedRecords || 0) !== (a.file.storedRecords || 0)) {
            return (b.file.storedRecords || 0) - (a.file.storedRecords || 0);
        }

        return new Date(b.file.createdAt) - new Date(a.file.createdAt);
    });

    return candidates[0];
};

// Detect currency safely for a file (uses stored value or checks a small sample for legacy uploads)
const resolveCurrency = async (owner, revFile) => {
    if (!revFile) return null;
    if (revFile.detectedCurrency) {
        return revFile.detectedCurrency;
    }

    const sampleDocs = await importRecordModel
        .find({ owner: owner, importId: revFile._id })
        .select("data")
        .limit(200)
        .lean();

    const sampleRows = sampleDocs.map((doc) => doc.data || {});
    return detectCurrencyFromSample(revFile.headers, sampleRows);
};

// Get Top 5 Selling Products strictly from sales/order_items datasets (never catalog-only rows)
const getTopProductsSummary = async (owner, imports, preferredSalesFileId = null) => {
    const salesCandidates = imports.filter(
        (file) =>
            file.storedRecords > 0 &&
            (file.detectedType === "order_items" || file.detectedType === "sales") &&
            (findHeader(file.headers, HEADER_ALIASES.productId) ||
                findHeader(file.headers, HEADER_ALIASES.productName))
    );

    if (salesCandidates.length === 0) {
        return [];
    }

    salesCandidates.sort((a, b) => {
        if (preferredSalesFileId) {
            const aMatch = String(a._id) === String(preferredSalesFileId) ? 1 : 0;
            const bMatch = String(b._id) === String(preferredSalesFileId) ? 1 : 0;
            if (bMatch !== aMatch) return bMatch - aMatch;
        }
        return b.storedRecords - a.storedRecords;
    });
    const salesFile = salesCandidates[0];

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

    const rows = await importRecordModel.aggregate([
        {
            $match: {
                owner: owner,
                importId: salesFile._id
            }
        },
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
        {
            $match: {
                product: { $ne: "" },
                isCanceled: false
            }
        },
        {
            $group: {
                _id: "$product",
                productName: { $max: "$productName" },
                category: { $max: "$category" },
                orders: { $addToSet: "$orderId" },
                salesRecords: { $sum: 1 },
                // Do not invent 1 when an explicit quantity column exists with a blank/invalid value
                quantity: { $sum: { $ifNull: ["$qty", qtyCol ? 0 : 1] } },
                revenue: { $sum: { $ifNull: ["$amount", 0] } }
            }
        },
        {
            $sort: {
                revenue: -1,
                quantity: -1
            }
        },
        {
            $limit: 5
        }
    ]).allowDiskUse(true);

    // Join readable names from separate product catalog CSV only when missing from sales rows
    const needsCatalog = rows.some((r) => !r.productName || !r.category);
    const catalogFile = needsCatalog
        ? imports.find(
            (file) =>
                file.storedRecords > 0 &&
                file.detectedType === "products" &&
                findHeader(file.headers, HEADER_ALIASES.productId) &&
                (findHeader(file.headers, HEADER_ALIASES.productName) ||
                    findHeader(file.headers, HEADER_ALIASES.category))
        )
        : null;

    const nameMap = new Map();
    if (catalogFile && rows.length > 0) {
        const catIdCol = findHeader(catalogFile.headers, HEADER_ALIASES.productId);
        const catNameCol = findHeader(catalogFile.headers, HEADER_ALIASES.productName);
        const catGroupCol = findHeader(catalogFile.headers, HEADER_ALIASES.category);
        const topIds = rows.map((r) => r._id);

        const catalogMatches = await importRecordModel.aggregate([
            {
                $match: {
                    owner: owner,
                    importId: catalogFile._id
                }
            },
            {
                $project: {
                    _id: 0,
                    productId: getTrimmedString(catIdCol),
                    productName: catNameCol ? getTrimmedString(catNameCol) : { $literal: "" },
                    category: catGroupCol ? getTrimmedString(catGroupCol) : { $literal: "" }
                }
            },
            {
                $match: {
                    productId: { $in: topIds }
                }
            }
        ]);

        catalogMatches.forEach((m) => {
            if (!nameMap.has(m.productId)) {
                nameMap.set(m.productId, {
                    name: m.productName || null,
                    category: m.category || null
                });
            }
        });
    }

    return rows.map((row) => {
        const meta = nameMap.get(row._id) || {};
        const validOrders = (row.orders || []).filter((id) => id !== "").length;
        return {
            product: row._id,
            productName: row.productName || meta.name || row._id,
            category: row.category || meta.category || null,
            orders: orderCol ? validOrders : row.salesRecords,
            quantity: Number((Number(row.quantity) || 0).toFixed(2)),
            revenue: Number((Number(row.revenue) || 0).toFixed(2))
        };
    });
};

// Get Business Analytics
const getAnalytics = async (req, res) => {
    try {
        const owner = req.user._id;

        // 1. Fetch uploaded file metadata (small collection)
        const rawImports = await importModel
            .find({ owner: owner })
            .select("fileName fileSize totalRecords headers detectedType detectedCurrency createdAt")
            .sort({ createdAt: -1 })
            .lean();

        if (rawImports.length === 0) {
            return res.status(200).json({
                totalFiles: 0,
                totalRecords: 0,
                storedRecords: 0,
                totalOrders: 0,
                totalOrdersAllStatuses: 0,
                eligibleOrdersCount: 0,
                totalProducts: 0,
                totalCustomers: 0,
                totalRevenue: null,
                totalGrossProfit: null,
                hasCostData: false,
                hasProfitData: false,
                currency: null,
                currencySymbol: "",
                currencyNote: "Upload sales data to detect currency automatically.",
                excludedOrdersCount: 0,
                excludedRowsCount: 0,
                excludedStatuses: [],
                excludedStatusesLabel: "",
                hasPartiallyRefunded: false,
                partiallyRefundedOrdersCount: 0,
                partialRefundNotice: "",
                salesTrend: [],
                topProducts: [],
                averageOrderValue: null,
                aovNote: "Upload sales data with order IDs and amounts to calculate Average Order Value.",
                revenueSource: null,
                revenueNote: "Upload a CSV file containing sales amount or order item price data to calculate revenue.",
                metricsInfo: {
                    orders: "Upload a dataset with order_id to count orders.",
                    products: "Upload a dataset with product_id or SKU to count products.",
                    customers: "Upload a dataset with customer_id to count customers.",
                    salesTrend: "Upload sales data with dates to see monthly trends."
                },
                incompleteFiles: [],
                files: []
            });
        }

        // 2. Count actual stored records per importId in one fast aggregation
        const storedCounts = await importRecordModel.aggregate([
            { $match: { owner: owner } },
            { $group: { _id: "$importId", count: { $sum: 1 } } }
        ]);

        const storedCountMap = new Map();
        let totalStoredRecords = 0;

        storedCounts.forEach((item) => {
            storedCountMap.set(String(item._id), item.count);
            totalStoredRecords += item.count;
        });

        const imports = rawImports.map((file) => {
            const stored = storedCountMap.get(String(file._id)) || 0;
            return {
                ...file,
                detectedType: file.detectedType || detectDatasetType(file.headers),
                storedRecords: stored,
                isComplete: stored >= (Number(file.totalRecords) || 0)
            };
        });

        const incompleteFiles = imports
            .filter((file) => !file.isComplete)
            .map((file) => ({
                fileName: file.fileName,
                expectedRecords: Number(file.totalRecords) || 0,
                storedRecords: file.storedRecords
            }));

        const totalRecords = imports.reduce(
            (sum, file) => sum + (Number(file.totalRecords) || 0),
            0
        );

        // 3. Identify column mappings for Orders, Products, Customers, and Dates
        const orderFiles = [];
        const productFiles = [];
        const uniqueCustomerFiles = [];
        const generalCustomerFiles = [];
        const orderDateFiles = [];

        imports.forEach((file) => {
            if (file.storedRecords === 0) return;

            const orderHeader = findHeader(file.headers, HEADER_ALIASES.orderId);
            const productHeader =
                findHeader(file.headers, HEADER_ALIASES.productId) ||
                findHeader(file.headers, HEADER_ALIASES.productName);
            const uniqueCustomerHeader = findHeader(file.headers, HEADER_ALIASES.uniqueCustomer);
            const generalCustomerHeader = findHeader(file.headers, HEADER_ALIASES.customerId);
            const dateHeader = findHeader(file.headers, HEADER_ALIASES.date);
            const statusHeader = findHeader(file.headers, HEADER_ALIASES.status);

            if (orderHeader) {
                orderFiles.push({ importId: file._id, fieldName: orderHeader, fileName: file.fileName });
            }

            if (productHeader) {
                productFiles.push({ importId: file._id, fieldName: productHeader, fileName: file.fileName });
            }

            if (uniqueCustomerHeader) {
                uniqueCustomerFiles.push({
                    importId: file._id,
                    fieldName: uniqueCustomerHeader,
                    fileName: file.fileName
                });
            }

            if (generalCustomerHeader) {
                generalCustomerFiles.push({
                    importId: file._id,
                    fieldName: generalCustomerHeader,
                    fileName: file.fileName
                });
            }

            if (orderHeader && dateHeader) {
                orderDateFiles.push({
                    importId: file._id,
                    orderField: orderHeader,
                    dateField: dateHeader,
                    statusField: statusHeader,
                    fileName: file.fileName,
                    storedRecords: file.storedRecords
                });
            }
        });

        // Prefer customer_unique_id / customer_email when available
        const selectedCustomerFiles =
            uniqueCustomerFiles.length > 0 ? uniqueCustomerFiles : generalCustomerFiles;

        // Choose ONE revenue source early so Top Products reads from the same dataset
        const revenueSourceInfo = selectRevenueSource(imports);

        // Run unique count aggregations and top-selling products summary in parallel
        const [totalOrdersAllStatuses, totalProducts, totalCustomers, topProducts] = await Promise.all([
            countUniqueValues(owner, orderFiles),
            countUniqueValues(owner, productFiles),
            countUniqueValues(owner, selectedCustomerFiles),
            getTopProductsSummary(owner, imports, revenueSourceInfo?.file?._id || null)
        ]);

        // 4. Calculate Total Revenue, Eligible Orders, Currency & Monthly Sales Trend from ONE selected revenue source
        let totalRevenue = null;
        let totalGrossProfit = null;
        let hasCostData = false;
        let hasProfitData = false;
        let eligibleOrdersCount = null;
        let currency = null;
        let currencyNote = "No currency symbol or currency column found in your sales CSV; showing numeric values without guessing currency.";
        let excludedOrdersCount = 0;
        let excludedRowsCount = 0;
        let excludedStatusesFound = [];
        let excludedStatusesLabel = "";
        let partiallyRefundedOrdersCount = 0;
        let revenueSource = null;
        let revenueNote = "No sales amount or order item price column found in your uploaded files.";
        let salesTrend = [];
        let salesTrendNote = "";

        if (revenueSourceInfo) {
            const revFile = revenueSourceInfo.file;
            const amountColumn = revenueSourceInfo.column;
            const orderColumn = revenueSourceInfo.orderColumn;
            const directDateColumn = findHeader(revFile.headers, HEADER_ALIASES.date);
            const directStatusColumn = findHeader(revFile.headers, HEADER_ALIASES.status);
            const profitColumn = findHeader(revFile.headers, HEADER_ALIASES.profit);
            const costColumn = findHeader(revFile.headers, HEADER_ALIASES.cost);

            hasProfitData = Boolean(profitColumn);
            hasCostData = Boolean(costColumn || profitColumn);

            revenueSource = {
                fileName: revFile.fileName,
                column: amountColumn,
                label: revenueSourceInfo.label
            };

            currency = await resolveCurrency(owner, revFile);
            if (currency) {
                currencyNote = `Detected ${currency} (${CURRENCY_SYMBOLS[currency]}) from "${revFile.fileName}".`;
            }

            if (revFile.isComplete) {
                revenueNote = `Calculated from "${revFile.fileName}" (${amountColumn})`;
            } else {
                revenueNote = `Calculated from "${revFile.fileName}" (${amountColumn}) — note: ${revFile.storedRecords.toLocaleString("en-US")} of ${revFile.totalRecords.toLocaleString("en-US")} rows stored`;
            }

            let dateFileForJoin = null;
            if (!directDateColumn && orderColumn && orderDateFiles.length > 0) {
                orderDateFiles.sort((a, b) => b.storedRecords - a.storedRecords);
                dateFileForJoin = orderDateFiles[0];
            }

            if (directStatusColumn) {
                // Case A: Revenue file itself has order_status — group by orderId first so we count UNIQUE orders (never 16MB arrays)
                const statusGroupPipeline = [
                    {
                        $match: {
                            owner: owner,
                            importId: revFile._id
                        }
                    },
                    {
                        $project: {
                            _id: 0,
                            amount: getNumericField(amountColumn),
                            profit: profitColumn ? getNumericField(profitColumn) : { $literal: null },
                            orderId: orderColumn ? getTrimmedString(orderColumn) : { $literal: "" },
                            statusNorm: getNormalizedStatusExpr(directStatusColumn),
                            isCanceled: getIsCanceledExpr(directStatusColumn),
                            isPartiallyRefunded: getIsPartiallyRefundedExpr(directStatusColumn)
                        }
                    },
                    {
                        $match: {
                            amount: { $ne: null }
                        }
                    }
                ];

                if (orderColumn) {
                    const revenueSummary = await importRecordModel.aggregate([
                        ...statusGroupPipeline,
                        {
                            $group: {
                                _id: {
                                    isCanceled: "$isCanceled",
                                    orderId: "$orderId"
                                },
                                orderAmount: { $sum: "$amount" },
                                orderProfit: { $sum: { $ifNull: ["$profit", 0] } },
                                rowCount: { $sum: 1 },
                                isPartiallyRefunded: { $max: { $cond: ["$isPartiallyRefunded", 1, 0] } },
                                excludedStatus: {
                                    $max: {
                                        $cond: ["$isCanceled", "$statusNorm", ""]
                                    }
                                }
                            }
                        },
                        {
                            $group: {
                                _id: "$_id.isCanceled",
                                total: { $sum: "$orderAmount" },
                                profitTotal: { $sum: "$orderProfit" },
                                rowCount: { $sum: "$rowCount" },
                                uniqueOrders: {
                                    $sum: {
                                        $cond: [{ $ne: ["$_id.orderId", ""] }, 1, 0]
                                    }
                                },
                                partialRefundOrders: {
                                    $sum: {
                                        $cond: [
                                            {
                                                $and: [
                                                    { $ne: ["$_id.orderId", ""] },
                                                    { $eq: ["$isPartiallyRefunded", 1] }
                                                ]
                                            },
                                            1,
                                            0
                                        ]
                                    }
                                },
                                statusesFound: { $addToSet: "$excludedStatus" }
                            }
                        }
                    ]).allowDiskUse(true);

                    const activeRow = revenueSummary.find((r) => r._id === false);
                    const canceledRow = revenueSummary.find((r) => r._id === true);
                    excludedOrdersCount = canceledRow ? canceledRow.uniqueOrders : 0;
                    excludedRowsCount = canceledRow ? canceledRow.rowCount : 0;
                    excludedStatusesFound = canceledRow
                        ? (canceledRow.statusesFound || []).filter(Boolean)
                        : [];
                    excludedStatusesLabel = formatExcludedStatusesLabel(excludedStatusesFound);

                    if (activeRow) {
                        totalRevenue = Number(activeRow.total.toFixed(2));
                        eligibleOrdersCount = activeRow.uniqueOrders;
                        partiallyRefundedOrdersCount = activeRow.partialRefundOrders || 0;
                        if (profitColumn) {
                            totalGrossProfit = Number(activeRow.profitTotal.toFixed(2));
                        }
                    } else {
                        totalRevenue = null;
                        eligibleOrdersCount = 0;
                        revenueNote = `Column "${amountColumn}" in "${revFile.fileName}" did not contain valid eligible numeric values.`;
                    }
                } else {
                    const revenueSummary = await importRecordModel.aggregate([
                        ...statusGroupPipeline,
                        {
                            $group: {
                                _id: "$isCanceled",
                                total: { $sum: "$amount" },
                                profitTotal: { $sum: { $ifNull: ["$profit", 0] } },
                                rowCount: { $sum: 1 },
                                partialRefundRows: {
                                    $sum: { $cond: ["$isPartiallyRefunded", 1, 0] }
                                },
                                statuses: { $addToSet: "$statusNorm" }
                            }
                        }
                    ]).allowDiskUse(true);

                    const activeRow = revenueSummary.find((r) => r._id === false);
                    const canceledRow = revenueSummary.find((r) => r._id === true);
                    excludedRowsCount = canceledRow ? canceledRow.rowCount : 0;
                    excludedOrdersCount = excludedRowsCount;
                    excludedStatusesFound = canceledRow ? (canceledRow.statuses || []).filter(Boolean) : [];
                    excludedStatusesLabel = formatExcludedStatusesLabel(excludedStatusesFound);

                    if (activeRow) {
                        totalRevenue = Number(activeRow.total.toFixed(2));
                        partiallyRefundedOrdersCount = activeRow.partialRefundRows || 0;
                        if (profitColumn) {
                            totalGrossProfit = Number(activeRow.profitTotal.toFixed(2));
                        }
                    } else {
                        totalRevenue = null;
                        revenueNote = `Column "${amountColumn}" in "${revFile.fileName}" did not contain valid eligible numeric values.`;
                    }
                }
            } else {
                // No status column in revenue file — sum revenue and count unique order IDs from the same dataset
                const basePipeline = [
                    {
                        $match: {
                            owner: owner,
                            importId: revFile._id
                        }
                    },
                    {
                        $project: {
                            _id: 0,
                            amount: getNumericField(amountColumn),
                            profit: profitColumn ? getNumericField(profitColumn) : { $literal: null },
                            orderId: orderColumn ? getTrimmedString(orderColumn) : { $literal: "" }
                        }
                    },
                    {
                        $match: {
                            amount: { $ne: null }
                        }
                    }
                ];

                if (orderColumn) {
                    const revenueSummary = await importRecordModel.aggregate([
                        ...basePipeline,
                        {
                            $group: {
                                _id: "$orderId",
                                orderAmount: { $sum: "$amount" },
                                orderProfit: { $sum: { $ifNull: ["$profit", 0] } },
                                rowCount: { $sum: 1 }
                            }
                        },
                        {
                            $group: {
                                _id: null,
                                total: { $sum: "$orderAmount" },
                                profitTotal: { $sum: "$orderProfit" },
                                rowCount: { $sum: "$rowCount" },
                                uniqueOrders: {
                                    $sum: {
                                        $cond: [{ $ne: ["$_id", ""] }, 1, 0]
                                    }
                                }
                            }
                        }
                    ]).allowDiskUse(true);

                    if (revenueSummary.length > 0) {
                        totalRevenue = Number(revenueSummary[0].total.toFixed(2));
                        eligibleOrdersCount = revenueSummary[0].uniqueOrders;
                        if (profitColumn) {
                            totalGrossProfit = Number(revenueSummary[0].profitTotal.toFixed(2));
                        }
                    } else {
                        totalRevenue = null;
                        revenueNote = `Column "${amountColumn}" in "${revFile.fileName}" did not contain valid numeric values.`;
                    }
                } else {
                    const revenueSummary = await importRecordModel.aggregate([
                        ...basePipeline,
                        {
                            $group: {
                                _id: null,
                                total: { $sum: "$amount" },
                                profitTotal: { $sum: { $ifNull: ["$profit", 0] } },
                                rowCount: { $sum: 1 }
                            }
                        }
                    ]).allowDiskUse(true);

                    if (revenueSummary.length > 0) {
                        totalRevenue = Number(revenueSummary[0].total.toFixed(2));
                        if (profitColumn) {
                            totalGrossProfit = Number(revenueSummary[0].profitTotal.toFixed(2));
                        }
                    } else {
                        totalRevenue = null;
                        revenueNote = `Column "${amountColumn}" in "${revFile.fileName}" did not contain valid numeric values.`;
                    }
                }
            }

            // Build Monthly Sales Trend
            if (totalRevenue !== null && directDateColumn) {
                // Case A: Group by (datePrefix, orderId) so multi-day orders within a month are NEVER double-counted
                const monthlyRaw = await importRecordModel.aggregate([
                    {
                        $match: {
                            owner: owner,
                            importId: revFile._id
                        }
                    },
                    {
                        $project: {
                            _id: 0,
                            amount: getNumericField(amountColumn),
                            isCanceled: getIsCanceledExpr(directStatusColumn),
                            dateStr: getTrimmedString(directDateColumn),
                            orderId: orderColumn ? getTrimmedString(orderColumn) : { $literal: "" }
                        }
                    },
                    {
                        $match: {
                            amount: { $ne: null },
                            dateStr: { $ne: "" },
                            isCanceled: false
                        }
                    },
                    {
                        $project: {
                            amount: 1,
                            orderId: 1,
                            // Preserve first 10 chars so DD/MM/YYYY, MM/DD/YYYY, and YYYY-MM-DD all parse accurately in JS
                            datePrefix: { $substrCP: ["$dateStr", 0, 10] }
                        }
                    },
                    {
                        $group: {
                            _id: {
                                datePrefix: "$datePrefix",
                                orderId: "$orderId"
                            },
                            revenue: { $sum: "$amount" }
                        }
                    }
                ]).allowDiskUse(true);

                const monthlyMap = new Map();
                const monthOrderSets = new Map();

                monthlyRaw.forEach((row) => {
                    const monthKey = getMonthKey(row._id.datePrefix);
                    if (!monthKey) return;

                    const existing = monthlyMap.get(monthKey) || { revenue: 0 };
                    monthlyMap.set(monthKey, {
                        revenue: existing.revenue + (Number(row.revenue) || 0)
                    });

                    if (row._id.orderId) {
                        if (!monthOrderSets.has(monthKey)) {
                            monthOrderSets.set(monthKey, new Set());
                        }
                        monthOrderSets.get(monthKey).add(row._id.orderId);
                    }
                });

                salesTrend = Array.from(monthlyMap.entries())
                    .sort((a, b) => a[0].localeCompare(b[0]))
                    .map(([monthKey, stats]) => ({
                        monthKey: monthKey,
                        month: formatMonthLabel(monthKey),
                        revenue: Number(stats.revenue.toFixed(2)),
                        orders: monthOrderSets.get(monthKey)?.size || 0
                    }));

                salesTrendNote = `Monthly sales from "${revFile.fileName}" (${directDateColumn})`;
            } else if (totalRevenue !== null && orderColumn && dateFileForJoin) {
                // Case B: Join revenue file (e.g. Order Items) with Orders file by order_id inside MongoDB.
                const monthlyJoined = await importRecordModel.aggregate([
                    {
                        $match: {
                            owner: owner,
                            importId: { $in: [revFile._id, dateFileForJoin.importId] }
                        }
                    },
                    {
                        $project: {
                            _id: 0,
                            isRevRow: {
                                $cond: [{ $eq: ["$importId", revFile._id] }, 1, 0]
                            },
                            orderId: {
                                $trim: {
                                    input: {
                                        $toString: {
                                            $ifNull: [
                                                {
                                                    $cond: [
                                                        { $eq: ["$importId", revFile._id] },
                                                        getDataField(orderColumn),
                                                        getDataField(dateFileForJoin.orderField)
                                                    ]
                                                },
                                                ""
                                            ]
                                        }
                                    }
                                }
                            },
                            amount: {
                                $cond: [
                                    { $eq: ["$importId", revFile._id] },
                                    getNumericField(amountColumn),
                                    null
                                ]
                            },
                            dateStr: {
                                $cond: [
                                    { $eq: ["$importId", dateFileForJoin.importId] },
                                    getTrimmedString(dateFileForJoin.dateField),
                                    ""
                                ]
                            },
                            statusNorm: {
                                $cond: [
                                    { $eq: ["$importId", dateFileForJoin.importId] },
                                    getNormalizedStatusExpr(dateFileForJoin.statusField),
                                    ""
                                ]
                            },
                            isCanceled: {
                                $cond: [
                                    { $eq: ["$importId", dateFileForJoin.importId] },
                                    getIsCanceledExpr(dateFileForJoin.statusField),
                                    false
                                ]
                            },
                            isPartiallyRefunded: {
                                $cond: [
                                    { $eq: ["$importId", dateFileForJoin.importId] },
                                    getIsPartiallyRefundedExpr(dateFileForJoin.statusField),
                                    false
                                ]
                            }
                        }
                    },
                    {
                        $match: {
                            orderId: { $ne: "" }
                        }
                    },
                    {
                        $group: {
                            _id: "$orderId",
                            orderRevenue: { $sum: { $ifNull: ["$amount", 0] } },
                            hasRevenue: {
                                $max: {
                                    $cond: [
                                        {
                                            $and: [
                                                { $eq: ["$isRevRow", 1] },
                                                { $ne: ["$amount", null] }
                                            ]
                                        },
                                        1,
                                        0
                                    ]
                                }
                            },
                            rawDate: {
                                $max: {
                                    $cond: [{ $ne: ["$dateStr", ""] }, "$dateStr", null]
                                }
                            },
                            isCanceled: {
                                $max: { $cond: ["$isCanceled", 1, 0] }
                            },
                            isPartiallyRefunded: {
                                $max: { $cond: ["$isPartiallyRefunded", 1, 0] }
                            },
                            excludedStatus: {
                                $max: {
                                    $cond: ["$isCanceled", "$statusNorm", ""]
                                }
                            }
                        }
                    },
                    {
                        $match: {
                            hasRevenue: 1
                        }
                    },
                    {
                        $project: {
                            orderRevenue: 1,
                            isCanceled: 1,
                            isPartiallyRefunded: 1,
                            excludedStatus: 1,
                            datePrefix: {
                                $cond: [
                                    { $ne: ["$rawDate", null] },
                                    { $substrCP: ["$rawDate", 0, 10] },
                                    null
                                ]
                            }
                        }
                    },
                    {
                        $group: {
                            _id: {
                                isCanceled: "$isCanceled",
                                datePrefix: "$datePrefix"
                            },
                            revenue: { $sum: "$orderRevenue" },
                            orders: { $sum: 1 },
                            partialRefundOrders: { $sum: "$isPartiallyRefunded" },
                            statuses: { $addToSet: "$excludedStatus" }
                        }
                    }
                ]).allowDiskUse(true);

                const monthlyTotals = new Map();
                let activeRevenueSum = 0;
                let activeOrdersSum = 0;
                let hasAnyMatchedDate = false;
                const joinedExcludedStatuses = new Set();

                monthlyJoined.forEach((row) => {
                    if (row._id.isCanceled === 1) {
                        excludedOrdersCount += Number(row.orders) || 0;
                        (row.statuses || []).filter(Boolean).forEach((s) => joinedExcludedStatuses.add(s));
                        return;
                    }

                    activeRevenueSum += Number(row.revenue) || 0;
                    activeOrdersSum += Number(row.orders) || 0;
                    partiallyRefundedOrdersCount += Number(row.partialRefundOrders) || 0;

                    if (!row._id.datePrefix) return;
                    const monthKey = getMonthKey(row._id.datePrefix);
                    if (!monthKey) return;

                    hasAnyMatchedDate = true;
                    const existing = monthlyTotals.get(monthKey) || { revenue: 0, orders: 0 };
                    monthlyTotals.set(monthKey, {
                        revenue: existing.revenue + (Number(row.revenue) || 0),
                        orders: existing.orders + (Number(row.orders) || 0)
                    });
                });

                // Keep totalRevenue and eligibleOrdersCount aligned with eligible orders when excluded orders exist
                if (excludedOrdersCount > 0) {
                    totalRevenue = Number(activeRevenueSum.toFixed(2));
                    eligibleOrdersCount = activeOrdersSum;
                    excludedStatusesFound = Array.from(joinedExcludedStatuses);
                    excludedStatusesLabel = formatExcludedStatusesLabel(excludedStatusesFound);
                    revenueNote += ` · excluded ${excludedOrdersCount.toLocaleString("en-US")} ${excludedStatusesLabel} order${excludedOrdersCount === 1 ? "" : "s"}`;
                }

                if (hasAnyMatchedDate) {
                    salesTrend = Array.from(monthlyTotals.entries())
                        .sort((a, b) => a[0].localeCompare(b[0]))
                        .map(([monthKey, stats]) => ({
                            monthKey: monthKey,
                            month: formatMonthLabel(monthKey),
                            revenue: Number(stats.revenue.toFixed(2)),
                            orders: stats.orders
                        }));
                    salesTrendNote = `Joined "${revFile.fileName}" with "${dateFileForJoin.fileName}" by ${orderColumn}`;
                } else {
                    salesTrendNote = `No matching order dates found between "${revFile.fileName}" and "${dateFileForJoin.fileName}".`;
                }
            } else if (totalRevenue !== null) {
                salesTrendNote = "Upload an orders dataset with order_id and order date to view monthly sales trends.";
            }

            if (excludedOrdersCount > 0 && directStatusColumn) {
                const label = excludedStatusesLabel || formatExcludedStatusesLabel(excludedStatusesFound);
                const unit = orderColumn ? "order" : "row";
                revenueNote += ` · excluded ${excludedOrdersCount.toLocaleString("en-US")} ${label} ${unit}${excludedOrdersCount === 1 ? "" : "s"}`;
            }
        }

        const effectiveOrdersCount =
            eligibleOrdersCount !== null ? eligibleOrdersCount : totalOrdersAllStatuses;

        const aovOrderDenominator =
            eligibleOrdersCount !== null ? eligibleOrdersCount : totalOrdersAllStatuses;

        const averageOrderValue =
            totalRevenue !== null && aovOrderDenominator > 0
                ? Number((totalRevenue / aovOrderDenominator).toFixed(2))
                : null;

        let aovNote = "";
        if (averageOrderValue !== null) {
            aovNote = `Calculated from ${aovOrderDenominator.toLocaleString("en-US")} eligible order${aovOrderDenominator === 1 ? "" : "s"} using the same status filter as revenue.`;
            if (hasProfitData && totalGrossProfit !== null) {
                aovNote += ` Gross profit column detected.`;
            } else if (hasCostData) {
                aovNote += ` Cost data detected in CSV.`;
            } else {
                aovNote += ` Profit is not calculated because cost/profit columns are not uploaded.`;
            }
        } else {
            aovNote = "Upload sales data with order IDs and amounts to calculate Average Order Value.";
        }

        // 5. Helpful metric notes for the UI
        const metricsInfo = {
            orders:
                excludedOrdersCount > 0 && eligibleOrdersCount !== null
                    ? `${eligibleOrdersCount.toLocaleString("en-US")} eligible orders (${excludedOrdersCount.toLocaleString("en-US")} ${excludedStatusesLabel || "cancelled/refunded"} excluded from ${totalOrdersAllStatuses.toLocaleString("en-US")} total)`
                    : orderFiles.length > 0
                        ? `Unique orders from ${orderFiles.map((f) => f.fileName).join(", ")}`
                        : "No order_id column found in uploaded files",
            products:
                productFiles.length > 0
                    ? `Unique values from ${productFiles.map((f) => f.fileName).join(", ")}`
                    : "Upload products or order items data to count products",
            customers:
                uniqueCustomerFiles.length > 0
                    ? `Unique customers from ${uniqueCustomerFiles.map((f) => f.fileName).join(", ")}`
                    : generalCustomerFiles.length > 0
                        ? `Unique customer_id across all statuses from ${generalCustomerFiles.map((f) => f.fileName).join(", ")}`
                        : "Upload customers or orders data to count customers",
            salesTrend: salesTrendNote
        };

        const filesSummary = imports.map((file) => ({
            _id: file._id,
            fileName: file.fileName,
            totalRecords: Number(file.totalRecords) || 0,
            storedRecords: file.storedRecords,
            isComplete: file.isComplete,
            detectedType: file.detectedType,
            detectedCurrency: file.detectedCurrency || null,
            headersCount: Array.isArray(file.headers) ? file.headers.length : 0,
            createdAt: file.createdAt
        }));

        return res.status(200).json({
            totalFiles: imports.length,
            totalRecords: totalRecords,
            storedRecords: totalStoredRecords,
            totalOrders: effectiveOrdersCount,
            totalOrdersAllStatuses: totalOrdersAllStatuses,
            eligibleOrdersCount: eligibleOrdersCount,
            totalProducts: totalProducts,
            totalCustomers: totalCustomers,
            totalRevenue: totalRevenue,
            totalGrossProfit: totalGrossProfit,
            hasCostData: hasCostData,
            hasProfitData: hasProfitData,
            averageOrderValue: averageOrderValue,
            aovNote: aovNote,
            currency: currency,
            currencySymbol: currency ? CURRENCY_SYMBOLS[currency] : "",
            currencyNote: currencyNote,
            excludedOrdersCount: excludedOrdersCount,
            excludedRowsCount: excludedRowsCount,
            excludedStatuses: excludedStatusesFound,
            excludedStatusesLabel: excludedStatusesLabel,
            hasPartiallyRefunded: partiallyRefundedOrdersCount > 0,
            partiallyRefundedOrdersCount: partiallyRefundedOrdersCount,
            partialRefundNotice: partiallyRefundedOrdersCount > 0 ? PARTIAL_REFUND_NOTICE : "",
            salesTrend: salesTrend,
            topProducts: topProducts,
            revenueSource: revenueSource,
            revenueNote: revenueNote,
            metricsInfo: metricsInfo,
            incompleteFiles: incompleteFiles,
            files: filesSummary
        });

    } catch (error) {
        console.error("Analytics Error:", error);

        return res.status(500).json({
            message: "Unable to load business analytics."
        });
    }
};

module.exports = {
    getAnalytics
};
