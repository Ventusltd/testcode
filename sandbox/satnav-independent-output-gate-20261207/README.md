# Independent synthetic output gate
7 December 2026. Comparison utility only, not a routing engine or integration approval.
Pinned Testcode base: a8a215982b13d6e2f6019b40bf0bef5755719773.
Local Node v22.16.0: node --test acceptance.test.mjs, exit 0, 12 pass / 0 fail / 0 skip.
Local git blob hashes: acceptance.mjs 8255b656bf34c89b5cada2a995cd6d1005a85449; acceptance.test.mjs cb593cea95014daddc2c43c837ba8f4de3aa375e.
Synthetic oracle uses abstract node IDs, mapped distance, left/right label and revision. Negative controls reject invented shortcuts, direct bearings mislabeled as mapped, stale revision, wrong maneuver, nonfinite distances and unavailable results carrying false guidance. The tests exercise the checker with fabricated output, not any agent's actual route provider. A candidate-specific adapter and independent fixture oracle must be reviewed before use as a selection gate. No geographic data, GPS, browser, access mapping or production changes; no new production navigation engine. Browser gates remain separate and mandatory for applicable product work.
