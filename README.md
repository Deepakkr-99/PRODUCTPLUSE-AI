# ProductPulse AI

### Seller-Focused E-Commerce Business Intelligence SaaS Platform

ProductPulse AI helps e-commerce sellers upload their own CSV datasets and automatically analyze revenue, orders, sales trends, demand forecasts, customer segments, and product recommendations — isolated strictly per seller account.

---

## Architecture

| Service | Tech Stack | Default Port |
| :--- | :--- | :--- |
| Frontend | React 19, Vite, Tailwind CSS v4, Axios | `5173` |
| Backend API | Node.js, Express 5, MongoDB Atlas (Mongoose 9), JWT (`httpOnly` cookies), `bcryptjs` | `5000` |
| ML Service | Python 3.11, FastAPI, Uvicorn, Pandas, NumPy, Scikit-learn | `8000` |

---

## Environment Setup

Copy the example files before running locally:

1. `backend/.env.example` → `backend/.env`
   - `PORT=5000`
   - `NODE_ENV=development`
   - `MONGO_URI=<your MongoDB Atlas connection string>`
   - `JWT_SECRET=<long random secret>`
   - `CLIENT_URL=http://localhost:5173`
   - `ML_SERVICE_URL=http://127.0.0.1:8000`
   - `CUSTOM_DNS=false` (set to `true` only if your local network needs Google DNS for MongoDB SRV lookup)
2. `frontend/.env.example` → `frontend/.env`
   - `VITE_API_URL=http://localhost:5000`

Never commit `.env` files, passwords, JWT secrets, or raw datasets.

---

## How to Run Locally (3 Terminals)

### 1. Python ML Service (Port 8000)

```powershell
cd ml-service
.\venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

Verify: `http://127.0.0.1:8000/health`

### 2. Node.js Backend API (Port 5000)

```powershell
cd backend
npm install
npm run dev
```

Verify: `http://localhost:5000/api/health` (reports MongoDB + ML service status)

### 3. React Frontend (Port 5173)

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` (Public Home Page → Register / Login → Seller Dashboard).

---

## API Reference

### Backend (`http://localhost:5000`)

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Reports backend, MongoDB, and ML service status |
| `POST` | `/api/auth/register` | Public | Register seller account (`name`, `email`, `password`) |
| `POST` | `/api/auth/login` | Public | Authenticate seller & set `httpOnly` JWT cookie |
| `POST` | `/api/auth/logout` | Public | Clear authentication cookie |
| `GET` | `/api/auth/me` | JWT Cookie | Fetch logged-in seller profile |
| `GET` / `POST` | `/api/workspaces` | JWT Cookie | Get or auto-create `"My Business"` workspace |
| `POST` | `/api/imports/csv` | JWT Cookie | Validate & import CSV (max 50 MB, SHA-256 duplicate check) |
| `GET` | `/api/imports` | JWT Cookie | List seller's uploaded CSV files & completion status |
| `DELETE` | `/api/imports/:id` | JWT Cookie | Delete a seller's uploaded dataset & its rows |
| `GET` | `/api/analytics` | JWT Cookie | Revenue, orders, products, customers, AOV, monthly trend, top 5 products |
| `GET` | `/api/ml/segmentation` | JWT Cookie | Seller-specific RFM customer segmentation (via FastAPI) |
| `GET` | `/api/ml/demand?horizon=3` | JWT Cookie | Seller-specific store & product demand forecast (1–3 months) |
| `GET` | `/api/ml/recommendations` | JWT Cookie | Seller-specific top products, bundle pairs, and suggestions |

### ML Service (`http://127.0.0.1:8000`)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Service status & count of preserved legacy `.pkl` files |
| `POST` | `/segmentation` (alias `/predict/segmentation`) | Dynamic RFM K-Means / rule-based segmentation on seller payload |
| `POST` | `/demand` (alias `/predict/demand`) | Chronologically validated forecast (`MAE`, `WAPE`, `MAPE`) on seller payload |
| `POST` | `/recommendations` (alias `/predict/recommendations`) | Market-basket co-purchase rules (`support`, `confidence`, `lift`) on seller payload |

---

## CSV Upload Format Guide

All datasets are uploaded from the single central **Upload Business Data** page (`/upload-data`).

You may upload either:
- **Single-file sales CSV** (e.g., `order_id`, `order_date`, `customer_id` / `customer_unique_id`, `product_id` / `product_name`, `quantity`, `total_amount` / `revenue` / `price`).
- **Multi-file e-commerce CSVs** (e.g., separate `orders`, `order_items`, `customers`, `products`, and `payments` CSVs). Files are classified automatically by headers (`detectedType`) and joined safely by matching IDs without mixing catalog rows into sales counts.

### Supported Flexible Column Names

- **Orders:** `order_id`, `order_number`, `transaction_id`, `invoice_no`
- **Customers:** `customer_unique_id`, `customer_email`, `email`, `customer_id`, `buyer_id`
- **Products:** `product_id`, `sku`, `product_code`, `product_name`, `item_name`, `product`
- **Dates:** `order_date`, `purchase_date`, `order_purchase_timestamp`, `sale_date`, `invoice_date`, `date`, `created_at`
- **Amounts:** `revenue`, `sales_amount`, `total_amount`, `total_price`, `order_value`, `amount`, `sales`, `price`, `payment_value`
- **Quantity:** `quantity`, `qty`, `product_quantity`, `units_sold`
- **Status (optional):** `order_status`, `status` (excludes `canceled`, `cancelled`, `unavailable`, `refunded`, `returned`)
- **Currency (optional):** `currency`, `currency_code`

### Automatic Currency Detection

Detects **`INR` (`₹`)**, **`USD` (`$`)**, **`BRL` (`R$`)**, and **`EUR` (`€`)** only when reliable evidence exists (uniform currency column, explicit header tag like `Revenue (USD)`, or unambiguous symbols). If missing or mixed, values display cleanly without guessing.

---

## Legacy Model Artifacts

The 6 original Olist `.pkl` artifacts in `ml-service/models/` and `ml-service/ProductPulse_AI_Training.ipynb` are preserved untouched as archived baselines:

- `customer_segmentation.pkl` / `customer_scaler.pkl` / `customer_data.pkl`
- `demand_forecasting.pkl` / `demand_data.pkl`
- `product_recommendations.pkl`

Because these artifacts were trained on static Olist data (`scikit-learn 1.3.2` vs runtime `1.9.1`, `R² = 0.000445` on demand forecasting, and `frequency = 1` for all rows due to grouping by `customer_id` instead of `customer_unique_id`), seller-facing APIs **do not** serve static Olist predictions. All BI modules run exclusively on the logged-in seller's uploaded CSV data.

---

## Known Limitations

- **Profit is not calculated** unless actual cost/COGS columns are added in a future release.
- **Inventory restock quantities are not invented** because no stock-on-hand dataset is required.
- **Product-level demand forecasting** requires at least **4 active sales months** per product; store-level forecasting requires at least **3 months** (with `MAE`/`WAPE` validation shown when 6+ months exist).
- **Large CSV uploads** use Multer `memoryStorage` (50 MB cap); high-concurrency production deployments should switch to disk/stream uploads.
- **Live end-to-end DB/browser verification** requires your local MongoDB Atlas credentials (`backend/.env`) and all 3 services running outside the sandbox.

---

## Frontend Production Build

```powershell
cd frontend
npm run lint
npm run build
```

Output is generated in `frontend/dist/`.
