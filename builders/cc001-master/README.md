# SatNav Python master and generated workers

The master emits readable Python files from a reviewed job queue. It does not ask workers to invent code, launch other workers, deploy, or update GitHub. Use a fresh TestCode checkout and a separate temporary state directory. Works with Python 3.10+ on Linux; process groups are used for timeouts.

```sh
python builders/cc001-master/master.py builders/cc001-master/example-queue.json --workspace . --state /tmp/cc001-master-state
python builders/cc001-master/master.py builders/cc001-master/example-queue.json --workspace . --state /tmp/cc001-master-state --execute
python builders/cc001-master/master.py builders/cc001-master/example-queue.json --workspace . --state /tmp/cc001-master-state --pause
python builders/cc001-master/master.py builders/cc001-master/example-queue.json --workspace . --state /tmp/cc001-master-state --resume --execute
```

Default is plan-only. Pause is checked before starting the next worker. Ordinary completed jobs are not repeated: unchanged input and tool digests select the same job, and receipt SHA-256 is checked. A blocked or interrupted job stays explicit and is not a pass. An interrupted lock must be reviewed before removing it. Full stdout stays in each worker's log; the master emits a compact state summary.

To extend the national sweep, use the pinned plan from fixtures/cc001-national/build_national_batches.py. Use build_queue.py to select no more than 20 nominated batches per queue, then master.py to generate workers. Execution for road jobs additionally needs --allow-road-network, --gridatlas pointing to a separate clean RN11 checkout with locked Node dependencies, and respects --limit per invocation (default 1). Per batch cap: 100 cells and 8 MB, no quarantined cells. The worker runs the existing native headless evaluator, not its own road rules.

First built-in queue is offline turn-guidance generation for the real walking and driving canaries. The next road queue is prepared from verified coverage, not a list of invented itineraries. No nationwide completion, browser delivery or production change is implied.
