# Waste Identification & Segregation Assistant

**Live Demo:** `https://<vercel-url>`

> **Scope Note:** While this repository originated for plastic waste identification, the deployed YOLO26s ONNX model (`public/models/best.onnx`) performs **6-class multi-stream waste segregation** across `degradable_wet`, `plastic`, `metal`, `e_waste`, `paper_cardboard`, and `glass_other`.

A zero-backend, 100% client-side computer vision telemetry console built with React 19, TypeScript, Vite, Tailwind CSS, and `onnxruntime-web` (WebGPU with automatic single-threaded WASM fallback), configured for \$0 static deployment on Vercel Hobby.

---

## Architecture Breakdown

| Layer | Implementation | Details |
| :--- | :--- | :--- |
| **Inference Runtime** | `onnxruntime-web` | Streams `/models/best.onnx` (38.2 MB) with download progress; initializes **WebGPU** first with a 1-frame `Float32Array` warm-up inside `try/catch`, falling back cleanly to single-threaded **WASM** (`numThreads = 1`, zero COOP/COEP headers needed). |
| **Preprocessing** | Reusable `640×640` canvas + `Float32Array` | Standard YOLO letterboxing (`rgb(114, 114, 114)` pad) normalized to `[0, 1]` in NCHW RGB layout with explicit `.dispose()` on input/output `ort.Tensor` instances every frame. |
| **Detection Head** | YOLO26s NMS-Free (`[1, 300, 6]`) | Parses `[x1, y1, x2, y2, score, class_id]` directly without JavaScript NMS, filters via calibrated per-class thresholds, and un-letterboxes boxes back to source dimensions. |
| **Tracking & Gate** | Client-side IoU Tracker | Associates detections across frames (`IoU >= 0.35`, `maxAge = 20`, stale eviction at `100` frames), stabilizes class predictions via majority vote (`MIN_VOTES = 3`), and emits one-shot segregation events on virtual trigger line crossing (`Left -> Right` or `Right -> Left`). |
| **Persistence** | `localStorage` + CSV Export | Persists 5-bin totals and gate crossing logs locally with one-click RFC-4180 CSV export. |

---

## Dataset & Deduplication

- **Merged Sources:** `viswaprakash1990/garbage-detection` + `axeldavid/e-waste-dataset-e-waste-hub` (`80-10-10` split).
- **Zero-Leakage Deduplication:** Exact SHA-256 file-content hashing prioritized in `test -> val -> train` order so zero duplicate images leak across evaluation splits, with training e-waste images capped (`EWASTE_TRAIN_CAP = 2000`) to keep class balance bounded.

---

## Held-Out ONNX Test-Split Evaluation

Evaluated on the held-out ONNX test split (**1,254 images**, **3,925 instances**):

| Metric | Value |
| :--- | :---: |
| **mAP50** | `0.597` |
| **mAP50-95** | `0.453` |
| **Precision** | `0.685` |
| **Recall** | `0.567` |

### Calibration Curves & Confusion Matrix

![ONNX Test F1-Confidence Curve](docs/test_onnx_BoxF1_curve.png)

![ONNX Test Normalized Confusion Matrix](docs/test_onnx_confusion_matrix_normalized.png)

---

## Per-Class Threshold Calibration & Bin Routing

Default per-class confidence thresholds are calibrated from the V1 F1-confidence curve and can be tuned live in the **Calibration** drawer:

| Class ID | Class Name | Default Threshold | Target Physical Bin |
| :---: | :--- | :---: | :--- |
| `0` | `degradable_wet` | `0.32` | `BIN_1_DEGRADABLE` |
| `1` | `plastic` | `0.35` | `BIN_2_PLASTIC` |
| `2` | `metal` | `0.38` | `BIN_3_METAL` |
| `3` | `e_waste` | `0.35` | `BIN_4_EWASTE` |
| `4` | `paper_cardboard` | `0.38` | `BIN_1_DEGRADABLE` |
| `5` | `glass_other` | `0.45` | `REJECT_CHUTE` |

---

## Local Development

```bash
npm install
npm run dev
```

Build and preview the production bundle locally:

```bash
npm run build
npm run preview
```

---

## Vercel Deployment (\$0 Static Hosting)

1. Import this GitHub repository into Vercel (Framework Preset: **Vite**, Output Directory: `dist`).
2. `vite-plugin-static-copy` automatically bundles `onnxruntime-web` `.wasm` and `.mjs` runtime files into `dist/ort/`.
3. `vercel.json` configures SPA fallback rewrites and `Cache-Control: public, max-age=31536000, immutable` on `/models/(.*)` and `/ort/(.*)` so `best.onnx` is cached by the browser across visits.
