const mongoose = require("mongoose");
const dns = require("dns");

// Optional: only override DNS if explicitly requested via env var
if (process.env.CUSTOM_DNS === "true") {
    dns.setServers(["8.8.8.8", "8.8.4.4"]);
}

const connectDB = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log("DATABASE IS CONNECTED");
    } catch (error) {
        console.error("Database connection error:", error.message);
        process.exit(1);
    }
};

module.exports = connectDB;