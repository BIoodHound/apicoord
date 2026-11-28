# Knowledge: qa-engineer (the game 'apicoord')

<!-- Curated by the auditor, applied by the orchestrator. Format: [id] (confidence) lesson {evidence}. Edit by hand if you disagree; raise confidence to make a lesson a rule. -->

- [K012] (0.90) Place task tests under the project's documented test path (apicoord: src/__tests__/tasks/task_<id>/ at the root), not under a leftover default-stack directory such as frontend/, even if the runner would still collect it {apicoord:M1-T014, apicoord:M1-T004, apicoord:M1-T009, apicoord:M1-T012, apicoord:M1-T011, apicoord:M1-T010, apicoord:M1-T013}
- [K008] (0.80) Perf is verified by a manual run on the target Windows laptop (release build), recorded in the increment report; a p95 miss on any fixture is a blocking failure, not a note {apicoord:i1-design-gate1, apicoord:M1-T009, apicoord:M1-T010, apicoord:M1-T011}
- [K013] (0.70) apicoord: the OAS 3.1 schema (2022-10-07) doesn't validate Schema Object contents, so schema-invalid fixtures and validation tests must put the violation outside components.schemas / media-type schema (e.g. a missing info.version or a bad parameter 'in') {apicoord:M1-T005, apicoord:M1-T011}
- [K009] (0.50) Save tests assume no prompts: unedited Save/Save As is byte-identical; edited mixed-EOL saves majority EOL with a status-bar note; the language override survives Save As and resets on opening another file {apicoord:i1-design-gate1}
- [K014] (0.30) apicoord: for open-time perf criteria with a lazy-loaded editor chunk, the manual recipe must record both the cold (first open, chunk load included) and warm timings {apicoord:M1-T009}
