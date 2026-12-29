const crypto = require("crypto");
const mongoose = require("mongoose");
const csv = require("csv-parser");
const { Readable } = require("stream")

const importModel = require("../models/import.model");
const importRecordModel = require("../models/importRecord.model");
const { detectDatasetType, detectCurrencyFromSample } = require("../utils/dataHelpers")
const { clearUserMlCache } = require("./ml.controller")

// Helper to count actual stored records per importId for a user
const getStoredRecordCounts = async (owner) => {
    const counts = await importRecordModel.aggregate([
        { $match: { owner: owner } },
        { $group: { _id: "$importId", count: { $sum: 1 } } }
    ]);

    const countMap = new Map();
    counts.forEach((item) => {
        countMap.set(String(item._id), item.count);
    });

    return countMap;
};

// Helper to remove an import and all of its stored rows for a specific owner
const removeImportByOwner = async (importId, owner) => {
    await importRecordModel.deleteMany({
        importId: importId,
        owner: owner
    });
    await importModel.findOneAndDelete({
        _id: importId,
        owner: owner
    });
};

// Upload CSV
const importCSV = async (req, res) => {
    let createdImport = null;

    try {
        if (!req.file) {
            return res.status(400).json({
                message: "Please select a CSV file."
            });
        }

        // Reject binary or corrupt files masquerading as CSV
        if (req.file.buffer.includes(0)) {
            return res.status(400).json({
                message: "Uploaded file appears to be binary or corrupt. Please upload a valid UTF-8 CSV file."
            });
        }

        // Compute content hash so duplicate detection is reliable even if the file is renamed
        const fileHash = crypto
            .createHash("sha256")
            .update(req.file.buffer)
            .digest("hex");

        const rows = [];
        let parsedHeaders = [];

        await new Promise((resolve, reject) => {
            Readable.from([req.file.buffer])
                .pipe(
                    csv({
                        mapHeaders: ({ header }) =>
                            header.replace(/^\uFEFF/, "").trim()
                    })
                )
                .on("headers", (headerList) => {
                    parsedHeaders = Array.isArray(headerList) ? headerList : [];
                })
                .on("data", (row) => rows.push(row))
                .on("end", resolve)
                .on("error", reject);
        });

        const headers = parsedHeaders.length > 0
            ? parsedHeaders
            : (rows.length > 0 ? Object.keys(rows[0]) : []);

        if (headers.length === 0) {
            return res.status(400).json({
                message: "CSV file does not contain a valid header row."
            });
        }

        if (headers.some((header) => !header)) {
            return res.status(400).json({
                message: "CSV contains empty column names."
            });
        }

        const uniqueHeaders = [...new Set(headers)];

        if (uniqueHeaders.length !== headers.length) {
            return res.status(400).json({
                message: "CSV contains duplicate column names."
            });
        }

        if (rows.length === 0) {
            return res.status(400).json({
                message: "CSV file does not contain any records."
            });
        }

        const validRows = rows.filter((row) =>
            Object.values(row).some(
                (value) => value !== undefined && value !== null && String(value).trim() !== ""
            )
        );

        if (validRows.length === 0) {
            return res.status(400).json({
                message: "CSV does not contain valid records."
            });
        }

        // Check for duplicate by content hash first, then fall back to legacy fileName + fileSize check
        const existingImport = await importModel.findOne({
            owner: req.user._id,
            $or: [
                { fileHash: fileHash },
                {
                    fileHash: null,
                    fileName: req.file.originalname,
                    fileSize: req.file.size
                }
            ]
        });

        if (existingImport) {
            const existingCount = await importRecordModel.countDocuments({
                owner: req.user._id,
                importId: existingImport._id
            });

            if (existingCount >= existingImport.totalRecords && existingImport.totalRecords > 0) {
                return res.status(409).json({
                    message: `"${req.file.originalname}" matches an already uploaded dataset ("${existingImport.fileName}") with all ${existingCount.toLocaleString("en-US")} records.`
                });
            }

            // Previous upload was partial — clean it up before importing fresh copy
            await removeImportByOwner(existingImport._id, req.user._id);
        }

        const detectedType = detectDatasetType(headers);
        const detectedCurrency = detectCurrencyFromSample(headers, validRows);

        // Save file metadata first so every record gets its own importId
        createdImport = await importModel.create({
            fileName: req.file.originalname,
            fileSize: req.file.size,
            totalRecords: validRows.length,
            headers: headers,
            fileHash: fileHash,
            detectedType: detectedType,
            detectedCurrency: detectedCurrency,
            owner: req.user._id
        });

        // Insert records in batches so large CSV files finish faster
        const batchSize = 2000;

        for (let i = 0; i < validRows.length; i += batchSize) {
            const batch = validRows.slice(i, i + batchSize);

            const records = batch.map((row) => ({
                importId: createdImport._id,
                owner: req.user._id,
                data: row
            }));

            await importRecordModel.insertMany(records);
        }

        // Clear cached ML results for this user because new data was uploaded
        clearUserMlCache(req.user._id);

        return res.status(201).json({
            message: "CSV data imported successfully!",
            importId: createdImport._id,
            fileName: req.file.originalname,
            totalRecords: validRows.length,
            totalColumns: headers.length,
            detectedType: detectedType,
            detectedCurrency: detectedCurrency
        });

    } catch (error) {
        console.error("CSV Import Error:", error);

        // Clean up partial import data if upload failed halfway through
        if (createdImport) {
            try {
                await removeImportByOwner(createdImport._id, req.user._id);
            } catch (cleanupError) {
                console.error("Cleanup Error after failed import:", cleanupError);
            }
        }

        return res.status(500).json({
            message: "Unable to import CSV data. Please try again."
        });
    }
};


// Get Seller's Uploaded Files
const getMyImports = async (req, res) => {
    try {
        const imports = await importModel
            .find({
                owner: req.user._id
            })
            .select("fileName fileSize totalRecords headers detectedType detectedCurrency createdAt")
            .sort({ createdAt: -1 })
            .lean();

        const storedCountMap = await getStoredRecordCounts(req.user._id);

        const importsWithStatus = imports.map((item) => {
            const storedRecords = storedCountMap.get(String(item._id)) || 0;

            return {
                ...item,
                storedRecords: storedRecords,
                detectedType: item.detectedType || detectDatasetType(item.headers),
                detectedCurrency: item.detectedCurrency || null,
                isComplete: storedRecords >= (Number(item.totalRecords) || 0)
            };
        });

        return res.status(200).json({
            message: "Uploaded files fetched successfully.",
            totalImports: importsWithStatus.length,
            imports: importsWithStatus
        });

    } catch (error) {
        console.error("Get Imports Error:", error);

        return res.status(500).json({
            message: "Unable to fetch uploaded files."
        });
    }
};


// Delete one of the logged-in seller's uploaded datasets
const deleteImport = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid dataset ID."
            });
        }

        const targetImport = await importModel.findOne({
            _id: id,
            owner: req.user._id
        });

        if (!targetImport) {
            return res.status(404).json({
                message: "Dataset not found."
            });
        }

        const deletedRecords = await importRecordModel.deleteMany({
            importId: targetImport._id,
            owner: req.user._id
        });

        await importModel.findOneAndDelete({
            _id: targetImport._id,
            owner: req.user._id
        });

        // Clear cached ML results for this user because a dataset was deleted
        clearUserMlCache(req.user._id);

        return res.status(200).json({
            message: `"${targetImport.fileName}" deleted successfully.`,
            deletedRecords: deletedRecords.deletedCount || 0
        });

    } catch (error) {
        console.error("Delete Import Error:", error);

        return res.status(500).json({
            message: "Unable to delete dataset. Please try again."
        });
    }
};


module.exports = {
    importCSV,
    getMyImports,
    deleteImport
};
