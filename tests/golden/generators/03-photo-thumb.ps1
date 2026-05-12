# Generates tests/golden/03-photo-thumb.jpg — 256×256 photographic
# input with smooth gradients + seeded RGB noise + JPEG compression
# artefacts.
#
# The seed (12345) is fixed so the output is bit-stable across runs on
# the same Windows build. JPEG quality is pinned to 75 to avoid the
# system default drifting between Windows releases.

Add-Type -AssemblyName System.Drawing

$out = Join-Path $PSScriptRoot '..\03-photo-thumb.jpg'

$rng = New-Object System.Random 12345
$bmp = New-Object System.Drawing.Bitmap 256, 256, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)

# Lock bits + write pixel buffer directly — SetPixel is ~50× slower.
$rect = New-Object System.Drawing.Rectangle 0, 0, 256, 256
$data = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::WriteOnly, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
$stride = $data.Stride
$buf = New-Object byte[] ($stride * 256)

for ($y = 0; $y -lt 256; $y++) {
    for ($x = 0; $x -lt 256; $x++) {
        $b = [int]([Math]::Min(255, (255 - $x) + $rng.Next(0, 30)))
        $g = [int]([Math]::Min(255, $y + $rng.Next(0, 30)))
        $r = [int]([Math]::Min(255, $x + $rng.Next(0, 30)))
        $o = ($y * $stride) + ($x * 3)
        $buf[$o]     = [byte]$b
        $buf[$o + 1] = [byte]$g
        $buf[$o + 2] = [byte]$r
    }
}
[System.Runtime.InteropServices.Marshal]::Copy($buf, 0, $data.Scan0, $buf.Length)
$bmp.UnlockBits($data)

$jpegEncoder = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() |
    Where-Object { $_.MimeType -eq 'image/jpeg' }
$params = New-Object System.Drawing.Imaging.EncoderParameters 1
$qualityParam = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), 75L
$params.Param[0] = $qualityParam

$bmp.Save($out, $jpegEncoder, $params)
$params.Dispose()
$qualityParam.Dispose()
$bmp.Dispose()
Write-Host "wrote $out"
