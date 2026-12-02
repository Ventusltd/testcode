# GridAtlas modular engineering laboratories — pilot, 2 December 2026

## Mandate
Do not change GridAtlas V9.203, its publication branch, or any release pointer during convergence. This is an independent Testcode experiment, not a release gate. Teleprinter remains a faithful source/evidence recorder, not a compiler or refactoring engine. Testcode owns isolated harnesses and receipts; GridAtlas owns runtime source. Never maintain a second hand-edited copy of production code.

## Architecture
1. Inventory the active generation's current.json, immutable shell, ordered cartridges, runtime dependency pins, and explicit exclusions. Count active source bytes and lines separately from archived releases and duplicated source. The owner's 3,000-page estimate is not a measured line count.
2. Use Teleprinter's version-pinned source record (repository, commit, paths, byte hashes, omissions) as a human/AI diagnostic handover. For executable tests consume original Git blobs from an exact local checkout, not text extracted from a formatted printout.
3. Create named capsules by capability, not arbitrary page counts. A capsule declares original source paths and hashes, real dependencies, injected boundaries, fixture provenance, input/output contracts, and pass/fail criteria. An after-cartridge slot is an execution ordering dependency, not proof of runtime dependency closure.
4. Prove each component in isolation against representative healthy and deliberately broken inputs. Then test real dependency pairs and the complete composed application, including physical handset acceptance. A mock is not an integrated proof.
5. Keep offline -> network -> publication ordering from Testcode. No new scheduled or mandatory CI until the pilot runs offline on a machine, with an intentional failing control. Never publish from Testcode. A skipped or absent test is not a pass.

## Proposed laboratory register
| Lab | Boundary | Critical evidence |
|---|---|---|
| native-dock | DOM identity and layout owner | 44px, geometry, hit targets, original listeners, remount |
| satnav-panel | presentation and disclosure | visible Start Walk, close/reopen, no overlapping controls |
| gps-compass | sensor and camera boundary | accuracy, loss/recovery, no duplicate subscriptions |
| walking | route state and guidance | start/stop, deviation, entrance crossing, retained guidance |
| saved-plans | serialization/storage | offline recovery, schema compatibility, malformed input |
| ukpn-viewport | source request/eviction | opt-in, deduplication, stale response, bounded memory |
| layer-controls | native/proxy state | independent OSM/UKPN, consistent state, no unintended enable |
| grid-engine | input and result contract | deterministic fixtures, units, distances, error handling |
| vicinity | selected asset and handoff | correct identity, destination, source attribution |
| composer | immutable assembly | hashes, order, missing/duplicated cartridges, rollback |
| performance | composed browser and data | load latency, heap trend, 30-minute stability |
| export | Teleprinter output | faithful source, provenance, omissions, device limitations |

## Pilot: native control dock
The candidate commit 1059f8ca9ecc36242c2f55e29cc3a3cca754d004 includes the 4,059-byte dock cartridge. The pilot loads those unmodified bytes after checking the exact Git commit, generation, byte count and SHA-256 against the manifest and a fixed source lock. The fixture is intentionally a minimal synthetic DOM, not the real map. It checks the real cartridge against five viewports in Chromium and WebKit, verifies identity and listeners, dimensions, hit targets, state toggles and repeated pageshow remount. It also exercises a corrupted-byte negative control. No external network requests are allowed by the fixture harness.

Run from Testcode with an existing local GridAtlas clone containing the pinned commit, Python and Playwright with both browser binaries already installed:

    python sandbox/capsules/gridatlas-modular-labs/pilot.py --gridatlas ../gridatlas

Print the JSON receipts to an evidence file if needed. Missing browser binaries, missing commit, source mismatch or assertions fail the run. This is not a substitute for PR 141 browser, UKPN or soak tests. No offline browser execution has been performed in this authoring session; do not register this pilot as a green gate.

## Promotion and economics
Record wall time, assertion count, failure reproduction latency, and source bytes loaded. Compare the same defect against the whole-application test, rather than inventing speedup percentages. Add one lab at a time, measuring actual benefit. Promote only through reviewed GridAtlas PRs with before/after equivalence, dependency contract tests, full composition validation and rollback. Do not split large source files merely to reach an arbitrary line count. First establish stable seams and prove the original behaviour.
