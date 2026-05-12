# Generates tests/golden/01-logo-flat.png — 256×256 flat-color logo
# with NO anti-aliasing. Four distinct colours so k-means k=8 leaves
# the unused centroids as near-duplicates that AA rejection prunes.
#
# Determinism: System.Drawing on a given Windows build emits
# byte-identical PNGs for identical input. Re-run only when the test
# bar moves intentionally.

Add-Type -AssemblyName System.Drawing

$out = Join-Path $PSScriptRoot '..\01-logo-flat.png'

$bmp = New-Object System.Drawing.Bitmap 256, 256, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::None
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor

$g.Clear([System.Drawing.Color]::White)
$g.FillRectangle([System.Drawing.Brushes]::Red, 20, 20, 80, 80)
$g.FillEllipse([System.Drawing.Brushes]::Blue, 120, 20, 100, 100)
$tri = @(
    (New-Object System.Drawing.Point 50, 240),
    (New-Object System.Drawing.Point 130, 130),
    (New-Object System.Drawing.Point 210, 240)
)
$g.FillPolygon([System.Drawing.Brushes]::Yellow, $tri)

$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$bmp.Dispose()
Write-Host "wrote $out"
