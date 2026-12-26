import os
import sys
import unittest
import math

ML_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ML_ROOT not in sys.path:
    sys.path.insert(0, ML_ROOT)

from services.forecasting_service import run_demand_forecast
from services.recommendation_service import run_product_recommendations
from services.segmentation_service import run_customer_segmentation


def _make_monthly_history(months: int, start_year: int = 2023):
    """Generate deterministic seasonal monthly data for forecasting tests."""
    seasonal = [100, 110, 120, 130, 140, 150, 160, 155, 145, 135, 125, 115]
    rows = []
    for i in range(months):
        year = start_year + (i // 12)
        month = (i % 12) + 1
        base = seasonal[month - 1]
        rows.append({
            "monthKey": f"{year:04d}-{month:02d}",
            "revenue": float(base * 10),
            "orders": float(base),
            "units": float(base * 2),
        })
    return rows


class TestForecastingService(unittest.TestCase):
    def test_36_month_split_separates_selection_and_untouched_test(self):
        history = _make_monthly_history(36, start_year=2023)
        result = run_demand_forecast(history, horizon=3)

        self.assertTrue(result["available"])
        self.assertTrue(result["hasUntouchedTest"])
        self.assertEqual(result["validationStatus"], "untouched_test")

        # Months 13-24 = Jan 2024 - Dec 2024 (selection)
        self.assertEqual(result["metrics"]["selectionMonths"], 12)
        self.assertEqual(result["metrics"]["selectionStart"], "Jan 2024")
        self.assertEqual(result["metrics"]["selectionEnd"], "Dec 2024")

        # Months 25-36 = Jan 2025 - Dec 2025 (untouched test)
        self.assertEqual(result["metrics"]["testMonths"], 12)
        self.assertEqual(result["metrics"]["testStart"], "Jan 2025")
        self.assertEqual(result["metrics"]["testEnd"], "Dec 2025")

        # Seasonal Naive candidate and baseline WAPE should both be present and exact (0% on pure seasonal series)
        candidate_methods = [m["method"] for m in result["modelComparison"]]
        self.assertIn("seasonal_naive", candidate_methods)
        self.assertEqual(result["baselineMethod"], "seasonal_naive")
        self.assertEqual(result["baselineWape"], 0.0)
        self.assertEqual(result["metrics"]["revenueBaselineWape"], 0.0)
        self.assertEqual(result["metrics"]["revenueWape"], 0.0)

    def test_short_history_is_labeled_limited_validation(self):
        history = _make_monthly_history(15, start_year=2024)
        result = run_demand_forecast(history, horizon=2)

        self.assertTrue(result["available"])
        self.assertFalse(result["hasUntouchedTest"])
        self.assertEqual(result["validationStatus"], "limited_validation")
        self.assertIn("Limited validation", result["validationLabel"])
        self.assertEqual(result["metrics"]["testMonths"], 0)

    def test_worse_than_seasonal_naive_warns_and_avoids_good_confidence(self):
        # Months 1-24 are flat (1000/mo) so smoothing/WMA wins or ties cleanly on selection,
        # while months 13-24 introduce a seasonal pattern repeated in months 25-36.
        # Specifically: Yr1 flat (1000), Yr2 seasonal wave (600/1400) -> Seasonal Naive fails selection vs Yr1,
        # then Yr3 repeats Yr2 wave so Seasonal Naive beats the selected non-seasonal model on untouched test.
        wave = [600, 650, 700, 800, 1100, 1400, 1400, 1300, 1100, 900, 700, 650]
        rows = []
        for i in range(36):
            year = 2023 + (i // 12)
            month = (i % 12) + 1
            val = 1000.0 if year == 2023 else float(wave[month - 1])
            rows.append({
                "monthKey": f"{year:04d}-{month:02d}",
                "revenue": val,
                "orders": val / 10.0,
                "units": val / 5.0,
            })

        result = run_demand_forecast(rows, horizon=3)
        self.assertTrue(result["hasUntouchedTest"])
        self.assertGreater(result["metrics"]["revenueWape"], result["metrics"]["revenueBaselineWape"])
        self.assertTrue(result["worseThanBaseline"])
        self.assertTrue(result["baselineWarning"])
        self.assertNotEqual(result["confidence"], "Good")


class TestRecommendationService(unittest.TestCase):
    def test_no_reliable_bundle_when_bonferroni_includes_zero_pairs(self):
        # 500 distinct products -> 124,750 total pairs (most with zero co-orders).
        # Even a pair with 5 co-orders out of 200 orders that fails Bonferroni must NOT be marked reliable.
        pair_counts = [{"productA": "P1", "productB": "P2", "count": 5}]
        item_counts = {"P1": 30, "P2": 30}
        result = run_product_recommendations(
            top_products=[{"product": "P1", "productName": "Widget A", "orders": 30, "revenue": 300}],
            order_baskets=[],
            pair_counts=pair_counts,
            item_order_counts=item_counts,
            total_orders=200,
            multi_item_orders_override=100,
            total_products=500,
        )

        self.assertTrue(result["available"])
        self.assertEqual(result["totalTestedPairs"], 500 * 499 // 2)
        self.assertFalse(result["hasReliableBundles"])
        self.assertEqual(result["bundleStatusMessage"], "No reliable bundle pattern found")
        self.assertEqual(len(result["bundles"]), 1)
        bundle = result["bundles"][0]
        self.assertFalse(bundle["isSignificant"])
        self.assertEqual(bundle["reliabilityLabel"], "May be random chance")
        self.assertEqual(bundle["strength"], "May be random chance")

    def test_strong_significant_pair_passes_bonferroni(self):
        # Two products bought together in 40 out of 40 appearances across 500 orders
        # with only 5 products (10 total pairs).
        baskets = []
        for _ in range(40):
            baskets.append(["A", "B"])
        for i in range(460):
            baskets.append([f"C{i % 3}"])

        result = run_product_recommendations(
            top_products=[{"product": "A", "productName": "Item A", "orders": 40, "revenue": 400}],
            order_baskets=baskets,
            total_orders=500,
            total_products=5,
        )

        self.assertEqual(result["totalTestedPairs"], 10)
        self.assertTrue(result["hasReliableBundles"])
        top = result["bundles"][0]
        self.assertTrue(top["isSignificant"])
        self.assertEqual(top["productA"], "A")
        self.assertEqual(top["productB"], "B")
        self.assertLess(top["adjustedPValue"], 0.05)


class TestSegmentationService(unittest.TestCase):
    def test_high_recency_cluster_is_never_labeled_active(self):
        customers = []
        # 25 recent customers (~10-25 days recency)
        for i in range(25):
            customers.append({
                "customerId": f"recent_{i}",
                "recencyDays": 10 + (i % 15),
                "frequency": 2 if i % 2 == 0 else 1,
                "monetary": 500.0 + i * 5,
            })
        # 25 inactive customers (~390-420 days recency)
        for i in range(25):
            customers.append({
                "customerId": f"old_{i}",
                "recencyDays": 390 + (i % 30),
                "frequency": 1,
                "monetary": 80.0 + i,
            })

        result = run_customer_segmentation(customers, reference_date="2026-01-01")
        self.assertTrue(result["available"])
        self.assertEqual(result["totalCustomers"], 50)

        old_segments = [s for s in result["segments"] if (s["avgRecency"] or 0) > 365]
        self.assertTrue(len(old_segments) >= 1)
        for seg in old_segments:
            self.assertIn("Inactive", seg["name"])
            self.assertNotIn("active steady", seg["description"].lower())
            self.assertNotIn("recent,", seg["description"].lower())


if __name__ == "__main__":
    unittest.main()
