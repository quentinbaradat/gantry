# Plans in a page

A plan sits between paragraphs like an image. The path in `data-src` is relative to the
`docs/` folder, wherever this page is (this one is in `docs/guide/`).

<div class="gantt-view" data-src="plans/customer-portal.gantt.json" data-max-height="480px"></div>

The second plan is a file saved by the original single-file app (format 1): the viewer
still reads it. It starts folded, and fitted to the width.

<div class="gantt-view" data-src="plans/original-app-v1.gantt.json" data-collapsed="all" data-zoom="fit"></div>

A small plan can also be written in the page itself, in a `<template>` element (not a
`<script type="application/json">`: Material's instant navigation runs every script of
the new page as JavaScript):

<div class="gantt-view" data-toolbar="false" data-grid="false" data-search-exclude>
<template>
{
  "format": "gantt-planner",
  "version": 2,
  "name": "Release checklist",
  "start": "2026-03-02",
  "tasks": [
    {"id": "a", "name": "Freeze", "start": "2026-03-02", "end": "2026-03-04"},
    {"id": "b", "name": "Test", "start": "2026-03-05", "end": "2026-03-11"},
    {"id": "c", "name": "Release", "kind": "milestone", "start": "2026-03-12", "end": "2026-03-12"}
  ],
  "dependencies": [{"id": "d1", "from": "a", "to": "b"}, {"id": "d2", "from": "b", "to": "c"}]
}
</template>
</div>

Text after the plans.
