require("dotenv").config();

const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const mongoose = require("mongoose");

const connectDB = require("./config/db");
const { securityHeaders, createRateLimiter } = require("./middleware/security.middleware");
const mlService = require("./services/ml.service");

const authRoutes = require("./routes/auth.routes");
const workspaceRoutes = require("./routes/workspace.routes");
const importRoutes = require("./routes/import.routes");
const analyticsRoutes = require("./routes/analytics.routes");
const mlRoutes = require("./routes/ml.routes");

const app = express();

const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

app.use(securityHeaders);

app.use(cors({
    origin: (origin, callback) => {
        // Allow same-origin / non-browser tools (no Origin header) and configured client origins
        if (!origin || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }
        return callback(new Error("Origin not allowed by CORS."));
    },
    credentials: true
}));

app.use(express.json({ limit: "2mb" }));
app.use(cookieParser());

// Basic rate limiting for auth and CSV import routes
const authLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 60,
    message: "Too many authentication attempts. Please wait a few minutes and try again."
});

const uploadLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 30,
    message: "Too many upload requests. Please wait a few minutes and try again."
});

app.get("/", (req, res) => {
    res.send("ProductPulse AI Backend is Running!");
});

// Health endpoint reporting DB and ML service status (no secrets exposed)
app.get("/api/health", async (req, res) => {
    const dbReady = mongoose.connection.readyState === 1;
    let mlStatus = "offline";

    try {
        const mlHealth = await mlService.getHealth();
        mlStatus = mlHealth?.status || "online";
    } catch {
        mlStatus = "offline";
    }

    return res.status(dbReady ? 200 : 503).json({
        status: dbReady ? "ok" : "degraded",
        database: dbReady ? "connected" : "disconnected",
        mlService: mlStatus
    });
});

// Auth Routes
app.use("/api/auth", authLimiter, authRoutes);

// Workspace Routes
app.use("/api/workspaces", workspaceRoutes);

// Import Routes
app.use("/api/imports", uploadLimiter, importRoutes);

// Analytics Routes
app.use("/api/analytics", analyticsRoutes);

// ML Routes
app.use("/api/ml", mlRoutes);

// 404 handler for unknown API routes
app.use("/api", (req, res) => {
    res.status(404).json({
        message: "API endpoint not found."
    });
});

// Global JSON error handler
app.use((err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    if (err.type === "entity.parse.failed") {
        return res.status(400).json({
            message: "Invalid JSON request body."
        });
    }

    if (err.message === "Origin not allowed by CORS.") {
        return res.status(403).json({
            message: "Access denied from this origin."
        });
    }

    console.error("Unhandled Server Error:", err);
    return res.status(500).json({
        message: "Internal server error."
    });
});

const PORT = process.env.PORT || 5000;

const startServer = async () => {
    await connectDB();

    app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
};

startServer();
