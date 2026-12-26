const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
    EXCLUDED_STATUSES,
    PARTIAL_REFUND_NOTICE,
    isCanceledStatus,
    isPartiallyRefundedStatus,
    getIsCanceledExpr,
    getIsPartiallyRefundedExpr,
    detectCurrencyFromSample,
    detectDatasetType,
    parseNumericValue
} = require("../utils/dataHelpers");

const importModel = require("../models/import.model");
const importRecordModel = require("../models/importRecord.model");
const { getMyImports, deleteImport } = require("../controllers/importController");
const { getAnalytics } = require("../controllers/analyticsController");

const makeRes = () => {
    const res = {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        }
    };
    return res;
};

test("1. Order status filtering excludes cancelled and fully refunded orders", () => {
    assert.equal(isCanceledStatus("cancelled"), true);
    assert.equal(isCanceledStatus("canceled"), true);
    assert.equal(isCanceledStatus("refunded"), true);
    assert.equal(isCanceledStatus("fully_refunded"), true);
    assert.equal(isCanceledStatus("fully refunded"), true);
    assert.equal(isCanceledStatus("returned"), true);
    assert.equal(isCanceledStatus("unavailable"), true);

    assert.equal(isCanceledStatus("delivered"), false);
    assert.equal(isCanceledStatus("completed"), false);
    assert.equal(isCanceledStatus("partially_refunded"), false);

    assert.ok(EXCLUDED_STATUSES.includes("cancelled"));
    assert.ok(EXCLUDED_STATUSES.includes("fully_refunded"));

    const expr = getIsCanceledExpr("order_status");
    assert.deepEqual(expr.$in[1], EXCLUDED_STATUSES);
});

test("2. Partial refund calculation keeps full line_total and dashboard shows exact notice", () => {
    assert.equal(isPartiallyRefundedStatus("partially_refunded"), true);
    assert.equal(isPartiallyRefundedStatus("partially refunded"), true);
    assert.equal(isPartiallyRefundedStatus("partial_refund"), true);
    assert.equal(isPartiallyRefundedStatus("fully_refunded"), false);
    assert.equal(isCanceledStatus("partially_refunded"), false);

    // Simulated sales rows: cancelled & fully_refunded excluded; partially_refunded counted at full line_total
    const rows = [
        { order_id: "O1", order_status: "delivered", line_total: "100.00" },
        { order_id: "O2", order_status: "partially_refunded", line_total: "50.00" },
        { order_id: "O3", order_status: "cancelled", line_total: "80.00" },
        { order_id: "O4", order_status: "fully_refunded", line_total: "40.00" }
    ];

    const eligibleRows = rows.filter((r) => !isCanceledStatus(r.order_status));
    const revenue = eligibleRows.reduce((sum, r) => sum + parseNumericValue(r.line_total), 0);
    const partialCount = eligibleRows.filter((r) => isPartiallyRefundedStatus(r.order_status)).length;

    assert.equal(eligibleRows.length, 2);
    assert.equal(revenue, 150);
    assert.equal(partialCount, 1);

    const expr = getIsPartiallyRefundedExpr("order_status");
    assert.ok(expr.$in[1].includes("partially_refunded"));

    // Verify exact required notice wording exists in both backend helper and frontend Dashboard
    const expectedNotice =
        "Partially refunded orders are counted at full line_total because the CSV does not contain the actual refund amount.";
    assert.equal(PARTIAL_REFUND_NOTICE, expectedNotice);

    const dashboardPath = path.join(__dirname, "..", "..", "frontend", "src", "pages", "Dashboard.jsx");
    const dashboardSource = fs.readFileSync(dashboardPath, "utf8");
    assert.ok(dashboardSource.includes(expectedNotice));
});

test("3. Dataset classification & currency detection do not guess", () => {
    const headers = ["order_id", "order_date", "product_id", "line_total", "order_status"];
    assert.equal(detectDatasetType(headers), "sales");
    assert.equal(
        detectCurrencyFromSample(headers, [{ line_total: "123.45" }]),
        null
    );
    assert.equal(
        detectCurrencyFromSample([...headers, "currency"], [{ line_total: "123.45", currency: "INR" }]),
        "INR"
    );
});

test("4. Seller data isolation: analytics, list, and delete queries always filter by owner ID", async () => {
    const sellerA = "507f1f77bcf86cd799439011";
    const capturedQueries = [];

    const origImportFind = importModel.find;
    const origImportFindOne = importModel.findOne;
    const origImportDelete = importModel.findOneAndDelete;
    const origRecordAgg = importRecordModel.aggregate;
    const origRecordDelete = importRecordModel.deleteMany;

    try {
        importModel.find = (query) => {
            capturedQueries.push({ op: "import.find", query });
            return {
                select() { return this; },
                sort() { return this; },
                async lean() { return []; }
            };
        };
        importRecordModel.aggregate = async (pipeline) => {
            capturedQueries.push({ op: "record.aggregate", match: pipeline[0]?.$match });
            return [];
        };
        importModel.findOne = async (query) => {
            capturedQueries.push({ op: "import.findOne", query });
            return null;
        };
        importModel.findOneAndDelete = async (query) => {
            capturedQueries.push({ op: "import.findOneAndDelete", query });
            return null;
        };
        importRecordModel.deleteMany = async (query) => {
            capturedQueries.push({ op: "record.deleteMany", query });
            return { deletedCount: 0 };
        };

        // getAnalytics
        const res1 = makeRes();
        await getAnalytics({ user: { _id: sellerA } }, res1);
        assert.equal(res1.statusCode, 200);
        assert.equal(res1.body.hasPartiallyRefunded, false);
        assert.equal(res1.body.partialRefundNotice, "");

        // getMyImports
        const res2 = makeRes();
        await getMyImports({ user: { _id: sellerA } }, res2);
        assert.equal(res2.statusCode, 200);

        // deleteImport for another seller's ID must filter by owner and return 404 when not owned
        const res3 = makeRes();
        await deleteImport({ user: { _id: sellerA }, params: { id: "507f1f77bcf86cd799439022" } }, res3);
        assert.equal(res3.statusCode, 404);

        // Verify every captured query explicitly included sellerA as owner
        assert.ok(capturedQueries.length >= 3);
        for (const entry of capturedQueries) {
            const ownerVal = entry.query ? entry.query.owner : entry.match?.owner;
            assert.equal(ownerVal, sellerA, `Missing owner isolation on ${entry.op}`);
        }
    } finally {
        importModel.find = origImportFind;
        importModel.findOne = origImportFindOne;
        importModel.findOneAndDelete = origImportDelete;
        importRecordModel.aggregate = origRecordAgg;
        importRecordModel.deleteMany = origRecordDelete;
    }
});
