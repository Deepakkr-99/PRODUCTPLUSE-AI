
const jwt = require("jsonwebtoken");
const userModel = require("../models/user.model");

// Check whether user is logged in
const authMiddleware = async (req, res, next) => {
    try {
        // Get token from cookie
        const token = req.cookies.token;

        // Check token exists or not
        if (!token) {
            return res.status(401).json({
                message: "Please login first"
            });
        }

        // Verify token
        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        // Find user in database (never attach password hash to req.user)
        const user = await userModel.findById(decoded.id).select("-password");

        // Check user exists or not
        if (!user) {
            return res.status(401).json({
                message: "User not found"
            });
        }

        // Store user information in request
        req.user = user;

        // Allow next function to run
        next();

    } catch (error) {
        return res.status(401).json({
            message: "Invalid or expired token"
        });
    }
};

module.exports = authMiddleware;
