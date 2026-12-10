# Sprints

A plan with planning increments (PIs) and sprints: they show as two rows under the dates,
and a click on one zooms the chart to it. The **PI** and **Sprint** columns are computed
(the iteration that holds a task's end date) and hidden by default; `data-columns` shows
them.

<div class="gantt-view" data-src="plans/sprints.gantt.json" data-columns="name,owner,end,effort,sprint" data-zoom="week"></div>

The same plan, filtered on two sprints with `data-filter` (the reader can change the
filter, or clear it):

<div class="gantt-view" data-src="plans/sprints.gantt.json" data-filter="sprint=1.2|1.3"></div>
