from collections import Counter
from itertools import combinations
from scipy.stats import fisher_exact

SIGNIFICANCE_ALPHA = 0.05


def _get_min_co_orders(multi_item_orders: int) -> int:
    """Choose a sensible minimum co-order display threshold based on multi-item order volume."""
    if multi_item_orders >= 1000:
        return 5
    if multi_item_orders >= 100:
        return 3
    if multi_item_orders >= 20:
        return 2
    return 1


def _test_pair_significance(
    co_orders: int,
    orders_a: int,
    orders_b: int,
    total_orders: int,
    total_tested_pairs: int,
) -> tuple[float, float, bool]:
    """
    One-sided Fisher's exact test (positive association: A and B co-occur more than chance)
    with Bonferroni correction across ALL tested product pairs (including zero co-order pairs).
    """
    a = int(co_orders)
    b = int(orders_a - co_orders)
    c = int(orders_b - co_orders)
    d = int(total_orders - orders_a - orders_b + co_orders)

    if b < 0 or c < 0 or d < 0 or total_tested_pairs <= 0:
        return 1.0, 1.0, False

    _, p_value = fisher_exact([[a, b], [c, d]], alternative="greater")
    p_value = float(p_value)
    adjusted_p = min(1.0, p_value * int(total_tested_pairs))
    is_significant = adjusted_p < SIGNIFICANCE_ALPHA
    return p_value, adjusted_p, is_significant


def _classify_bundle_strength(is_significant: bool, lift: float, max_confidence: float) -> str:
    """Never classify a pair as Strong/Moderate unless it passes the significance test."""
    if not is_significant or lift <= 1.0:
        return "May be random chance"
    if lift >= 1.5 and max_confidence >= 0.05:
        return "Strong"
    return "Moderate"


def run_product_recommendations(
    top_products: list,
    order_baskets: list,
    total_orders: int,
    low_activity_count: int = 0,
    total_products: int = 0,
    product_names: dict | None = None,
    product_categories: dict | None = None,
    pair_counts: list | None = None,
    item_order_counts: dict | None = None,
    multi_item_orders_override: int | None = None,
) -> dict:
    """Generate seller-specific product insights and mathematically exact market-basket recommendations."""
    names = product_names or {}
    categories = product_categories or {}

    if not top_products and total_products == 0:
        return {
            "available": False,
            "message": "Upload order items or sales data containing product IDs/names to generate recommendations.",
            "totalProducts": 0,
            "totalOrdersAnalyzed": 0,
            "multiItemOrders": 0,
            "topProducts": [],
            "bundles": [],
            "suggestions": [],
        }

    # Mode A (exact pre-aggregated from MongoDB over 100% of eligible orders)
    if pair_counts is not None and item_order_counts is not None:
        item_counts = {str(k): int(v) for k, v in item_order_counts.items() if int(v or 0) > 0}
        pair_counter = Counter()
        for entry in pair_counts:
            raw_a = str(entry.get("productA") or "").strip()
            raw_b = str(entry.get("productB") or "").strip()
            cnt = int(entry.get("count") or 0)
            if not raw_a or not raw_b or raw_a == raw_b or cnt <= 0:
                continue
            key = (raw_a, raw_b) if raw_a < raw_b else (raw_b, raw_a)
            pair_counter[key] = max(pair_counter[key], cnt)

        denom_orders = int(total_orders or 0)
        multi_item_orders = int(
            multi_item_orders_override if multi_item_orders_override is not None else 0
        )
    else:
        # Mode B (direct baskets — used for small datasets or unit tests; identical math & population)
        item_counts = Counter()
        pair_counter = Counter()
        multi_item_orders = 0
        valid_baskets = 0

        for basket in (order_baskets or []):
            unique_items = sorted(set(str(p).strip() for p in basket if p and str(p).strip()))
            if not unique_items:
                continue
            valid_baskets += 1
            for item in unique_items:
                item_counts[item] += 1
            if len(unique_items) >= 2:
                multi_item_orders += 1
                for pair in combinations(unique_items, 2):
                    pair_counter[pair] += 1

        # Always keep numerator & denominator on the EXACT same population
        denom_orders = valid_baskets if valid_baskets > 0 else int(total_orders or 0)

    denom_orders = max(denom_orders, 1) if (pair_counter or total_orders > 0) else 0
    min_co_orders = _get_min_co_orders(multi_item_orders)
    min_support = (min_co_orders / denom_orders) if denom_orders > 0 else 0.0

    # Include ALL distinct product pairs in Bonferroni correction, including pairs with zero co-orders
    distinct_products_count = max(int(total_products or 0), len(item_counts))
    total_tested_pairs = (
        (distinct_products_count * (distinct_products_count - 1)) // 2
        if distinct_products_count >= 2
        else 0
    )
    total_tested_pairs = max(total_tested_pairs, len(pair_counter))

    bundles = []
    if denom_orders > 0:
        for (prod_a, prod_b), count in pair_counter.items():
            if count < min_co_orders:
                continue

            count_a = int(item_counts.get(prod_a, 0))
            count_b = int(item_counts.get(prod_b, 0))

            # Skip mathematically inconsistent pairs (cannot co-occur more than individual appearances)
            if count_a < count or count_b < count or count_a <= 0 or count_b <= 0:
                continue

            support = count / denom_orders
            if support < min_support:
                continue

            conf_a_b = count / count_a
            conf_b_a = count / count_b
            prob_a = count_a / denom_orders
            prob_b = count_b / denom_orders

            # Exact lift: P(A and B) / (P(A) * P(B)) = (count * N) / (count_A * count_B)
            lift = (support / (prob_a * prob_b)) if (prob_a > 0 and prob_b > 0) else 0.0
            max_conf = max(conf_a_b, conf_b_a)

            p_value, adjusted_p, is_significant = _test_pair_significance(
                co_orders=count,
                orders_a=count_a,
                orders_b=count_b,
                total_orders=denom_orders,
                total_tested_pairs=total_tested_pairs,
            )
            is_significant = bool(is_significant and lift > 1.0)
            reliability_label = (
                "Statistically significant" if is_significant else "May be random chance"
            )

            name_a = names.get(prod_a) or prod_a
            name_b = names.get(prod_b) or prod_b
            cat_a = categories.get(prod_a) or None
            cat_b = categories.get(prod_b) or None
            strength = _classify_bundle_strength(is_significant, lift, max_conf)

            # Avoid floating point noise and cap display decimals honestly
            support_pct = round(support * 100, 4)
            conf_a_b_pct = round(conf_a_b * 100, 2)
            conf_b_a_pct = round(conf_b_a * 100, 2)

            bundles.append({
                "productA": prod_a,
                "productAName": name_a,
                "productACategory": cat_a,
                "productAOrders": count_a,
                "productB": prod_b,
                "productBName": name_b,
                "productBCategory": cat_b,
                "productBOrders": count_b,
                "count": int(count),
                "supportPct": support_pct,
                "confidencePct": round(max_conf * 100, 2),
                "confidenceAToB": conf_a_b_pct,
                "confidenceBToA": conf_b_a_pct,
                "bestDirection": f"{name_a} → {name_b}" if conf_a_b >= conf_b_a else f"{name_b} → {name_a}",
                "lift": round(lift, 2),
                "pValue": round(p_value, 6),
                "adjustedPValue": round(adjusted_p, 6),
                "isSignificant": is_significant,
                "reliabilityLabel": reliability_label,
                "strength": strength,
            })

    # Prioritize statistically significant pairs first, then co-order count and lift
    bundles.sort(
        key=lambda x: (1 if x["isSignificant"] else 0, -x["adjustedPValue"], x["count"], x["lift"]),
        reverse=True,
    )
    significant_bundles_count = sum(1 for b in bundles if b["isSignificant"])
    has_reliable_bundles = significant_bundles_count > 0
    bundle_status_message = (
        f"Found {significant_bundles_count} statistically significant bundle pattern(s) after Bonferroni correction."
        if has_reliable_bundles
        else "No reliable bundle pattern found"
    )
    bundles = bundles[:10]

    suggestions = []
    products_with_rev = [p for p in (top_products or []) if float(p.get("revenue") or 0) > 0]

    if products_with_rev:
        leader = products_with_rev[0]
        leader_label = leader.get("productName") or leader.get("product")
        suggestions.append({
            "type": "growth",
            "title": "Prioritize your top revenue product",
            "description": (
                f'"{leader_label}" is your highest-revenue item with '
                f'{int(leader.get("orders") or leader.get("salesRecords") or 0):,} eligible order(s). '
                "Keep it in stock and monitor fulfillment quality."
            ),
        })
    else:
        suggestions.append({
            "type": "data",
            "title": "Add price or revenue data for deeper insights",
            "description": (
                "Product sales rows were found, but no revenue/price values were detected. "
                "Include a price or sales amount column to rank products by revenue."
            ),
        })

    if has_reliable_bundles:
        best_bundle = bundles[0]
        suggestions.append({
            "type": "bundle",
            "title": "Statistically significant co-purchase pair",
            "description": (
                f'"{best_bundle["productAName"]}" and "{best_bundle["productBName"]}" '
                f'appeared together in {best_bundle["count"]:,} eligible order(s) '
                f'(support {best_bundle["supportPct"]}%, max confidence {best_bundle["confidencePct"]}%, '
                f'lift {best_bundle["lift"]}x, Bonferroni-adjusted p = {best_bundle["adjustedPValue"]}). '
                "Association does not guarantee future sales growth — test before scaling."
            ),
        })
    elif bundles:
        suggestions.append({
            "type": "info",
            "title": "No reliable bundle pattern found",
            "description": (
                f"Tested {total_tested_pairs:,} product pair(s) (including zero co-order pairs) using "
                f"Fisher's exact test with Bonferroni correction (alpha = {SIGNIFICANCE_ALPHA}). "
                "No pair passed significance; displayed pairs may be random chance."
            ),
        })
    elif multi_item_orders == 0:
        suggestions.append({
            "type": "info",
            "title": "No reliable bundle pattern found",
            "description": (
                "Your uploaded sales data does not contain eligible orders with 2 or more distinct "
                "products, so cross-sell bundle associations cannot be tested."
            ),
        })
    else:
        suggestions.append({
            "type": "info",
            "title": "No reliable bundle pattern found",
            "description": (
                f"Found {multi_item_orders:,} multi-item order(s), but no product pair passed "
                f"the display threshold ({min_co_orders} co-orders) or statistical significance test."
            ),
        })

    if low_activity_count > 0 and total_products > 0:
        share = round((low_activity_count / total_products) * 100, 1)
        suggestions.append({
            "type": "inventory",
            "title": "Review slow-moving products",
            "description": (
                f"{low_activity_count:,} of {total_products:,} product(s) ({share}%) have only 1 "
                "recorded eligible sale line. Review pricing, visibility, or stock levels before reordering."
            ),
        })

    return {
        "available": True,
        "totalProducts": int(total_products),
        "totalOrdersAnalyzed": int(denom_orders),
        "multiItemOrders": int(multi_item_orders),
        "totalTestedPairs": int(total_tested_pairs),
        "correctionMethod": "Bonferroni",
        "significanceAlpha": SIGNIFICANCE_ALPHA,
        "significantBundlesCount": int(significant_bundles_count),
        "hasReliableBundles": has_reliable_bundles,
        "bundleStatusMessage": bundle_status_message,
        "minCoOrdersThreshold": int(min_co_orders),
        "minSupportPctThreshold": round(min_support * 100, 4),
        "topProducts": (top_products or [])[:10],
        "bundles": bundles,
        "suggestions": suggestions,
        "note": (
            f"Computed from eligible sales rows across {denom_orders:,} order(s) "
            f"({multi_item_orders:,} multi-item order(s) with 2+ distinct products). "
            f"Significance tested via one-sided Fisher's exact test with Bonferroni correction across "
            f"{total_tested_pairs:,} total product pair(s) (including zero co-order pairs; alpha = {SIGNIFICANCE_ALPHA}). "
            "Observed associations do not guarantee sales growth."
        ),
    }
