# Generates tests/golden/02-aa-edges.png — same shapes as 01 but with
# anti-aliasing on. Exercises the AA-rejection pass: every shape edge
# gets a 1-2px gradient that, untreated, would spawn dozens of micro
# regions.

Add-Type -AssemblyName System.Drawing

$out = Join-Path $PSScriptRoot '..\02-aa-edges.png'

$bmp = New-Object System.Drawing.Bitmap 256, 256, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic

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
