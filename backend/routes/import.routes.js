const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/auth.middleware");
const upload = require("../middleware/upload.middleware");
const importController = require("../controllers/importController");

// Handle Multer upload errors with a clear JSON response
const handleCSVUpload = (req, res, next) => {
    upload.single("file")(req, res, (err) => {
        if (err) {
            if (err.code === "LIMIT_FILE_SIZE") {
                return res.status(400).json({
                    message: "File is too large. Maximum allowed size is 50 MB."
                });
            }

            return res.status(400).json({
                message: err.message || "Invalid file upload."
            });
        }

        next();
    });
};

// CSV Import Route
router.post(
    "/csv",
    authMiddleware,
    handleCSVUpload,
    importController.importCSV
);

// Get Seller's Uploaded Files
router.get(
    "/",
    authMiddleware,
    importController.getMyImports
);

// Delete Seller's Uploaded Dataset
router.delete(
    "/:id",
    authMiddleware,
    importController.deleteImport
);

module.exports = router;
