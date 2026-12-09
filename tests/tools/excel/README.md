# Excel checks (local only, not in CI)

These need real Microsoft Excel on Windows (COM automation); they check that exported workbooks open without repair.
`node xl.mjs [sample|big|long|empty]` exports a workbook from `dist/gantt.html` (or `GANTT_URL`) into `workbooks/`.
`xlcheck.ps1 -Name sample` opens it and prints each sheet to PDF; `xlstrict.ps1 -Name sample` fails if Excel asks to repair it.
`python mkbroken.py` writes `broken1..3.xlsx`, deliberately damaged copies of `sample.xlsx`, to prove `xlstrict.ps1` catches defects.
