
const express = require("express");

const router = express.Router();

const workspaceController = require("../controllers/workspaceController");

const authMiddleware = require("../middleware/auth.middleware");

// Create or Get My Business Workspace
router.post(
    "/",
    authMiddleware,
    workspaceController.createWorkspace
);

// Get My Business Workspace
router.get(
    "/",
    authMiddleware,
    workspaceController.getMyWorkspaces
);

module.exports = router;
