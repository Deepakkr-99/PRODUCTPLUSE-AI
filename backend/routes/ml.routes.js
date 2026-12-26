const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/auth.middleware");
const mlController = require("../controllers/ml.controller");

// All ML routes require login
router.use(authMiddleware);

router.get("/segmentation", mlController.segmentation);
router.get("/demand", mlController.demand);
router.get("/recommendations", mlController.recommendations);

module.exports = router;