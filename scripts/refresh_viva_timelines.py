"""Clean duplicate timeline events, fix double base64 PNG prefixes, and build
realistic 3-visit longitudinal progressions for reviewed patients PT-DEMO-01..07
directly in `data_cache/hepatocopilot_dev.db`.
"""

import json
import sqlite3
from datetime import datetime, timedelta
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent.parent / "data_cache" / "hepatocopilot_dev.db"


def single_png(raw: str | None) -> str | None:
    if not raw or not isinstance(raw, str):
        return None
    s = raw.strip()
    while s.lower().startswith("data:image/png;base64,"):
        s = s[len("data:image/png;base64,"):]
    return f"data:image/png;base64,{s}" if s else None


def main() -> None:
    conn = sqlite3.connect(str(DB_PATH))
    rows = conn.execute("SELECT event_id, patient_id, timestamp, payload_json FROM timeline_events").fetchall()
    by_pid: dict[str, list[dict]] = {}
    for _, pid, _, pj in rows:
        ev = json.loads(pj)
        img = ev.get("imaging")
        if img and img.get("ct_preview_png"):
            img["ct_preview_png"] = single_png(img["ct_preview_png"])
        if img and img.get("gradcam_preview_png"):
            img["gradcam_preview_png"] = single_png(img["gradcam_preview_png"])
        by_pid.setdefault(pid, []).append(ev)

    patients = {
        pid: json.loads(pj)
        for pid, pj in conn.execute("SELECT patient_id, payload_json FROM patients").fetchall()
    }

    now = datetime.now()
    # Wipe and rewrite clean deduplicated events
    conn.execute("DELETE FROM timeline_events")

    total_written = 0
    for pid, pinfo in sorted(patients.items()):
        evs = sorted(by_pid.get(pid, []), key=lambda e: str(e.get("timestamp", "")))
        latest_scan = next((e for e in reversed(evs) if e.get("category") == "imaging_scan" and e.get("imaging", {}).get("ct_preview_png")), None)
        latest_ai = next((e for e in reversed(evs) if e.get("category") == "ai_risk_assessment"), None)
        latest_rev = next((e for e in reversed(evs) if e.get("category") == "doctor_note"), None)
        reg_evt = next((e for e in evs if e.get("category") == "registration"), None)

        base_img = (latest_scan or {}).get("imaging") or {}
        base_labs = (latest_ai or {}).get("labs") or {
            "afp": float(pinfo.get("afp", 200)),
            "alt": float(pinfo.get("alt", 50)),
            "ast": float(pinfo.get("ast", 56)),
            "albumin": float(pinfo.get("albumin", 3.5)),
            "bilirubin": float(pinfo.get("bilirubin", 1.5)),
            "platelets": float(pinfo.get("platelets", 130)),
            "inr": float(pinfo.get("inr", 1.2)),
            "creatinine": float(pinfo.get("creatinine", 1.0)),
        }
        base_dia = float(base_img.get("max_diameter_mm") or pinfo.get("lesion_diameter_mm") or 36.0)
        base_vol = float(base_img.get("tumor_volume_cm3") or round((4 / 3) * 3.14159 * ((base_dia / 20.0) ** 3), 2))
        hepatic_vol = float(base_img.get("hepatic_volume_cm3") or 1350.0)
        ct_png = single_png(base_img.get("ct_preview_png"))
        cam_png = single_png(base_img.get("gradcam_preview_png"))
        scan_file = base_img.get("filename") or pinfo.get("ct_scan_filename") or f"{pid}.nii"

        new_evts: list[dict] = []
        is_reviewed_demo = pid in {f"PT-DEMO-0{i}" for i in range(1, 8)}

        if is_reviewed_demo:
            # 3 realistic longitudinal clinical visits: -180d (Baseline), -90d (3-Mo Follow-Up), Today (Current)
            visit_specs = [
                (-180, "Baseline (-6 Months)", 0.72, 0.56, 0.76, 1.09, 0.78, 1.15),
                (-90, "3-Month Follow-Up", 0.87, 0.76, 0.89, 1.04, 0.90, 1.06),
                (0, "Current Assessment", 1.00, 1.00, 1.00, 1.00, 1.00, 1.00),
            ]
            for days_off, label, afp_m, vol_m, dia_m, alb_m, bil_m, plt_m in visit_specs:
                dt = now + timedelta(days=days_off)
                d_str = dt.strftime("%Y-%m-%d %H:%M")
                ts = dt.strftime("%Y-%m-%dT%H:%M:%SZ")
                tag = dt.strftime("%Y%m%d")
                dia = round(base_dia * dia_m, 1)
                vol = round(base_vol * vol_m, 2)
                labs = {
                    "afp": round(base_labs["afp"] * afp_m, 1),
                    "alt": round(base_labs["alt"] * (0.85 if days_off == -180 else (0.93 if days_off == -90 else 1.0)), 1),
                    "ast": round(base_labs["ast"] * (0.84 if days_off == -180 else (0.92 if days_off == -90 else 1.0)), 1),
                    "albumin": round(min(4.6, base_labs["albumin"] * alb_m), 2),
                    "bilirubin": round(max(0.5, base_labs["bilirubin"] * bil_m), 2),
                    "platelets": round(base_labs["platelets"] * plt_m, 0),
                    "inr": round(max(0.95, base_labs["inr"] * (0.92 if days_off == -180 else (0.96 if days_off == -90 else 1.0))), 2),
                    "creatinine": base_labs["creatinine"],
                }
                new_evts.append({
                    "id": f"EVT-SCAN-{pid}-{tag}",
                    "date": d_str,
                    "timestamp": ts,
                    "category": "imaging_scan",
                    "category_name": "3D Liver CT Scan",
                    "title": f"{label} — 3D Hepatic CT ({scan_file})",
                    "doctor": "Radiology & Pathology Lab",
                    "source": "HepatoCopilot 3D CT Preprocessing & SwinUNETR",
                    "summary": f"{label}: Lesion {dia} mm | Volume {vol} cm³ | AFP {labs['afp']} ng/mL",
                    "labs": labs,
                    "imaging": {
                        "modality": "3D Hepatic CT (.nii)",
                        "filename": scan_file,
                        "max_diameter_mm": dia,
                        "tumor_volume_cm3": vol,
                        "hepatic_volume_cm3": hepatic_vol,
                        "tumor_liver_ratio_pct": round((vol / max(1.0, hepatic_vol)) * 100.0, 2),
                        "ct_preview_png": ct_png,
                        "gradcam_preview_png": cam_png,
                        "trend_status": "Baseline" if days_off == -180 else "Increased",
                    },
                })
            if latest_ai:
                new_evts.append(latest_ai)
            if latest_rev:
                new_evts.append(latest_rev)
        else:
            # Unreviewed patients (08-10): keep 1 clean registration + 1 latest scan + 1 latest AI event
            if reg_evt:
                new_evts.append(reg_evt)
            if latest_scan:
                latest_scan["id"] = f"EVT-SCAN-{pid}-{now.strftime('%Y%m%d')}"
                new_evts.append(latest_scan)
            if latest_ai:
                new_evts.append(latest_ai)

        for ev in new_evts:
            conn.execute(
                "INSERT OR REPLACE INTO timeline_events (event_id, patient_id, timestamp, payload_json) VALUES (?, ?, ?, ?)",
                (ev["id"], pid, str(ev.get("timestamp") or ""), json.dumps(ev)),
            )
            total_written += 1

    conn.commit()
    conn.close()
    print(f"OK: Cleaned & updated timelines for {len(patients)} patients ({total_written} total events, zero duplicates, single PNG prefix).")


if __name__ == "__main__":
    main()

