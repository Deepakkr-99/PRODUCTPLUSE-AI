const axios = require("axios");

const ML_URL = (process.env.ML_SERVICE_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

const mlClient = axios.create({
    baseURL: ML_URL,
    timeout: 20000
});

const getHealth = async () => {
    const response = await mlClient.get("/health", { timeout: 3000 });
    return response.data;
};

// Seller-specific ML endpoints (POST with seller-scoped aggregated data)
const predictSegmentation = async (payload) => {
    const response = await mlClient.post("/predict/segmentation", payload);
    return response.data;
};

const predictDemand = async (payload) => {
    const response = await mlClient.post("/predict/demand", payload);
    return response.data;
};

const predictRecommendations = async (payload) => {
    const response = await mlClient.post("/predict/recommendations", payload);
    return response.data;
};

module.exports = {
    ML_URL,
    getHealth,
    predictSegmentation,
    predictDemand,
    predictRecommendations
};
