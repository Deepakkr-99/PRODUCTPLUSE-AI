const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/auth.middleware");
const analyticsController = require("../controllers/analyticsController");

// Get Business Analytics
router.get(
    "/",
    authMiddleware,
    analyticsController.getAnalytics
);

module.exports = router;