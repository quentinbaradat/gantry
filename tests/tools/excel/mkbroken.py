# Control files for the strict Excel check: the same workbook with one subtle defect each.
import zipfile, os
here = os.path.dirname(os.path.abspath(__file__))
src = zipfile.ZipFile(os.path.join(here, 'workbooks', 'sample.xlsx'))
def variant(name, part, old, new):
    out = zipfile.ZipFile(os.path.join(here, 'workbooks', name + '.xlsx'), 'w', zipfile.ZIP_DEFLATED)
    for n in src.namelist():
        d = src.read(n)
        if n.endswith(part):
            assert old in d, (name, 'anchor missing')
            d = d.replace(old, new, 1)
        out.writestr(n, d)
    out.close()
variant('broken1', 'sheet2.xml', b'</mergeCells>', b'<mergeCell ref="A4:J5"/></mergeCells>')      # overlapping merges
variant('broken2', 'sheet3.xml', b'<autoFilter', b'<sheetData/><autoFilter')                       # element out of order
variant('broken3', 'styles.xml', b'<fills count', b'<bogus/><fills count')                         # unknown element in styles
print('ok')
