# Opens a workbook in real Excel (no repair allowed), reports its structure, and prints each sheet to PDF.
param([string]$Name = 'sample')
$dir = Join-Path $PSScriptRoot 'workbooks'
$path = Join-Path $dir "$Name.xlsx"
$xl = New-Object -ComObject Excel.Application
$xl.Visible = $false; $xl.DisplayAlerts = $false
try {
  # CorruptLoad = 0 (xlNormalLoad): a file that needs repairing raises an error instead of being silently fixed
  $wb = $xl.Workbooks.Open($path)
  "opened: $($wb.Name)  caption: $($xl.ActiveWindow.Caption)  sheets: $($wb.Worksheets.Count)"
  foreach ($ws in $wb.Worksheets) {
    $u = $ws.UsedRange
    "  [$($ws.Name)] used=$($u.Address($false,$false)) cf=$($ws.Cells.FormatConditions.Count) filter=$($ws.AutoFilterMode) outline=$($ws.Outline.SummaryRow) titles=$($ws.PageSetup.PrintTitleRows)|$($ws.PageSetup.PrintTitleColumns)"
    $pdf = Join-Path $dir "$Name-$($ws.Index).pdf"
    $ws.ExportAsFixedFormat(0, $pdf)
  }
  $g = $wb.Worksheets.Item(2)
  "  planning D7: value=$($g.Range('D7').Value2) text=$($g.Range('D7').Text) | G8 text=$($g.Range('G8').Text) | freeze=$($xl.ActiveWindow.FreezePanes)"
  $wb.Close($false)
} catch { "ERROR: $($_.Exception.Message)" }
finally { $xl.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl) }
