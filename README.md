# ProductPulse AI
### Seller-Focused E-Commerce Business Intelligence Platform

ProductPulse AI is a web-based business intelligence platform designed to help e-commerce sellers understand their business performance through data analytics and machine learning.

Sellers can upload their own CSV datasets and explore important business insights, including revenue, orders, customer behavior, sales trends, demand forecasts, and product purchasing patterns.

The main goal of this project is to make e-commerce data easier to understand and help sellers make better business decisions.

## Key Features

- **Business Analytics:** Track revenue, orders, products, customers, average order value, and sales trends.
- **Demand Forecasting:** Analyze historical sales data and estimate future demand.
- **Customer Segmentation:** Group customers based on purchasing behavior using RFM analysis and K-Means clustering.
- **AI Recommendations:** Analyze products purchased together using association analysis.
- **CSV Data Upload:** Upload and process seller-specific e-commerce datasets.
- **User Authentication:** Secure registration and login using JWT authentication.
- **Business Workspace:** Manage business data through a separate seller workspace.
- **Data Isolation:** Keep each seller's business information separate.

## Technology Stack

| Part | Technologies |
|---|---|
| Frontend | React, Vite, Tailwind CSS, Axios, React Router |
| Backend | Node.js, Express.js |
| Database | MongoDB Atlas, Mongoose |
| Authentication | JWT, bcryptjs, HTTP-only Cookies |
| Machine Learning | Python, FastAPI, Pandas, NumPy, Scikit-learn |
| Model Support | Joblib |

## Project Architecture

The application is divided into three main services:

**1. Frontend**
- Built with React and Vite.
- Provides the seller dashboard and user interface.
- Handles CSV uploads and displays analytics and ML results.

**2. Backend**
- Built with Node.js and Express.js.
- Handles authentication, workspaces, CSV processing, and database operations.
- Connects the frontend with the Python ML service.

**3. Machine Learning Service**
- Built with Python and FastAPI.
- Processes uploaded business data.
- Performs demand forecasting, customer segmentation, and product recommendation analysis.

### Application Workflow

1. Seller registers or logs in.
2. Seller uploads a business CSV dataset.
3. Backend validates and stores the data in MongoDB.
4. Analytics services calculate business metrics.
5. Required data is sent to the ML service.
6. Machine learning services perform the analysis.
7. Results are displayed on the dashboard.

## Project Folder Structure

```text
PRODUCTPLUSE-AI/
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── .env.example
│   ├── package.json
│   └── vite.config.js
│
├── backend/
│   ├── config/
│   ├── controllers/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── services/
│   ├── server.js
│   ├── .env.example
│   └── package.json
│
├── ml-service/
│   ├── models/
│   ├── services/
│   ├── tests/
│   ├── main.py
│   └── requirements.txt
│
├── .gitignore
└── README.md
```

## Installation and Setup

### Requirements

- Node.js and npm
- Python 3.11
- MongoDB Atlas account
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/Deepakkr-99/PRODUCTPLUSE-AI.git
cd PRODUCTPLUSE-AI
```

### 2. Configure Environment Variables

Create `.env` files using the provided `.env.example` files.

Backend environment:

```env
PORT=5000
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=your_secret_key
CLIENT_URL=http://localhost:5173
ML_SERVICE_URL=http://127.0.0.1:8000
```

Frontend environment:

```env
VITE_API_URL=http://localhost:5000
```

Use your own database connection and secret values. Do not commit `.env` files to GitHub.

### 3. Start the ML Service

Open the first terminal:

```bash
cd ml-service
.\venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

### 4. Start the Backend

Open the second terminal:

```bash
cd backend
npm install
npm run dev
```

### 5. Start the Frontend

Open the third terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the application:

`http://localhost:5173`

## Main Dashboard Modules

| Module | Description |
|---|---|
| Business Analytics | Displays important business performance metrics and sales trends. |
| Demand Forecasting | Estimates future sales using historical data. |
| Customer Segmentation | Groups customers based on their purchasing patterns. |
| AI Recommendations | Identifies products frequently purchased together. |

## CSV Data Processing

ProductPulse AI supports seller-uploaded CSV datasets.

The system identifies available business information such as:

- Order IDs
- Customer IDs
- Product IDs
- Order dates
- Sales amounts
- Quantities
- Order status
- Currency information

The available analytics depend on the columns and quality of the uploaded dataset. Compatible multi-file datasets can also be processed using available IDs to connect related records.

## Machine Learning Approach

- **Demand Forecasting:** Uses historical sales patterns to estimate future demand and evaluate forecast errors.
- **Customer Segmentation:** Uses Recency, Frequency, and Monetary values with K-Means clustering.
- **AI Recommendations:** Uses Support, Confidence, and Lift to analyze product combinations.

The system also includes preserved legacy Olist model files and the original training notebook. Current seller-facing analytics and ML features are designed to work with uploaded business datasets.

## Security

- JWT-based authentication.
- Password hashing with bcryptjs.
- HTTP-only authentication cookies.
- Protected API routes.
- Seller-specific data access.
- CSV validation and duplicate upload checks.
- Environment variables for sensitive configuration.

## Testing

Frontend checks:

```bash
cd frontend
npm run lint
npm run build
```

Backend and ML service tests are available in their respective project folders.

## Future Improvements

- More forecasting and evaluation methods.
- Advanced inventory analytics.
- Detailed business reports.
- Additional data visualization.
- Improved production deployment and monitoring.

---

**ProductPulse AI — Turning E-Commerce Data into Business Insights.**