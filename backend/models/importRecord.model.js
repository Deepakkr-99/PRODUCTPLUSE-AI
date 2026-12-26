const mongoose = require("mongoose");

const importRecordSchema = new mongoose.Schema(
    {
        importId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "import",
            required: true
        },

        owner: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "user",
            required: true
        },

        data: {
            type: mongoose.Schema.Types.Mixed,
            required: true
        }
    },
    {
        timestamps: true
    }
);

// Speed up queries that filter records by user and dataset
importRecordSchema.index({ owner: 1, importId: 1 });

const importRecordModel = mongoose.model(
    "importRecord",
    importRecordSchema
);

module.exports = importRecordModel;