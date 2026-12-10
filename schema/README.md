# JSON Schemas of the plan file format

One schema per major version of the `gantt-planner` format. The specification is [docs/FORMAT.md](../docs/FORMAT.md); a schema checks the structure of a file, and the rules it cannot express (unique ids, cycles, date order…) are in the specification.

| File                          | Format                  | Written by           |
| ----------------------------- | ----------------------- | -------------------- |
| `gantt-planner-4.schema.json` | 4 (all minor revisions) | Gantry 1.2 and later |
| `gantt-planner-3.schema.json` | 3                       | Gantry 1.1           |
| `gantt-planner-2.schema.json` | 2                       | Gantry 1.0           |

Format 1, written by the original single-file app, never had a schema.

Each schema's `$id` is its address under the base URL that `SCHEMA_BASE` holds in `src/core/format.ts`; files written by Gantry start with `"$schema"` set to the format 4 one. Readers never fetch it. The build copies `gantt-planner-4.schema.json` to `dist/gantt.schema.json`, the release asset; these files are the only copies.
