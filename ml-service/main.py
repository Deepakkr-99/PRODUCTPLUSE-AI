import os
from typing import List, Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from services.segmentation_service import run_customer_segmentation
from services.forecasting_service import run_demand_forecast
from services.recommendation_service import run_product_recommendations

app = FastAPI(title="ProductPulse AI ML Service")

allowed_origins = [
    origin.strip()
    for origin in os.getenv("BACKEND_URL", "http://localhost:5000,http://127.0.0.1:5000").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_DIR = os.path.join(BASE_DIR, "models")
LEGACY_MODEL_FILES = [
    "customer_segmentation.pkl",
    "customer_scaler.pkl",
    "demand_forecasting.pkl",
    "customer_data.pkl",
    "demand_data.pkl",
    "product_recommendations.pkl",
]


class CustomerRFMItem(BaseModel):
    customerId: str
    recencyDays: Optional[float] = None
    frequency: float = Field(ge=0)
    monetary: float = Field(ge=0)


class SegmentationRequest(BaseModel):
    customers: List[CustomerRFMItem]
    referenceDate: Optional[str] = None


class MonthlyPoint(BaseModel):
    monthKey: str
    revenue: float = 0.0
    orders: float = 0.0
    units: float = 0.0


class ProductHistoryPoint(BaseModel):
    monthKey: str
    units: float = 0.0
    revenue: float = 0.0


class ProductHistory(BaseModel):
    productId: str
    productName: Optional[str] = None
    category: Optional[str] = None
    history: List[ProductHistoryPoint]


class DemandRequest(BaseModel):
    monthlyTotals: List[MonthlyPoint]
    productHistories: Optional[List[ProductHistory]] = None
    horizon: int = Field(default=3, ge=1, le=3)


class TopProductItem(BaseModel):
    product: str
    productName: Optional[str] = None
    category: Optional[str] = None
    orders: int = 0
    salesRecords: int = 0
    quantity: float = 0.0
    revenue: float = 0.0


class PairCountItem(BaseModel):
    productA: str
    productB: str
    count: int = Field(ge=0)


class RecommendationsRequest(BaseModel):
    topProducts: List[TopProductItem] = []
    orderBaskets: List[List[str]] = []
    pairCounts: Optional[List[PairCountItem]] = None
    itemOrderCounts: Optional[dict] = None
    totalOrders: int = 0
    multiItemOrders: Optional[int] = None
    lowActivityCount: int = 0
    totalProducts: int = 0
    productNames: Optional[dict] = None
    productCategories: Optional[dict] = None


@app.get("/")
def home():
    return {"message": "ProductPulse AI ML Service is Running!"}


@app.get("/health")
def health():
    # Legacy .pkl files remain preserved untouched on disk, but are not served to sellers.
    preserved_count = sum(
        1 for fname in LEGACY_MODEL_FILES if os.path.exists(os.path.join(MODEL_DIR, fname))
    )
    return {
        "status": "online",
        "mode": "seller_specific",
        "legacyModelsPreserved": preserved_count,
    }


@app.post("/segmentation")
@app.post("/predict/segmentation")
def predict_segmentation(payload: SegmentationRequest):
    customers = [item.model_dump() for item in payload.customers]
    return run_customer_segmentation(customers, reference_date=payload.referenceDate)


@app.post("/demand")
@app.post("/predict/demand")
def predict_demand(payload: DemandRequest):
    monthly_totals = [item.model_dump() for item in payload.monthlyTotals]
    product_histories = (
        [item.model_dump() for item in payload.productHistories]
        if payload.productHistories
        else []
    )
    return run_demand_forecast(
        monthly_totals=monthly_totals,
        product_histories=product_histories,
        horizon=payload.horizon,
    )


@app.post("/recommendations")
@app.post("/predict/recommendations")
def predict_recommendations(payload: RecommendationsRequest):
    top_products = [item.model_dump() for item in payload.topProducts]
    pair_counts = (
        [item.model_dump() for item in payload.pairCounts]
        if payload.pairCounts is not None
        else None
    )
    return run_product_recommendations(
        top_products=top_products,
        order_baskets=payload.orderBaskets,
        total_orders=payload.totalOrders,
        low_activity_count=payload.lowActivityCount,
        total_products=payload.totalProducts,
        product_names=payload.productNames or {},
        product_categories=payload.productCategories or {},
        pair_counts=pair_counts,
        item_order_counts=payload.itemOrderCounts,
        multi_item_orders_override=payload.multiItemOrders,
    )
