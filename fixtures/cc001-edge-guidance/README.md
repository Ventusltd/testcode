# CC-001 directed-road replay and turn guidance

The product goal is an independently usable speedometer in native GridAtlas SatNav plus accelerated, simulated navigation coverage of every eligible directed mapped road segment in the pinned UK federation. No claim of every origin/destination combination, physical navigation, or completion of the national run. Driving and walking eligibility are independent; a driving refusal is never replaced with a walking route. Credit RN08–14, Codex, Compass, VEDIC, Kuiper and federation maintainers.

Base GridAtlas ccd2f41a1a3be4c6e98ae9b36de9e905f7778bdf with npm ci --ignore-scripts. Copy both .mjs drivers into that checkout root. Generate the manifest-compatible plan using fixtures/cc001-national/build_national_batches.py and the pinned federation manifest/index. The Python driver below accepts either the plan summary's sampled canaries or one object selected from its batches; max 100 cells and 8 MB per run. Save each receipt and never overwrite a prior result.

    python run_edge_batch.py /path/to/gridatlas /path/to/gridatlas/replay_edges.mjs /path/to/national-summary.json /tmp/edge-receipt.json
    node export_guidance_routes.mjs /path/to/national-summary.json /tmp/guidance-routes.json
    python build_turn_guidance.py /tmp/guidance-routes.json /tmp/guidance-preview.json

In the six-cell pilot, Python ran the existing GridAtlas route follower at 20,000 km/h virtual time on 7,386 walking and 5,056 driving directed edges; endpoint and stale-fix checks all passed. Count only midpoint-owned eligible edges, record observed seam edges and turn decisions, and retain blocked topologies separately. This is not end-to-end route recovery at every junction: next expand seam closure, route switching behavior, and the paired wall-clock browser runs.

The Python instruction builder generated a right turn onto a mapped path and a left turn at a separate mapped driving junction. Decisions are sourced from the mode-specific graph and given as coordinate/distance instruction plans; geometric bends without a mapped choice do not become spoken turns. Refuse unresolved or mismatched modes and preserve prototype status. Do not interpret the resulting plan as a physical arrival, map speed limit or access assurance. Nothing deployed.
