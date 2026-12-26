const mongoose = require("mongoose");

const importSchema = new mongoose.Schema(
    {
        fileName: {
            type: String,
            required: true
        },

        fileSize: {
            type: Number,
            required: true
        },

        totalRecords: {
            type: Number,
            default: 0
        },

        headers: {
            type: [String],
            default: []
        },

        fileHash: {
            type: String,
            default: null
        },

        detectedType: {
            type: String,
            enum: ["orders", "order_items", "customers", "products", "payments", "sales", "other"],
            default: "other"
        },

        detectedCurrency: {
            type: String,
            enum: ["INR", "USD", "BRL", "EUR", null],
            default: null
        },

        owner: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "user",
            required: true
        }
    },
    {
        timestamps: true
    }
);

importSchema.index({ owner: 1, fileHash: 1 });

const importModel = mongoose.model("import", importSchema);

module.exports = importModel;