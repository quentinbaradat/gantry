# Strict check: opens the workbook with Excel alerts ON. A file Excel wants to repair shows a dialog,
# so the open never returns: that is reported as NEEDS REPAIR. Only Excel processes started here are killed.
param([string]$Name = 'sample')
$path = Join-Path (Join-Path $PSScriptRoot 'workbooks') "$Name.xlsx"
$before = @(Get-Process EXCEL -ErrorAction SilentlyContinue | ForEach-Object Id)
$code = "`$xl = New-Object -ComObject Excel.Application; `$xl.DisplayAlerts = `$true; `$wb = `$xl.Workbooks.Open('$path'); 'OK ' + `$wb.Worksheets.Count; `$wb.Close(`$false); `$xl.Quit()"
$out = Join-Path $env:TEMP "xlstrict-$Name.txt"
$p = Start-Process powershell -ArgumentList '-NoProfile', '-Command', $code -RedirectStandardOutput $out -PassThru -WindowStyle Hidden
if ($p.WaitForExit(45000)) { "${Name}: " + (Get-Content $out -Raw).Trim() }
else {
  "${Name}: NEEDS REPAIR (Excel is waiting on a dialog)"
  Stop-Process -Id $p.Id -Force
  Get-Process EXCEL -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id } | Stop-Process -Force
}
