# Canonical certificate distribution
Taxpayer source: dd50ecffc2fcaa6662914d5433267df0fc3b97a8 (PR #1066, reconciled with Main 836d39bd).
Renderer, model, document CSS, paginated PDF/print exporter and their pure dependencies are synchronized from that revision. The Office receipt projection intentionally omits Taxpayer session/network code. Office uses its existing authorized source and session-free CMS readback; the bundled fallback logos are exact Taxpayer source assets. The QR adapter points at the canonical Taxpayer record locator, not the Office origin. Preserve both adapter boundaries; do not independently change document markup or financial fields.
Office #304 is a candidate only. WS01 recovery #1206, WS02 CMS, WS03 corrected revision, exact-head CI, production comparisons and WS06 release are required before parity acceptance. Existing Office receipt, guarded remarks and payment profile access are retained.


WS06 integration (2026-12-05): exact Taxpayer model and minor-unit parser synchronized from `8a67198eb6cd0bcea0c842421ea90975ef1f0aab`. Retain original renderer provenance above; model blob `04fb2085d8ee33b418ddef2d0a19fc93801e6e3f`, parser blob `b27e955fb3f3bfac71c4b05d1309bbf1b6253e86`. Candidate acceptance required.
