import calendar
import numpy as np
from sklearn.linear_model import Ridge


def _month_to_index(month_key: str) -> int:
    year, month = month_key.split("-")
    return int(year) * 12 + (int(month) - 1)


def _index_to_month(index: int) -> str:
    year = index // 12
    month = (index % 12) + 1
    return f"{year:04d}-{month:02d}"


def _format_month_label(month_key: str) -> str:
    year, month = month_key.split("-")
    return f"{calendar.month_abbr[int(month)]} {year}"


def _fill_missing_months(rows: list, value_keys: list) -> list:
    if not rows:
        return []

    by_month = {}
    for row in rows:
        mk = row.get("monthKey")
        if not mk:
            continue
        by_month[mk] = {k: float(row.get(k) or 0.0) for k in value_keys}

    if not by_month:
        return []

    indices = [_month_to_index(mk) for mk in by_month.keys()]
    filled = []
    for idx in range(min(indices), max(indices) + 1):
        mk = _index_to_month(idx)
        entry = {"monthKey": mk, "month": _format_month_label(mk)}
        vals = by_month.get(mk, {k: 0.0 for k in value_keys})
        for k in value_keys:
            entry[k] = round(float(vals[k]), 2)
        filled.append(entry)

    return filled


def _trim_boundary_months(filled_rows: list) -> tuple:
    """
    Remove near-empty months from the beginning and end of the monthly series.
    A month is near-empty when its orders are less than 20% of the median orders.
    Middle months are never removed (missing middle months remain as zero gaps).
    """
    usable = list(filled_rows)
    removed_leading = []
    removed_trailing = []

    if len(usable) < 4:
        return usable, removed_leading, removed_trailing

    positive_orders = [row["orders"] for row in usable if row["orders"] > 0]
    if not positive_orders:
        return usable, removed_leading, removed_trailing

    median_orders = float(np.median(positive_orders))
    if median_orders <= 0:
        return usable, removed_leading, removed_trailing

    threshold = median_orders * 0.2

    # Remove near-empty months from the beginning only
    while len(usable) > 0 and usable[0]["orders"] < threshold:
        removed_leading.append(usable.pop(0))

    # Remove near-empty months from the end only
    while len(usable) > 0 and usable[-1]["orders"] < threshold:
        removed_trailing.insert(0, usable.pop())

    return usable, removed_leading, removed_trailing


def _predict_wma(values: np.ndarray, horizon: int) -> np.ndarray:
    """Weighted moving average using strictly past observations (recent months weighted higher)."""
    history = list(values.astype(float))
    preds = []
    for _ in range(horizon):
        window = np.array(history[-min(3, len(history)):])
        weights = np.arange(1, len(window) + 1, dtype=float)
        next_val = float(np.sum(window * weights) / np.sum(weights))
        next_val = max(0.0, next_val)
        preds.append(next_val)
        history.append(next_val)
    return np.array(preds)


def _predict_ses(values: np.ndarray, horizon: int, alpha: float = 0.45) -> np.ndarray:
    """Simple exponential smoothing (level-only, avoids runaway extrapolation)."""
    level = float(values[0])
    for v in values[1:]:
        level = alpha * float(v) + (1.0 - alpha) * level
    level = max(0.0, level)
    return np.full(horizon, level)


def _predict_ridge_trend(values: np.ndarray, month_nums: list, horizon: int) -> np.ndarray:
    """Ridge regression on linear trend (+ sin/cos seasonality when >= 12 training months)."""
    n = len(values)
    use_seasonal = n >= 12

    def make_features(t_vals, m_nums):
        cols = [t_vals]
        if use_seasonal:
            radians = 2.0 * np.pi * (np.array(m_nums, dtype=float) / 12.0)
            cols.append(np.sin(radians))
            cols.append(np.cos(radians))
        return np.column_stack(cols)

    t_train = np.arange(n, dtype=float)
    X_train = make_features(t_train, month_nums)
    model = Ridge(alpha=1.0)
    model.fit(X_train, values.astype(float))

    last_m = month_nums[-1]
    t_future = np.arange(n, n + horizon, dtype=float)
    m_future = [((last_m + i) % 12) or 12 for i in range(1, horizon + 1)]
    X_future = make_features(t_future, m_future)

    raw_preds = model.predict(X_future)
    # Clip strictly using training history only (zero future-data leakage)
    hist_max = max(float(np.max(values)), 1.0)
    return np.clip(raw_preds, 0.0, hist_max * 2.5)


def _predict_seasonal_naive(values: np.ndarray, horizon: int) -> np.ndarray:
    """Seasonal naive baseline using the exact same month from the previous year (lag 12)."""
    history = list(values.astype(float))
    preds = []
    for _ in range(horizon):
        if len(history) >= 12:
            next_val = max(0.0, float(history[-12]))
        else:
            next_val = max(0.0, float(history[-1]))
        preds.append(next_val)
        history.append(next_val)
    return np.array(preds)


def _compute_error_metrics(actuals: np.ndarray, preds: np.ndarray) -> dict:
    """Compute MAE, WAPE (%), and MAPE (%) honestly over validation actuals."""
    abs_err = np.abs(actuals - preds)
    mae = float(np.mean(abs_err))
    total_actual = float(np.sum(np.abs(actuals)))
    wape = (float(np.sum(abs_err)) / total_actual * 100.0) if total_actual > 0 else None

    nonzero_mask = actuals > 0
    mape = (
        float(np.mean(abs_err[nonzero_mask] / actuals[nonzero_mask]) * 100.0)
        if np.any(nonzero_mask)
        else None
    )
    return {
        "mae": mae,
        "wape": wape,
        "mape": mape,
    }


def _choose_validation_splits(n: int) -> tuple:
    """
    Separate model selection from final untouched test evaluation when history allows.
    Returns (sel_start, sel_end, test_start, test_end) using 0-based half-open slices.
    - For n == 36: selection = months 13-24 [12:24], untouched test = months 25-36 [24:36].
    - For 24 <= n < 36: selection = 6 months, untouched test = final 6 months.
    - For 6 <= n < 24: limited validation only (no untouched test period).
    """
    if n >= 36:
        test_end = n
        test_start = n - 12
        sel_end = test_start
        sel_start = sel_end - 12
        return sel_start, sel_end, test_start, test_end
    if n >= 24:
        test_end = n
        test_start = n - 6
        sel_end = test_start
        sel_start = sel_end - 6
        return sel_start, sel_end, test_start, test_end
    if n >= 12:
        val_size = min(6, n - 6)
        return n - val_size, n, None, None
    if n >= 6:
        val_size = min(3, max(1, n // 4))
        return n - val_size, n, None, None
    return None, None, None, None


def _rate_confidence(
    wape: float | None,
    eval_months: int,
    effective_history_len: int,
    has_untouched_test: bool,
) -> str:
    """Assign honest forecast confidence requiring an untouched test period for Good confidence."""
    if wape is None or eval_months < 3 or effective_history_len < 8:
        return "Low"
    if has_untouched_test and wape <= 15.0 and eval_months >= 6 and effective_history_len >= 18:
        return "Good"
    if wape <= 30.0 and eval_months >= 3 and effective_history_len >= 12:
        return "Moderate"
    return "Low"


def _walk_forward_eval(values: np.ndarray, month_nums: list, start: int, end: int, step_fn) -> dict:
    """Run leak-free expanding-window 1-step-ahead evaluation on values[start:end]."""
    rolling_preds = []
    for t in range(start, end):
        train_vals = values[:t]
        train_months = month_nums[:t]
        pred_t = float(step_fn(train_vals, train_months))
        rolling_preds.append(max(0.0, pred_t))

    actuals = values[start:end].astype(float)
    preds_arr = np.array(rolling_preds, dtype=float)
    return _compute_error_metrics(actuals, preds_arr)


def _select_best_model(
    values: np.ndarray,
    month_nums: list,
    month_keys: list,
    horizon: int,
    effective_active_months: int | None = None,
) -> dict:
    """
    Evaluate candidates using leak-free expanding-origin validation.
    When >= 24 months exist, model selection is strictly separated from the untouched final test period.
    """
    n = len(values)
    eff_len = effective_active_months if effective_active_months is not None else n
    sel_start, sel_end, test_start, test_end = _choose_validation_splits(n)

    # Insufficient data for chronological validation
    if sel_start is None or eff_len < 6:
        preds = _predict_wma(values, horizon)
        return {
            "method": "weighted_moving_average",
            "methodLabel": "3-Month Weighted Moving Average (Baseline)",
            "predictions": preds,
            "mae": None,
            "wape": None,
            "mape": None,
            "baselineMethod": None,
            "baselineLabel": None,
            "baselineMae": None,
            "baselineWape": None,
            "baselineMape": None,
            "hasUntouchedTest": False,
            "validationStatus": "limited_validation",
            "validationLabel": "Limited validation (insufficient history)",
            "validationMonths": 0,
            "validationStart": None,
            "validationEnd": None,
            "selectionMonths": 0,
            "selectionStart": None,
            "selectionEnd": None,
            "testMonths": 0,
            "testStart": None,
            "testEnd": None,
            "validationStrategy": "none (insufficient history)",
            "modelComparison": [],
            "confidence": "Low",
        }

    has_untouched_test = test_start is not None and test_end is not None
    sel_months = int(sel_end - sel_start)
    sel_start_label = _format_month_label(month_keys[sel_start]) if month_keys else None
    sel_end_label = _format_month_label(month_keys[sel_end - 1]) if month_keys else None

    test_months = int(test_end - test_start) if has_untouched_test else 0
    test_start_label = _format_month_label(month_keys[test_start]) if (has_untouched_test and month_keys) else None
    test_end_label = _format_month_label(month_keys[test_end - 1]) if (has_untouched_test and month_keys) else None

    # Include Seasonal Naive only when at least 12 past months exist before every selection step
    can_use_seasonal_naive = sel_start >= 12
    candidate_specs = [
        ("weighted_moving_average", "Weighted Moving Average", lambda tr, tm: _predict_wma(tr, 1)[0]),
        ("exponential_smoothing", "Exponential Smoothing", lambda tr, tm: _predict_ses(tr, 1)[0]),
        (
            "ridge_trend",
            "Linear Trend (Ridge)" if sel_start < 12 else "Seasonal Trend (Ridge)",
            lambda tr, tm: _predict_ridge_trend(tr, tm, 1)[0],
        ),
    ]
    if can_use_seasonal_naive:
        candidate_specs.append(
            ("seasonal_naive", "Seasonal Naive (Last Year)", lambda tr, tm: _predict_seasonal_naive(tr, 1)[0])
        )

    model_comparison = []
    best_entry = None
    step_fn_map = {}
    seasonal_sel_metrics = None

    # Step 1: Select model strictly on the selection window
    for name, label, step_fn in candidate_specs:
        step_fn_map[name] = step_fn
        sel_metrics = _walk_forward_eval(values, month_nums, sel_start, sel_end, step_fn)
        if name == "seasonal_naive":
            seasonal_sel_metrics = sel_metrics

        entry = {
            "method": name,
            "methodLabel": label,
            "mae": round(sel_metrics["mae"], 2),
            "wape": round(sel_metrics["wape"], 2) if sel_metrics["wape"] is not None else None,
            "mape": round(sel_metrics["mape"], 2) if sel_metrics["mape"] is not None else None,
            "selectionMae": round(sel_metrics["mae"], 2),
            "selectionWape": round(sel_metrics["wape"], 2) if sel_metrics["wape"] is not None else None,
            "selectionMape": round(sel_metrics["mape"], 2) if sel_metrics["mape"] is not None else None,
        }
        model_comparison.append(entry)

        sel_score = sel_metrics["wape"] if sel_metrics["wape"] is not None else sel_metrics["mae"]
        if best_entry is None or (sel_score < best_entry["_rawScore"]) or (
            sel_score == best_entry["_rawScore"] and sel_metrics["mae"] < best_entry["_rawMae"]
        ):
            best_entry = {
                **entry,
                "_rawScore": sel_score,
                "_rawMae": sel_metrics["mae"],
                "_rawWape": sel_metrics["wape"],
                "_rawMape": sel_metrics["mape"],
            }

    best_name = best_entry["method"]
    best_label = best_entry["methodLabel"]

    # Step 2: Evaluate ONLY the selected model and Seasonal Naive baseline on the untouched test window
    baseline_method = None
    baseline_label = None
    baseline_metrics = None

    if has_untouched_test:
        final_metrics = _walk_forward_eval(values, month_nums, test_start, test_end, step_fn_map[best_name])
        if test_start >= 12:
            baseline_method = "seasonal_naive"
            baseline_label = "Seasonal Naive (Last Year)"
            baseline_metrics = _walk_forward_eval(
                values,
                month_nums,
                test_start,
                test_end,
                lambda tr, tm: _predict_seasonal_naive(tr, 1)[0],
            )
        eval_months = test_months
        eval_start_label = test_start_label
        eval_end_label = test_end_label
        validation_status = "untouched_test"
        validation_label = "Untouched test evaluation"
        validation_strategy = "separated_selection_and_untouched_test"
    else:
        final_metrics = {
            "mae": best_entry["_rawMae"],
            "wape": best_entry["_rawWape"],
            "mape": best_entry["_rawMape"],
        }
        if seasonal_sel_metrics is not None:
            baseline_method = "seasonal_naive"
            baseline_label = "Seasonal Naive (Last Year)"
            baseline_metrics = seasonal_sel_metrics
        eval_months = sel_months
        eval_start_label = sel_start_label
        eval_end_label = sel_end_label
        validation_status = "limited_validation"
        validation_label = "Limited validation (no untouched test period)"
        validation_strategy = "limited_validation_walk_forward"

    # Refit winning method on full usable history to forecast future periods
    if best_name == "weighted_moving_average":
        final_preds = _predict_wma(values, horizon)
    elif best_name == "exponential_smoothing":
        final_preds = _predict_ses(values, horizon)
    elif best_name == "seasonal_naive":
        final_preds = _predict_seasonal_naive(values, horizon)
    else:
        final_preds = _predict_ridge_trend(values, month_nums, horizon)
        if n >= 12:
            best_label = "Seasonal Trend (Ridge)"

    confidence = _rate_confidence(final_metrics["wape"], eval_months, eff_len, has_untouched_test)
    selected_wape = round(final_metrics["wape"], 2) if final_metrics["wape"] is not None else None
    baseline_wape = (
        round(baseline_metrics["wape"], 2)
        if baseline_metrics is not None and baseline_metrics["wape"] is not None
        else None
    )
    worse_than_baseline = bool(
        has_untouched_test
        and selected_wape is not None
        and baseline_wape is not None
        and selected_wape > baseline_wape
    )
    if worse_than_baseline and confidence == "Good":
        confidence = "Moderate"
    baseline_warning = (
        f"Selected model ({best_label}) had worse test WAPE ({selected_wape}%) "
        f"than the Seasonal Naive baseline ({baseline_wape}%) on the untouched test period. "
        "Model selection was not changed using test data."
        if worse_than_baseline
        else None
    )

    return {
        "method": best_name,
        "methodLabel": best_label,
        "predictions": final_preds,
        "mae": round(final_metrics["mae"], 2),
        "wape": selected_wape,
        "mape": round(final_metrics["mape"], 2) if final_metrics["mape"] is not None else None,
        "baselineMethod": baseline_method,
        "baselineLabel": baseline_label,
        "baselineMae": round(baseline_metrics["mae"], 2) if baseline_metrics is not None else None,
        "baselineWape": baseline_wape,
        "baselineMape": (
            round(baseline_metrics["mape"], 2)
            if baseline_metrics is not None and baseline_metrics["mape"] is not None
            else None
        ),
        "worseThanBaseline": worse_than_baseline,
        "baselineWarning": baseline_warning,
        "hasUntouchedTest": has_untouched_test,
        "validationStatus": validation_status,
        "validationLabel": validation_label,
        "validationMonths": int(eval_months),
        "validationStart": eval_start_label,
        "validationEnd": eval_end_label,
        "selectionMonths": sel_months,
        "selectionStart": sel_start_label,
        "selectionEnd": sel_end_label,
        "testMonths": test_months,
        "testStart": test_start_label,
        "testEnd": test_end_label,
        "validationStrategy": validation_strategy,
        "modelComparison": model_comparison,
        "confidence": confidence,
    }


def run_demand_forecast(
    monthly_totals: list,
    product_histories: list | None = None,
    horizon: int = 3,
) -> dict:
    """Forecast seller-level store demand and eligible top products using chronological walk-forward validation."""
    horizon = max(1, min(3, int(horizon or 3)))
    filled = _fill_missing_months(monthly_totals, ["revenue", "orders", "units"])

    if len(filled) < 3:
        return {
            "available": False,
            "message": (
                f"At least 3 months of sales history are needed for forecasting "
                f"(currently {len(filled)} month{'s' if len(filled) != 1 else ''})."
            ),
            "horizon": horizon,
            "history": filled,
            "forecast": [],
            "productForecasts": [],
            "skippedProductsCount": len(product_histories or []),
            "excludedBoundaryMonth": None,
        }

    # Remove near-empty months from both the beginning and end (< 20% of median orders).
    # Months in the middle are never removed.
    usable, removed_leading, removed_trailing = _trim_boundary_months(filled)
    excluded_boundary = removed_trailing[-1] if removed_trailing else None

    if len(usable) < 3:
        return {
            "available": False,
            "message": "Not enough complete monthly data points remain after excluding near-empty boundary months.",
            "horizon": horizon,
            "history": filled,
            "forecast": [],
            "productForecasts": [],
            "skippedProductsCount": len(product_histories or []),
            "excludedBoundaryMonth": excluded_boundary,
            "excludedLeadingMonths": removed_leading,
            "excludedTrailingMonths": removed_trailing,
        }

    month_keys = [row["monthKey"] for row in usable]
    month_nums = [int(mk.split("-")[1]) for mk in month_keys]
    last_actual_month_key = month_keys[-1]
    last_actual_month = usable[-1]["month"]
    last_idx = _month_to_index(last_actual_month_key)

    # Forecast orders, units, and revenue independently with leak-free chronological validation
    orders_result = _select_best_model(
        np.array([r["orders"] for r in usable], dtype=float), month_nums, month_keys, horizon
    )
    units_result = _select_best_model(
        np.array([r["units"] for r in usable], dtype=float), month_nums, month_keys, horizon
    )
    revenue_result = _select_best_model(
        np.array([r["revenue"] for r in usable], dtype=float), month_nums, month_keys, horizon
    )

    forecast_rows = []
    for i in range(horizon):
        mk = _index_to_month(last_idx + i + 1)
        forecast_rows.append({
            "monthKey": mk,
            "month": _format_month_label(mk),
            "predictedOrders": int(round(float(orders_result["predictions"][i]))),
            "predictedUnits": int(round(float(units_result["predictions"][i]))),
            "predictedRevenue": round(float(revenue_result["predictions"][i]), 2),
        })

    # Product-level forecasts (only for products with >= 4 active non-zero months)
    product_forecasts = []
    skipped_products = 0
    for prod in (product_histories or []):
        raw_hist = prod.get("history") or []
        # Exclude any product rows after the store's last usable month
        trimmed_hist = [
            row for row in raw_hist
            if row.get("monthKey") and _month_to_index(row["monthKey"]) <= last_idx
        ]
        p_filled = _fill_missing_months(trimmed_hist, ["units", "revenue"])

        # Extend each product's monthly history up to the store's last usable month with zeros
        if p_filled:
            prod_last_idx = _month_to_index(p_filled[-1]["monthKey"])
            for idx in range(prod_last_idx + 1, last_idx + 1):
                mk = _index_to_month(idx)
                p_filled.append({
                    "monthKey": mk,
                    "month": _format_month_label(mk),
                    "units": 0.0,
                    "revenue": 0.0,
                })

        active_months = len([r for r in p_filled if float(r.get("units") or 0) > 0])
        if active_months < 4 or len(p_filled) < 4:
            skipped_products += 1
            continue

        p_units = np.array([r["units"] for r in p_filled], dtype=float)
        p_keys = [r["monthKey"] for r in p_filled]
        p_months = [int(mk.split("-")[1]) for mk in p_keys]

        # Pass active_months so sparse products are never rated high-confidence from zero-filled gaps
        p_model = _select_best_model(
            p_units,
            p_months,
            p_keys,
            horizon,
            effective_active_months=active_months,
        )
        next_month_units = int(round(float(p_model["predictions"][0])))
        recent_avg = round(float(np.mean(p_units[-min(3, len(p_units)):])), 1)

        product_forecasts.append({
            "productId": prod.get("productId"),
            "productName": prod.get("productName") or prod.get("productId"),
            "category": prod.get("category"),
            "activeMonths": active_months,
            "spanMonths": len(p_filled),
            "recentMonthlyAvg": recent_avg,
            "nextMonthForecast": next_month_units,
            "horizonForecast": [int(round(float(v))) for v in p_model["predictions"]],
            "methodLabel": p_model["methodLabel"],
            "wape": p_model["wape"],
            "baselineWape": p_model["baselineWape"],
            "hasUntouchedTest": p_model["hasUntouchedTest"],
            "validationLabel": p_model["validationLabel"],
            "validationMonths": p_model["validationMonths"],
            "confidence": p_model["confidence"],
        })

    product_forecasts.sort(key=lambda x: x["nextMonthForecast"], reverse=True)

    forecast_start = forecast_rows[0]["month"] if forecast_rows else None
    forecast_end = forecast_rows[-1]["month"] if forecast_rows else None
    sel_range = (
        f"{revenue_result['selectionStart']} – {revenue_result['selectionEnd']}"
        if revenue_result["selectionStart"] and revenue_result["selectionEnd"]
        else None
    )
    test_range = (
        f"{revenue_result['testStart']} – {revenue_result['testEnd']}"
        if revenue_result["testStart"] and revenue_result["testEnd"]
        else None
    )

    if revenue_result["hasUntouchedTest"] and sel_range and test_range:
        validation_note = (
            f"Revenue selected {revenue_result['methodLabel']} on {revenue_result['selectionMonths']} selection month(s) "
            f"({sel_range}) and reported final WAPE strictly on the untouched test period "
            f"({revenue_result['testMonths']} month(s): {test_range})."
        )
    elif revenue_result["selectionMonths"] > 0 and sel_range:
        validation_note = (
            f"Limited validation (no untouched test period): Revenue selected {revenue_result['methodLabel']} "
            f"across {revenue_result['selectionMonths']} month(s) ({sel_range})."
        )
    else:
        validation_note = (
            f"Limited validation (insufficient history): Revenue used {revenue_result['methodLabel']} without holdout testing."
        )

    notes = [
        f"Forecast based on data through {last_actual_month} ({len(usable)} complete month(s)).",
        validation_note,
    ]
    if revenue_result.get("baselineWarning"):
        notes.append(revenue_result["baselineWarning"])
    if removed_leading:
        leading_list = ", ".join(f"{m['month']} ({int(m['orders']):,} orders)" for m in removed_leading)
        notes.append(
            f"Excluded near-empty starting month(s): {leading_list}."
        )
    if removed_trailing:
        trailing_list = ", ".join(f"{m['month']} ({int(m['orders']):,} orders)" for m in removed_trailing)
        notes.append(
            f"Excluded near-empty trailing month(s): {trailing_list}."
        )
    if skipped_products > 0:
        notes.append(
            f"{skipped_products:,} product(s) had fewer than 4 active sales months and were skipped from product-level forecasting."
        )

    return {
        "available": True,
        "horizon": horizon,
        "monthsAnalyzed": len(usable),
        "lastActualMonthKey": last_actual_month_key,
        "lastActualMonth": last_actual_month,
        "forecastStart": forecast_start,
        "forecastEnd": forecast_end,
        "method": revenue_result["method"],
        "methodLabel": revenue_result["methodLabel"],
        "confidence": revenue_result["confidence"],
        "hasUntouchedTest": revenue_result["hasUntouchedTest"],
        "validationStatus": revenue_result["validationStatus"],
        "validationLabel": revenue_result["validationLabel"],
        "validationStrategy": revenue_result["validationStrategy"],
        "baselineMethod": revenue_result["baselineMethod"],
        "baselineLabel": revenue_result["baselineLabel"],
        "baselineWape": revenue_result["baselineWape"],
        "worseThanBaseline": revenue_result.get("worseThanBaseline", False),
        "baselineWarning": revenue_result.get("baselineWarning"),
        "modelComparison": revenue_result["modelComparison"],
        "metrics": {
            "revenueMae": revenue_result["mae"],
            "revenueWape": revenue_result["wape"],
            "revenueMape": revenue_result["mape"],
            "revenueMethodLabel": revenue_result["methodLabel"],
            "revenueBaselineWape": revenue_result["baselineWape"],
            "revenueBaselineMae": revenue_result["baselineMae"],
            "revenueBaselineMape": revenue_result["baselineMape"],
            "ordersMae": orders_result["mae"],
            "ordersWape": orders_result["wape"],
            "ordersMape": orders_result["mape"],
            "ordersBaselineWape": orders_result["baselineWape"],
            "ordersMethodLabel": orders_result["methodLabel"],
            "ordersConfidence": orders_result["confidence"],
            "unitsMae": units_result["mae"],
            "unitsWape": units_result["wape"],
            "unitsMape": units_result["mape"],
            "unitsBaselineWape": units_result["baselineWape"],
            "unitsMethodLabel": units_result["methodLabel"],
            "unitsConfidence": units_result["confidence"],
            "hasUntouchedTest": revenue_result["hasUntouchedTest"],
            "validationStatus": revenue_result["validationStatus"],
            "validationLabel": revenue_result["validationLabel"],
            "selectionMonths": revenue_result["selectionMonths"],
            "selectionStart": revenue_result["selectionStart"],
            "selectionEnd": revenue_result["selectionEnd"],
            "testMonths": revenue_result["testMonths"],
            "testStart": revenue_result["testStart"],
            "testEnd": revenue_result["testEnd"],
            "validationMonths": revenue_result["validationMonths"],
            "validationStart": revenue_result["validationStart"],
            "validationEnd": revenue_result["validationEnd"],
        },
        "history": usable,
        "forecast": forecast_rows,
        "productForecasts": product_forecasts[:15],
        "skippedProductsCount": skipped_products,
        "excludedBoundaryMonth": excluded_boundary,
        "excludedLeadingMonths": removed_leading,
        "excludedTrailingMonths": removed_trailing,
        "note": " ".join(notes),
    }
