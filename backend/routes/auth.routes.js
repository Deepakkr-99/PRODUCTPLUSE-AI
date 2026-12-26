
const express = require("express");

const authController = require("../controllers/authController");
const authMiddleware = require("../middleware/auth.middleware");

const router = express.Router();

// Register API
router.post("/register", authController.registerUser);

// Login API
router.post("/login", authController.loginUser);

// Logout API
router.post("/logout", authController.logoutUser);

// Get logged-in user API
router.get("/me", authMiddleware, authController.getMe);

module.exports = router;
