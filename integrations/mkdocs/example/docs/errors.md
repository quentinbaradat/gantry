# When a plan cannot be shown

The viewer shows the reason in place of the plan, and the rest of the page works as usual.

A file that does not exist:

<div class="gantt-view" id="missing" data-src="plans/does-not-exist.gantt.json"></div>

A plan with a dependency loop (the editor would not have saved it; a hand edit did):

<div class="gantt-view" id="loop" data-src="plans/broken/loop.gantt.json"></div>

A plan saved by a newer version of the editor than the site's viewer:

<div class="gantt-view" id="newer" data-src="plans/broken/newer.gantt.json"></div>
