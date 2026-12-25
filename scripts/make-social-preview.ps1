<#
  Builds screenshots/social-preview.png (1280x640): the card GitHub shows when the repository is shared.

  It is a REAL screenshot of the interface (screenshots/business-en-light.png, cropped to the opened item) next to plain
  text. Nothing in it is generated or mocked up. Windows PowerShell only (it uses System.Drawing):

      powershell -NoProfile -ExecutionPolicy Bypass -File scripts/make-social-preview.ps1

  GitHub accepts the picture only through Settings > General > Social preview; there is no API for it.
  Re-run this after the business-en-light screenshot is retaken.
#>
Add-Type -AssemblyName System.Drawing
$repo = Split-Path -Parent $PSScriptRoot
$src  = [System.Drawing.Image]::FromFile("$repo\screenshots\business-en-light.png")
$W = 1280; $H = 640
$bmp = New-Object System.Drawing.Bitmap $W, $H
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = 'AntiAlias'; $g.InterpolationMode = 'HighQualityBicubic'
$g.PixelOffsetMode = 'HighQuality'; $g.TextRenderingHint = 'AntiAliasGridFit'
$g.Clear([System.Drawing.ColorTranslator]::FromHtml('#111315'))

# --- the real screenshot: the opened item with its "In a nutshell" block and the evidence matrix ---
$crop = New-Object System.Drawing.Rectangle 493, 520, 620, 600
$ih = 540; $iw = [int]($ih * $crop.Width / $crop.Height)
$ix = $W - 64 - $iw; $iy = [int](($H - $ih) / 2)
$r = 14
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$path.AddArc($ix, $iy, 2*$r, 2*$r, 180, 90)
$path.AddArc($ix + $iw - 2*$r, $iy, 2*$r, 2*$r, 270, 90)
$path.AddArc($ix + $iw - 2*$r, $iy + $ih - 2*$r, 2*$r, 2*$r, 0, 90)
$path.AddArc($ix, $iy + $ih - 2*$r, 2*$r, 2*$r, 90, 90)
$path.CloseFigure()
$g.SetClip($path)
$g.DrawImage($src, (New-Object System.Drawing.Rectangle $ix, $iy, $iw, $ih), $crop, [System.Drawing.GraphicsUnit]::Pixel)
$g.ResetClip()
$pen = New-Object System.Drawing.Pen ([System.Drawing.ColorTranslator]::FromHtml('#3a3f46')), 1
$g.DrawPath($pen, $path)

# --- text ---
function Brush($hex) { New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml($hex)) }
function Font($name, $px, $style) { New-Object System.Drawing.Font $name, $px, $style, ([System.Drawing.GraphicsUnit]::Pixel) }
$g.FillRectangle((Brush '#4db6a0'), 64, 96, 64, 5)
$g.DrawString('AI Opportunity', (Font 'Segoe UI Semibold' 60 'Regular'), (Brush '#f1f1f1'), 60, 118)
$g.DrawString('Radar',          (Font 'Segoe UI Semibold' 60 'Regular'), (Brush '#f1f1f1'), 60, 188)
$g.DrawString('Where is a research hour best spent?', (Font 'Segoe UI' 26 'Regular'), (Brush '#d6d6d6'), 64, 288)
$small = Font 'Segoe UI' 21 'Regular'
$d = '  ' + [string][char]0x00B7 + '  '
$g.DrawString(('Products' + $d + 'AI & tech' + $d + 'Business problems' + $d + 'Trends'), $small, (Brush '#9aa0a6'), 64, 352)
$g.DrawString('Evidence first: what is unknown stays unknown', $small, (Brush '#9aa0a6'), 64, 388)
$g.DrawString(('Local-first' + $d + 'Arabic & English' + $d + 'Light & dark'), $small, (Brush '#9aa0a6'), 64, 424)

$g.Dispose(); $src.Dispose()
$bmp.Save("$repo\screenshots\social-preview.png", [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
"saved " + [math]::Round((Get-Item "$repo\screenshots\social-preview.png").Length / 1KB) + " KB"
