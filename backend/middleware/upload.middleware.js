const multer = require("multer");

const storage = multer.memoryStorage();

const ALLOWED_MIME_TYPES = [
    "text/csv",
    "application/csv",
    "application/vnd.ms-excel",
    "text/plain"
];

const upload = multer({
    storage: storage,

    limits: {
        fileSize: 50 * 1024 * 1024
    },

    fileFilter: (req, file, cb) => {
        const hasCsvExtension = String(file.originalname || "").toLowerCase().endsWith(".csv");
        const mime = String(file.mimetype || "").toLowerCase();
        const hasValidMime = !mime || ALLOWED_MIME_TYPES.includes(mime);

        if (hasCsvExtension && hasValidMime) {
            cb(null, true);
        } else {
            cb(new Error("Only CSV files are allowed."));
        }
    }
});

module.exports = upload;
