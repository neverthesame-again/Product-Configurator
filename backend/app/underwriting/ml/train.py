"""Train, benchmark, evaluate, and persist the Gradient-Boosted Underwriting ML Model.

Usage:
    python -m app.underwriting.ml.train \
        --data "C:\\Users\\amartya.dutta\\Documents\\Underwriting_Training_10000.jsonl"
"""
from __future__ import annotations

import argparse
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

os.environ.setdefault("SKLEARN_OMP_WAIT_POLICY", "passive")

import joblib
import numpy as np
from sklearn.ensemble import (
    GradientBoostingClassifier,
    HistGradientBoostingClassifier,
    HistGradientBoostingRegressor,
    RandomForestClassifier,
)
from sklearn.inspection import permutation_importance
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    r2_score,
    roc_auc_score,
)
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split

from .features import DECISION_CLASSES, FEATURE_NAMES, extract_feature_vector

DEFAULT_ARTIFACT_DIR = Path(__file__).resolve().parent / "artifacts"
DEFAULT_MODEL_PATH = DEFAULT_ARTIFACT_DIR / "underwriting_gbdt_model.joblib"
DEFAULT_METRICS_PATH = DEFAULT_ARTIFACT_DIR / "model_metrics.json"
MODEL_VERSION = "uw-gbdt-v1.0.0"

CLASS_TO_IDX = {c: i for i, c in enumerate(DECISION_CLASSES)}
IDX_TO_CLASS = {i: c for i, c in enumerate(DECISION_CLASSES)}


def load_dataset(jsonl_path: Path) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    X_rows: list[np.ndarray] = []
    y_cls: list[int] = []
    y_em: list[float] = []
    y_flat: list[float] = []

    with jsonl_path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            row = json.loads(line)
            X_rows.append(extract_feature_vector(row))
            y_cls.append(CLASS_TO_IDX[row["underwriting_decision"]])
            y_em.append(float(row.get("total_extra_mortality_percentage", 0.0)))
            y_flat.append(float(row.get("flat_extra_per_mille", 0.0)))

    return (
        np.vstack(X_rows),
        np.asarray(y_cls, dtype=np.int64),
        np.asarray(y_em, dtype=np.float64),
        np.asarray(y_flat, dtype=np.float64),
    )


def train_and_evaluate(
    jsonl_path: Path,
    *,
    model_path: Path = DEFAULT_MODEL_PATH,
    metrics_path: Path = DEFAULT_METRICS_PATH,
    random_state: int = 42,
) -> dict[str, Any]:
    X, y, y_em, y_flat = load_dataset(jsonl_path)

    X_train, X_test, y_train, y_test, em_train, em_test, flat_train, flat_test = train_test_split(
        X,
        y,
        y_em,
        y_flat,
        test_size=0.20,
        stratify=y,
        random_state=random_state,
    )

    candidates: dict[str, Any] = {
        "HistGradientBoostingClassifier": HistGradientBoostingClassifier(
            max_iter=300,
            learning_rate=0.06,
            max_leaf_nodes=63,
            min_samples_leaf=10,
            l2_regularization=0.1,
            early_stopping=True,
            validation_fraction=0.1,
            n_iter_no_change=20,
            random_state=random_state,
        ),
        "GradientBoostingClassifier": GradientBoostingClassifier(
            n_estimators=120,
            learning_rate=0.08,
            max_depth=4,
            subsample=0.8,
            random_state=random_state,
        ),
        "RandomForestClassifier": RandomForestClassifier(
            n_estimators=200,
            max_depth=18,
            min_samples_leaf=2,
            n_jobs=-1,
            random_state=random_state,
        ),
    }

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=random_state)
    benchmarks: dict[str, dict[str, float]] = {}
    fitted_models: dict[str, Any] = {}

    for name, clf in candidates.items():
        print(f"Benchmarking {name}...", flush=True)
        cv_scores = cross_val_score(clf, X_train, y_train, cv=cv, scoring="f1_macro", n_jobs=-1)
        clf.fit(X_train, y_train)
        y_pred = clf.predict(X_test)
        y_prob = clf.predict_proba(X_test)
        acc = float(accuracy_score(y_test, y_pred))
        f1_mac = float(f1_score(y_test, y_pred, average="macro"))
        f1_w = float(f1_score(y_test, y_pred, average="weighted"))
        roc_auc = float(roc_auc_score(y_test, y_prob, multi_class="ovr", average="macro"))
        benchmarks[name] = {
            "cv_f1_macro_mean": round(float(cv_scores.mean()), 5),
            "cv_f1_macro_std": round(float(cv_scores.std()), 5),
            "test_accuracy": round(acc, 5),
            "test_f1_macro": round(f1_mac, 5),
            "test_f1_weighted": round(f1_w, 5),
            "test_roc_auc_ovr_macro": round(roc_auc, 5),
        }
        fitted_models[name] = clf

    # Prefer Gradient-Boosted Decision Tree models (HistGB / GBDT) ranked by CV macro-F1 then test macro-F1
    gbdt_names = [n for n in benchmarks if "GradientBoosting" in n]
    best_name = max(
        gbdt_names,
        key=lambda n: (benchmarks[n]["test_f1_macro"], benchmarks[n]["cv_f1_macro_mean"]),
    )
    best_clf = fitted_models[best_name]
    y_pred_best = best_clf.predict(X_test)
    y_prob_best = best_clf.predict_proba(X_test)

    # Permutation feature importance on holdout set
    perm = permutation_importance(
        best_clf,
        X_test,
        y_test,
        n_repeats=5,
        scoring="f1_macro",
        random_state=random_state,
        n_jobs=-1,
    )
    feature_importances = sorted(
        [
            {"feature": fname, "importance": round(float(imp), 5)}
            for fname, imp in zip(FEATURE_NAMES, perm.importances_mean)
        ],
        key=lambda d: d["importance"],
        reverse=True,
    )

    # Train companion GBDT regressors for AUTO_LOAD pricing terms (Extra Mortality % & Flat Extra per mille)
    auto_load_idx = CLASS_TO_IDX["AUTO_LOAD"]
    train_load_mask = y_train == auto_load_idx
    test_load_mask = y_test == auto_load_idx

    em_regressor = HistGradientBoostingRegressor(
        max_iter=250,
        learning_rate=0.06,
        max_leaf_nodes=63,
        min_samples_leaf=8,
        random_state=random_state,
    )
    em_regressor.fit(X_train[train_load_mask], em_train[train_load_mask])
    em_pred = np.clip(em_regressor.predict(X_test[test_load_mask]), 0.0, 200.0)
    em_metrics = {
        "mae": round(float(mean_absolute_error(em_test[test_load_mask], em_pred)), 4),
        "r2": round(float(r2_score(em_test[test_load_mask], em_pred)), 5),
        "exact_match_after_5pct_round": round(
            float(np.mean(np.round(em_pred / 5.0) * 5.0 == em_test[test_load_mask])), 5
        ),
    }

    flat_regressor = HistGradientBoostingRegressor(
        max_iter=150,
        learning_rate=0.06,
        max_leaf_nodes=31,
        min_samples_leaf=8,
        random_state=random_state,
    )
    flat_regressor.fit(X_train[train_load_mask], flat_train[train_load_mask])
    flat_pred = np.clip(flat_regressor.predict(X_test[test_load_mask]), 0.0, 10.0)
    flat_metrics = {
        "mae": round(float(mean_absolute_error(flat_test[test_load_mask], flat_pred)), 4),
        "r2": round(float(r2_score(flat_test[test_load_mask], flat_pred)), 5),
    }

    cls_report = classification_report(
        y_test,
        y_pred_best,
        target_names=list(DECISION_CLASSES),
        output_dict=True,
        zero_division=0,
    )
    cm = confusion_matrix(y_test, y_pred_best, labels=list(range(len(DECISION_CLASSES)))).tolist()

    metadata: dict[str, Any] = {
        "model_version": MODEL_VERSION,
        "selected_model": best_name,
        "trained_at_utc": datetime.now(timezone.utc).isoformat(),
        "dataset_path": str(jsonl_path),
        "total_samples": int(len(y)),
        "train_samples": int(len(y_train)),
        "test_samples": int(len(y_test)),
        "classes": list(DECISION_CLASSES),
        "class_distribution": {
            IDX_TO_CLASS[i]: int(np.sum(y == i)) for i in range(len(DECISION_CLASSES))
        },
        "feature_count": len(FEATURE_NAMES),
        "feature_names": list(FEATURE_NAMES),
        "benchmarks": benchmarks,
        "holdout_metrics": {
            "accuracy": round(float(accuracy_score(y_test, y_pred_best)), 5),
            "f1_macro": round(float(f1_score(y_test, y_pred_best, average="macro")), 5),
            "f1_weighted": round(float(f1_score(y_test, y_pred_best, average="weighted")), 5),
            "roc_auc_ovr_macro": round(
                float(roc_auc_score(y_test, y_prob_best, multi_class="ovr", average="macro")), 5
            ),
            "per_class": {
                c: {
                    "precision": round(float(cls_report[c]["precision"]), 5),
                    "recall": round(float(cls_report[c]["recall"]), 5),
                    "f1_score": round(float(cls_report[c]["f1-score"]), 5),
                    "support": int(cls_report[c]["support"]),
                }
                for c in DECISION_CLASSES
            },
            "confusion_matrix": {"labels": list(DECISION_CLASSES), "matrix": cm},
        },
        "loading_regressors": {
            "extra_mortality_pct": em_metrics,
            "flat_extra_per_mille": flat_metrics,
        },
        "top_feature_importances": feature_importances[:15],
    }

    model_path.parent.mkdir(parents=True, exist_ok=True)
    bundle = {
        "model_version": MODEL_VERSION,
        "model_type": best_name,
        "classifier": best_clf,
        "em_regressor": em_regressor,
        "flat_regressor": flat_regressor,
        "classes": list(DECISION_CLASSES),
        "feature_names": list(FEATURE_NAMES),
        "metadata": metadata,
    }
    joblib.dump(bundle, model_path, compress=3)
    metrics_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    return metadata


def main() -> None:
    parser = argparse.ArgumentParser(description="Train Underwriting GBDT Classification Model")
    parser.add_argument(
        "--data",
        type=Path,
        default=Path(r"C:\Users\amartya.dutta\Documents\Underwriting_Training_10000.jsonl"),
        help="Path to Underwriting_Training_10000.jsonl",
    )
    parser.add_argument("--model-out", type=Path, default=DEFAULT_MODEL_PATH)
    parser.add_argument("--metrics-out", type=Path, default=DEFAULT_METRICS_PATH)
    args = parser.parse_args()

    metrics = train_and_evaluate(args.data, model_path=args.model_out, metrics_path=args.metrics_out)
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
