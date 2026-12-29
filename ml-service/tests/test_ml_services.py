import os
import sys
import unittest
import math

ML_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ML_ROOT not in sys.path:
    sys.path.insert(0, ML_ROOT)

from services.forecasting_service import run_demand_forecast
from services.recommendation_service import run_product_recommendations
from services.segmentation_service import (
    _assign_cluster_labels,
    _build_segment_summary,
    run_customer_segmentation,
)
import pandas as pd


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

    def test_trims_near_empty_leading_and_trailing_months_only(self):
        # Real-world seller: 2 soft-launch months at start + 6 normal months + 2 partial trailing months
        rows = [
            {"monthKey": "2024-01", "revenue": 200.0, "orders": 2.0, "units": 3.0},
            {"monthKey": "2024-02", "revenue": 500.0, "orders": 5.0, "units": 7.0},
            {"monthKey": "2024-03", "revenue": 10000.0, "orders": 100.0, "units": 180.0},
            {"monthKey": "2024-04", "revenue": 11000.0, "orders": 110.0, "units": 190.0},
            {"monthKey": "2024-05", "revenue": 12000.0, "orders": 120.0, "units": 210.0},
            {"monthKey": "2024-06", "revenue": 10500.0, "orders": 105.0, "units": 185.0},
            {"monthKey": "2024-07", "revenue": 11500.0, "orders": 115.0, "units": 200.0},
            {"monthKey": "2024-08", "revenue": 10000.0, "orders": 100.0, "units": 175.0},
            {"monthKey": "2024-09", "revenue": 400.0, "orders": 4.0, "units": 6.0},
            {"monthKey": "2024-10", "revenue": 100.0, "orders": 1.0, "units": 1.0},
        ]
        result = run_demand_forecast(rows, horizon=2)

        self.assertTrue(result["available"])
        self.assertEqual(result["monthsAnalyzed"], 6)
        self.assertEqual(result["history"][0]["monthKey"], "2024-03")
        self.assertEqual(result["lastActualMonthKey"], "2024-08")
        self.assertEqual([m["monthKey"] for m in result["excludedLeadingMonths"]], ["2024-01", "2024-02"])
        self.assertEqual([m["monthKey"] for m in result["excludedTrailingMonths"]], ["2024-09", "2024-10"])

    def test_keeps_missing_and_near_empty_middle_months_as_gaps(self):
        # Real-world seller: store closed/out-of-stock in Apr (missing) and had tiny sales in May (5 orders)
        rows = [
            {"monthKey": "2024-01", "revenue": 10000.0, "orders": 100.0, "units": 180.0},
            {"monthKey": "2024-02", "revenue": 11000.0, "orders": 110.0, "units": 195.0},
            {"monthKey": "2024-03", "revenue": 10500.0, "orders": 105.0, "units": 190.0},
            # 2024-04 is completely missing -> must be zero-filled and kept
            {"monthKey": "2024-05", "revenue": 500.0, "orders": 5.0, "units": 8.0},
            {"monthKey": "2024-06", "revenue": 12000.0, "orders": 120.0, "units": 210.0},
            {"monthKey": "2024-07", "revenue": 11500.0, "orders": 115.0, "units": 205.0},
            {"monthKey": "2024-08", "revenue": 10000.0, "orders": 100.0, "units": 180.0},
        ]
        result = run_demand_forecast(rows, horizon=2)

        self.assertTrue(result["available"])
        self.assertEqual(result["monthsAnalyzed"], 8)
        self.assertEqual(result["excludedLeadingMonths"], [])
        self.assertEqual(result["excludedTrailingMonths"], [])
        by_month = {row["monthKey"]: row for row in result["history"]}
        self.assertIn("2024-04", by_month)
        self.assertEqual(by_month["2024-04"]["orders"], 0.0)
        self.assertEqual(by_month["2024-05"]["orders"], 5.0)

    def test_discontinued_product_history_extended_with_zeros_to_store_last_month(self):
        # Store sells steadily for all 12 months of 2024
        store_rows = _make_monthly_history(12, start_year=2024)
        expected_store_revenue = sum(r["revenue"] for r in store_rows)
        expected_store_orders = sum(r["orders"] for r in store_rows)

        # Product stopped selling after Apr 2024 (only 4 active months)
        discontinued_product = {
            "productId": "SKU_OLD",
            "productName": "Old Seasonal Jacket",
            "history": [
                {"monthKey": "2024-01", "units": 10.0, "revenue": 1000.0},
                {"monthKey": "2024-02", "units": 10.0, "revenue": 1000.0},
                {"monthKey": "2024-03", "units": 10.0, "revenue": 1000.0},
                {"monthKey": "2024-04", "units": 10.0, "revenue": 1000.0},
            ],
        }
        result = run_demand_forecast(store_rows, product_histories=[discontinued_product], horizon=2)

        self.assertTrue(result["available"])
        # Store overall monthly totals must remain completely unchanged
        self.assertEqual(sum(r["revenue"] for r in result["history"]), expected_store_revenue)
        self.assertEqual(sum(r["orders"] for r in result["history"]), expected_store_orders)

        self.assertEqual(len(result["productForecasts"]), 1)
        prod = result["productForecasts"][0]
        self.assertEqual(prod["productId"], "SKU_OLD")
        self.assertEqual(prod["activeMonths"], 4)
        self.assertEqual(prod["spanMonths"], 12)
        # Last 3 months (Oct-Dec 2024) were zero-filled, so recent average must be 0.0
        self.assertEqual(prod["recentMonthlyAvg"], 0.0)

    def test_product_rows_after_trimmed_trailing_month_are_excluded(self):
        # Store has 8 complete months + 2 tiny trailing months (trimmed)
        store_rows = [
            {"monthKey": f"2024-{m:02d}", "revenue": 10000.0, "orders": 100.0, "units": 150.0}
            for m in range(1, 9)
        ] + [
            {"monthKey": "2024-09", "revenue": 200.0, "orders": 2.0, "units": 2.0},
            {"monthKey": "2024-10", "revenue": 100.0, "orders": 1.0, "units": 1.0},
        ]
        product = {
            "productId": "SKU_LIVE",
            "productName": "Everyday Mug",
            "history": [
                {"monthKey": f"2024-{m:02d}", "units": 15.0, "revenue": 450.0}
                for m in range(1, 7)
            ] + [
                # Missing Jul & Aug, then 1 unit in excluded Sep & Oct
                {"monthKey": "2024-09", "units": 1.0, "revenue": 30.0},
                {"monthKey": "2024-10", "units": 1.0, "revenue": 30.0},
            ],
        }
        result = run_demand_forecast(store_rows, product_histories=[product], horizon=2)

        self.assertEqual(result["lastActualMonthKey"], "2024-08")
        prod = result["productForecasts"][0]
        # Only Jan-Jun active before Aug cutoff; Jul & Aug zero-filled; Sep & Oct excluded
        self.assertEqual(prod["activeMonths"], 6)
        self.assertEqual(prod["spanMonths"], 8)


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

    def test_high_spend_check_uses_cluster_median_not_mean(self):
        # Cluster 0: 11 normal low-spend buyers (~50) + 1 extreme whale outlier (50,000)
        #   mean = ~4,212.5 (would wrongly look "High-Value" if using mean)
        #   median = 50.0 (below threshold)
        # Cluster 1: 10 genuine high-spend buyers (~400)
        #   overall median = (50 + 400) / 2 = 225 -> threshold = 225 * 1.25 = 281.25
        rows = []
        for i in range(11):
            rows.append({"customerId": f"low_{i}", "recencyDays": 30, "frequency": 1, "monetary": 50.0, "cluster": 0})
        rows.append({"customerId": "whale", "recencyDays": 30, "frequency": 1, "monetary": 50000.0, "cluster": 0})
        for i in range(10):
            rows.append({"customerId": f"high_{i}", "recencyDays": 30, "frequency": 1, "monetary": 400.0, "cluster": 1})

        df = pd.DataFrame(rows)
        label_map = _assign_cluster_labels(df, has_recency=True)
        segments = _build_segment_summary(df, label_map, has_recency=True)

        low_seg = [s for s in segments if s["medianMonetary"] == 50.0][0]
        high_seg = [s for s in segments if s["medianMonetary"] == 400.0][0]

        self.assertGreater(low_seg["avgMonetary"], 4000.0)
        self.assertNotIn("High-Value", low_seg["name"])
        self.assertIn("High-Value", high_seg["name"])

    def test_duplicate_label_clusters_are_not_merged_and_get_distinct_names(self):
        # Two distinct inactive low-spend clusters (both >365 days recency, different frequency/spend)
        rows = []
        for i in range(10):
            rows.append({"customerId": f"old_a_{i}", "recencyDays": 400, "frequency": 1, "monetary": 60.0, "cluster": 0})
        for i in range(10):
            rows.append({"customerId": f"old_b_{i}", "recencyDays": 500, "frequency": 2, "monetary": 80.0, "cluster": 1})
        for i in range(10):
            rows.append({"customerId": f"vip_{i}", "recencyDays": 20, "frequency": 4, "monetary": 500.0, "cluster": 2})

        df = pd.DataFrame(rows)
        label_map = _assign_cluster_labels(df, has_recency=True)
        segments = _build_segment_summary(df, label_map, has_recency=True)

        # Must keep all 3 clusters separate (never merged down to 2)
        self.assertEqual(len(segments), 3)
        self.assertEqual(sum(s["count"] for s in segments), 30)

        names = [s["name"] for s in segments]
        keys = [s["key"] for s in segments]
        self.assertEqual(len(set(names)), 3)
        self.assertEqual(len(set(keys)), 3)
        self.assertIn("Inactive (Cluster 1)", names)
        self.assertIn("Inactive (Cluster 2)", names)

    def test_cluster_count_always_matches_returned_segments(self):
        customers = []
        for i in range(20):
            customers.append({"customerId": f"a_{i}", "recencyDays": 400 + i, "frequency": 1, "monetary": 50.0 + i})
        for i in range(20):
            customers.append({"customerId": f"b_{i}", "recencyDays": 450 + i, "frequency": 3, "monetary": 70.0 + i})
        for i in range(20):
            customers.append({"customerId": f"c_{i}", "recencyDays": 15 + (i % 10), "frequency": 5, "monetary": 600.0 + i * 5})

        result = run_customer_segmentation(customers, reference_date="2026-01-01")
        self.assertTrue(result["available"])
        self.assertEqual(result["clusterCount"], len(result["segments"]))
        self.assertEqual(sum(s["count"] for s in result["segments"]), 60)
        # All returned segment names and keys must be unique
        self.assertEqual(len(set(s["name"] for s in result["segments"])), len(result["segments"]))
        self.assertEqual(len(set(s["key"] for s in result["segments"])), len(result["segments"]))


if __name__ == "__main__":
    unittest.main()
