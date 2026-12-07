# A05 synthetic data availability contract

Source motivation: https://github.com/Ventusltd/neural-link-between-agents/issues/135#issuecomment-7487210195 (idle does not prove complete coverage). This isolated generic status function does not fetch, route, select tiles, or alter any GridAtlas controller. Exact immutable identities are supplied by the caller; this does not authenticate bytes or establish geographic coverage or safe access.

Run offline: node sandbox/satnav-p1/a05-coverage/coverage.test.mjs

Native Node v22.16.0: original null-input negative control exit 1; corrected test 8,204 assertions exit 0. Source blob 20a4f1a80e05c1d3037f0746053738199ab110ed; test blob c1cab1ba69031a7fe21381f309a0d92a7f8af2c6. Synthetic identities only. Integration, real transport, browser and geographic coverage not established. Explicitly distinguish partial, failed, loading and unavailable states; only all requested exact identities present yields complete. Empty request is unavailable. Contradictory required identities or invalid input are invalid. Counts refer only to requested identities. No production changes.

Neural Link claim: https://github.com/Ventusltd/neural-link-between-agents/issues/135#issuecomment-7487636988
