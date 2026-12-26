import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler


def _describe_cluster_from_rfm(
    avg_recency: float | None,
    avg_frequency: float,
    avg_monetary: float,
    overall_median_monetary: float,
    has_recency: bool,
) -> dict:
    """Assign an honest segment label and description strictly from actual RFM values."""
    high_spend = avg_monetary >= max(overall_median_monetary * 1.25, 0.01) if overall_median_monetary > 0 else avg_monetary > 0
    is_repeat = avg_frequency >= 1.5
    freq_text = (
        f"repeat buyers (~{avg_frequency:.2f} orders avg)"
        if is_repeat
        else f"mostly single-order buyers (~{avg_frequency:.2f} orders avg)"
    )

    if has_recency and avg_recency is not None:
        r_days = round(float(avg_recency), 1)
        if avg_recency > 365:
            if high_spend:
                return {
                    "key": "inactive_high_value",
                    "name": "Inactive High-Value",
                    "description": (
                        f"Higher historical spend, but inactive with an average recency of {r_days} days since "
                        f"the latest order date ({freq_text}). Consider reactivation outreach."
                    ),
                    "priority": 6,
                }
            return {
                "key": "inactive",
                "name": "Inactive",
                "description": (
                    f"Inactive group with an average recency of {r_days} days since the latest order date "
                    f"and lower historical spend ({freq_text})."
                ),
                "priority": 7,
            }

        if avg_recency > 180:
            if high_spend:
                return {
                    "key": "at_risk_high_value",
                    "name": "At-Risk High-Value",
                    "description": (
                        f"Above-average historical spend, but have not ordered recently ({r_days} days avg recency; "
                        f"{freq_text}). Consider win-back campaigns."
                    ),
                    "priority": 4,
                }
            return {
                "key": "at_risk",
                "name": "At-Risk",
                "description": (
                    f"Have not ordered recently relative to your latest sales date ({r_days} days avg recency; "
                    f"{freq_text}). Consider reminder or win-back offers."
                ),
                "priority": 5,
            }

        if avg_recency > 90:
            if high_spend:
                return {
                    "key": "cooling_high_value",
                    "name": "High-Value (Cooling)",
                    "description": (
                        f"Stronger spenders with moderate recency ({r_days} days avg since latest order; "
                        f"{freq_text}). Timely follow-ups may help retention."
                    ),
                    "priority": 3,
                }
            return {
                "key": "cooling",
                "name": "Moderate-Recency",
                "description": (
                    f"Moderate recency ({r_days} days avg since latest order) with lower average spend "
                    f"({freq_text})."
                ),
                "priority": 4,
            }

        # avg_recency <= 90 days
        if high_spend and is_repeat:
            return {
                "key": "recent_loyal_high_value",
                "name": "Recent Loyal High-Value",
                "description": (
                    f"Recent ({r_days} days avg recency), repeat ({avg_frequency:.2f} orders avg), "
                    "and higher-spending customers. Prioritize retention."
                ),
                "priority": 1,
            }
        if high_spend:
            return {
                "key": "recent_high_value",
                "name": "Recent High-Value",
                "description": (
                    f"Recent buyers ({r_days} days avg recency) with higher average spend ({freq_text})."
                ),
                "priority": 2,
            }
        return {
            "key": "recent",
            "name": "Recent Customers",
            "description": (
                f"Ordered recently ({r_days} days avg recency) with lower average spend ({freq_text}). "
                "Encourage repeat purchases with follow-ups."
            ),
            "priority": 3,
        }

    # No order dates available — describe purely by spend and frequency
    if high_spend and is_repeat:
        return {
            "key": "high_value_repeat",
            "name": "High-Value Repeat",
            "description": (
                f"Higher historical spend and repeat purchases ({freq_text}). Recency unavailable (no order dates)."
            ),
            "priority": 1,
        }
    if high_spend:
        return {
            "key": "high_value",
            "name": "High-Value Customers",
            "description": (
                f"Higher historical spend ({freq_text}). Recency unavailable (no order dates)."
            ),
            "priority": 2,
        }
    return {
        "key": "lower_spend",
        "name": "Lower-Spend Customers",
        "description": (
            f"Lower historical spend ({freq_text}). Recency unavailable (no order dates)."
        ),
        "priority": 3,
    }


def _build_segment_summary(df: pd.DataFrame, label_map: dict, has_recency: bool) -> list:
    total_customers = len(df)
    grand_total_revenue = float(df["monetary"].sum())
    overall_median_monetary = float(df["monetary"].median()) if not df.empty else 0.0
    segments = []

    for cluster_id, meta in label_map.items():
        group = df[df["cluster"] == cluster_id]
        if group.empty:
            continue

        count = int(len(group))
        avg_recency = round(float(group["recencyDays"].mean()), 1) if has_recency else None
        avg_frequency = round(float(group["frequency"].mean()), 2)
        avg_monetary = round(float(group["monetary"].mean()), 2)
        total_revenue = round(float(group["monetary"].sum()), 2)
        revenue_share = (
            round((total_revenue / grand_total_revenue) * 100, 1)
            if grand_total_revenue > 0
            else 0.0
        )

        segments.append({
            "key": meta["key"],
            "name": meta["name"],
            "description": meta["description"],
            "count": count,
            "percentage": round((count / total_customers) * 100, 1) if total_customers else 0.0,
            "revenueShare": revenue_share,
            "avgRecency": avg_recency,
            "avgFrequency": avg_frequency,
            "avgMonetary": avg_monetary,
            "totalRevenue": total_revenue,
            "_priority": meta["priority"]
        })

    # Merge any duplicate semantic labels cleanly and refresh description from merged averages
    merged = {}
    for seg in segments:
        key = seg["key"]
        if key not in merged:
            merged[key] = seg
        else:
            prev = merged[key]
            total_c = prev["count"] + seg["count"]
            prev["avgFrequency"] = round(
                (prev["avgFrequency"] * prev["count"] + seg["avgFrequency"] * seg["count"]) / total_c, 2
            )
            prev["totalRevenue"] = round(prev["totalRevenue"] + seg["totalRevenue"], 2)
            prev["revenueShare"] = (
                round((prev["totalRevenue"] / grand_total_revenue) * 100, 1)
                if grand_total_revenue > 0
                else 0.0
            )
            prev["avgMonetary"] = round(prev["totalRevenue"] / total_c, 2) if total_c else 0.0
            if has_recency and prev["avgRecency"] is not None and seg["avgRecency"] is not None:
                prev["avgRecency"] = round(
                    (prev["avgRecency"] * prev["count"] + seg["avgRecency"] * seg["count"]) / total_c, 1
                )
            prev["count"] = total_c
            prev["percentage"] = round((total_c / total_customers) * 100, 1) if total_customers else 0.0
            refreshed = _describe_cluster_from_rfm(
                prev["avgRecency"], prev["avgFrequency"], prev["avgMonetary"], overall_median_monetary, has_recency
            )
            prev["name"] = refreshed["name"]
            prev["description"] = refreshed["description"]
            prev["_priority"] = refreshed["priority"]

    result = sorted(merged.values(), key=lambda x: (x["_priority"], -(x["totalRevenue"])))
    for item in result:
        item.pop("_priority", None)
    return result


def _assign_cluster_labels(df: pd.DataFrame, has_recency: bool) -> dict:
    """Assign honest business labels based on each cluster's actual RFM statistics."""
    overall_median_monetary = float(df["monetary"].median()) if not df.empty else 0.0
    label_map = {}

    for cluster_id, group in df.groupby("cluster"):
        if group.empty:
            continue
        avg_recency = float(group["recencyDays"].mean()) if has_recency else None
        avg_frequency = float(group["frequency"].mean())
        avg_monetary = float(group["monetary"].mean())
        label_map[cluster_id] = _describe_cluster_from_rfm(
            avg_recency=avg_recency,
            avg_frequency=avg_frequency,
            avg_monetary=avg_monetary,
            overall_median_monetary=overall_median_monetary,
            has_recency=has_recency,
        )

    return label_map


def run_customer_segmentation(customers: list, reference_date: str | None = None) -> dict:
    """Segment a single seller's customers using RFM + log-scaled K-Means (or rule fallback for small data)."""
    if not customers:
        return {
            "available": False,
            "message": "No customer order records found in your uploaded datasets.",
            "totalCustomers": 0,
            "segments": []
        }

    df = pd.DataFrame(customers)
    df["frequency"] = pd.to_numeric(df["frequency"], errors="coerce").fillna(0)
    df["monetary"] = pd.to_numeric(df["monetary"], errors="coerce").fillna(0)
    df = df[df["frequency"] > 0].copy()

    if df.empty:
        return {
            "available": False,
            "message": "Valid customer order data is required for segmentation.",
            "totalCustomers": 0,
            "segments": []
        }

    missing_recency_count = 0
    has_recency = False
    if "recencyDays" in df.columns:
        df["recencyDays"] = pd.to_numeric(df["recencyDays"], errors="coerce")
        missing_recency_count = int(df["recencyDays"].isna().sum())
        has_recency = missing_recency_count == 0

    total_customers = int(len(df))
    total_revenue = round(float(df["monetary"].sum()), 2)
    repeat_customers = int((df["frequency"] > 1).sum())
    avg_revenue = round(float(df["monetary"].mean()), 2)
    avg_frequency = round(float(df["frequency"].mean()), 2)

    # Build transformed feature matrix (log1p reduces skew from big-spender outliers)
    feature_cols = []
    if has_recency:
        df["f_recency"] = df["recencyDays"].clip(lower=0)
        feature_cols.append("f_recency")

    if df["frequency"].nunique() > 1:
        df["f_frequency"] = np.log1p(df["frequency"].clip(lower=0))
        feature_cols.append("f_frequency")

    if df["monetary"].nunique() > 1:
        df["f_monetary"] = np.log1p(df["monetary"].clip(lower=0))
        feature_cols.append("f_monetary")

    # Fallback: rule-based segmentation if too few customers or not enough feature variance
    distinct_points = len(df[feature_cols].drop_duplicates()) if feature_cols else 0
    if total_customers < 15 or distinct_points < 3 or len(feature_cols) == 0:
        median_monetary = float(df["monetary"].median())
        max_recency = float(df["recencyDays"].max()) if has_recency else 0.0
        inactive_cutoff = max(90.0, max_recency * 0.5) if has_recency else None

        def assign_rule(row):
            if has_recency and inactive_cutoff is not None and row["recencyDays"] > inactive_cutoff:
                return 2
            if row["monetary"] >= median_monetary or row["frequency"] >= 2:
                return 0
            return 1

        df["cluster"] = df.apply(assign_rule, axis=1)
        label_map = _assign_cluster_labels(df, has_recency)
        segments = _build_segment_summary(df, label_map, has_recency)
        if total_customers < 15:
            reason = f"only {total_customers} eligible customer record(s) were available (minimum 15 for K-Means)"
        elif len(feature_cols) == 0:
            reason = "RFM values were constant across all customers"
        else:
            reason = f"only {distinct_points} distinct RFM data point(s) were available for clustering"

        return {
            "available": True,
            "method": "rfm_rules",
            "methodLabel": "RFM Rule-Based (Small Dataset)",
            "clusterCount": len(segments),
            "silhouetteScore": None,
            "silhouetteSampleSize": None,
            "featuresUsed": ["recency" if c == "f_recency" else c.replace("f_", "") for c in feature_cols],
            "referenceDate": reference_date,
            "totalCustomers": total_customers,
            "totalRevenue": total_revenue,
            "repeatCustomers": repeat_customers,
            "averageRevenue": avg_revenue,
            "averageFrequency": avg_frequency,
            "segments": segments,
            "note": f"Used transparent RFM rules because {reason}."
        }

    # Dynamic K-Means fitted ONLY on this seller's scaled RFM features
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(df[feature_cols].values)

    max_k = min(4, distinct_points, total_customers - 1)
    # Deterministic sample for fast silhouette evaluation on large seller datasets
    rng = np.random.RandomState(42)
    if len(X_scaled) > 2000:
        sample_idx = rng.choice(len(X_scaled), size=2000, replace=False)
        X_eval = X_scaled[sample_idx]
        silhouette_sample_size = 2000
    else:
        sample_idx = None
        X_eval = X_scaled
        silhouette_sample_size = int(len(X_scaled))

    best_k = 2
    best_model = None
    best_score = None

    for k in range(2, max_k + 1):
        model = KMeans(n_clusters=k, random_state=42, n_init=10)
        labels = model.fit_predict(X_scaled)
        eval_labels = labels[sample_idx] if sample_idx is not None else labels
        if len(set(eval_labels)) < 2:
            continue
        score = float(silhouette_score(X_eval, eval_labels))
        if best_score is None or score > best_score:
            best_score = score
            best_k = k
            best_model = model

    if best_model is None:
        best_model = KMeans(n_clusters=2, random_state=42, n_init=10).fit(X_scaled)
        best_k = 2
        best_score = None

    df["cluster"] = best_model.labels_
    label_map = _assign_cluster_labels(df, has_recency)
    segments = _build_segment_summary(df, label_map, has_recency)

    used_names = ["recency" if c == "f_recency" else c.replace("f_", "") for c in feature_cols]
    score_text = f", silhouette={best_score:.3f}" if best_score is not None else ""
    sample_text = (
        f" (evaluated on a deterministic {silhouette_sample_size:,}-customer sample)"
        if best_score is not None and silhouette_sample_size < total_customers
        else ""
    )
    note_parts = [
        f"Fitted K-Means (k={best_k}{score_text}, random_state=42) on your customer data using {', '.join(used_names)}{sample_text}."
    ]
    if "frequency" not in used_names:
        note_parts.append(
            "Every customer in this dataset has 1 order, so frequency was constant and excluded from clustering."
        )
    if not has_recency:
        if missing_recency_count > 0:
            note_parts.append(
                f"Recency was excluded because {missing_recency_count:,} customer(s) had missing or unparseable order dates."
            )
        else:
            note_parts.append(
                "Order dates were not available, so recency was excluded from clustering."
            )
    elif reference_date:
        note_parts.append(f"Recency is measured from your latest eligible order date ({reference_date}).")

    return {
        "available": True,
        "method": "kmeans_rfm",
        "methodLabel": "K-Means RFM Clustering",
        "clusterCount": best_k,
        "silhouetteScore": round(best_score, 3) if best_score is not None else None,
        "silhouetteSampleSize": silhouette_sample_size if best_score is not None else None,
        "featuresUsed": used_names,
        "referenceDate": reference_date,
        "totalCustomers": total_customers,
        "totalRevenue": total_revenue,
        "repeatCustomers": repeat_customers,
        "averageRevenue": avg_revenue,
        "averageFrequency": avg_frequency,
        "segments": segments,
        "note": " ".join(note_parts)
    }
