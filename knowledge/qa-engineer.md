# Knowledge: qa-engineer (the game 'apicoord')

<!-- Curated by the auditor, applied by the orchestrator. Format: [id] (confidence) lesson {evidence}. Edit by hand if you disagree; raise confidence to make a lesson a rule. -->

- [K008] (0.50) Perf is verified by a manual run on the target Windows laptop (release build), recorded in the increment report; a p95 miss on any fixture is a blocking failure, not a note {apicoord:i1-design-gate1}
- [K009] (0.50) Save tests assume no prompts: unedited Save/Save As is byte-identical; edited mixed-EOL saves majority EOL with a status-bar note; the language override survives Save As and resets on opening another file {apicoord:i1-design-gate1}
- [K013] (0.50) apicoord: the OAS 3.1 schema (2022-10-07) doesn't validate Schema Object contents, so schema-invalid fixtures and validation tests must put the violation outside components.schemas / media-type schema (e.g. a missing info.version or a bad parameter 'in') {apicoord:M1-T005}
- [K012] (0.40) Place task tests under the project's documented test path (apicoord: src/__tests__/tasks/task_<id>/ at the root), not under a leftover default-stack directory such as frontend/, even if the runner would still collect it {apicoord:M1-T014, apicoord:M1-T004}
