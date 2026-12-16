"""
End-to-End Pipeline Runner:
1. Generate Deterministic Raw Data
2. Run Medallion SQL ELT (Bronze -> Silver -> Gold Star Schema + Marts)
3. Execute Data Quality Audit
4. Export Dashboard Static JSON Snapshot
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

from pipeline.generate_raw_data import generate
from pipeline.run_elt import run_elt
from pipeline.data_quality import run_dq_audit
from pipeline.export_static import export_static_bundle


def main() -> None:
    print("[1/4] Generating deterministic raw Indian TV viewership datasets...")
    generate()

    print("[2/4] Running Medallion ELT pipeline (Bronze -> Silver -> Gold)...")
    counts = run_elt()
    print(f"      Gold fact_weekly_viewership rows: {counts['fact_weekly_viewership']:,}")
    print(f"      Silver quarantined rows:        {counts['silver_quarantine_ratings']:,}")

    print("[3/4] Running Automated Data Quality Audit...")
    dq = run_dq_audit()
    print(f"      DQ Result: {dq['overall_status']} ({dq['passed_checks']}/{dq['total_checks']} passed)")
    if dq["overall_status"] != "PASS":
        raise RuntimeError("Data Quality Audit failed! Check data/processed/dq_report.json")

    print("[4/4] Exporting static dashboard snapshot...")
    snap = export_static_bundle()
    print(f"      Snapshot saved: {snap}")
    print("\nAll pipeline stages completed successfully.")


if __name__ == "__main__":
    main()
