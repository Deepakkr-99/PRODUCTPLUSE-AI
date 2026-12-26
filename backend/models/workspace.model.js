
const mongoose = require("mongoose");

const workspaceSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            default: "My Business"
        },

        owner: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "user",
            required: true
        },

        type: {
            type: String,
            enum: ["business"],
            default: "business",
            required: true
        }
    },
    {
        timestamps: true
    }
);

const workspaceModel = mongoose.model(
    "workspace",
    workspaceSchema
);

module.exports = workspaceModel;
