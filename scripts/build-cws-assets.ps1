# Generates pixel-exact 24-bit RGB (no alpha) PNG assets required by Chrome Web Store
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $root "dist\store-assets"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$bgColor = [System.Drawing.Color]::FromArgb(7, 13, 18) # #070d12 obsidian

function Save-FittedPng24 {
  param(
    [string]$SourcePath,
    [string]$DestPath,
    [int]$TargetW,
    [int]$TargetH,
    [string]$Mode = "contain" # "contain" or "cover"
  )

  $src = [System.Drawing.Image]::FromFile($SourcePath)
  $bmp = New-Object System.Drawing.Bitmap($TargetW, $TargetH, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  try {
    $g.Clear($bgColor)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality

    $srcRatio = $src.Width / $src.Height
    $dstRatio = $TargetW / $TargetH

    if ($Mode -eq "cover") {
      if ($srcRatio -gt $dstRatio) {
        $drawH = $TargetH
        $drawW = [int][Math]::Round($TargetH * $srcRatio)
      } else {
        $drawW = $TargetW
        $drawH = [int][Math]::Round($TargetW / $srcRatio)
      }
    } else {
      if ($srcRatio -gt $dstRatio) {
        $drawW = $TargetW
        $drawH = [int][Math]::Round($TargetW / $srcRatio)
      } else {
        $drawH = $TargetH
        $drawW = [int][Math]::Round($TargetH * $srcRatio)
      }
    }

    $offsetX = [int][Math]::Round(($TargetW - $drawW) / 2)
    $offsetY = [int][Math]::Round(($TargetH - $drawH) / 2)

    $destRect = New-Object System.Drawing.Rectangle($offsetX, $offsetY, $drawW, $drawH)
    $g.DrawImage($src, $destRect)
    $bmp.Save($DestPath, [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $g.Dispose()
    $bmp.Dispose()
    $src.Dispose()
  }

  $check = [System.Drawing.Image]::FromFile($DestPath)
  Write-Output ("OK  {0} => {1}x{2} ({3})" -f (Split-Path -Leaf $DestPath), $check.Width, $check.Height, $check.PixelFormat)
  $check.Dispose()
}

$banner = Join-Path $root "assets\banner.jpg"
$preview = Join-Path $root "assets\preview.jpg"

Save-FittedPng24 -SourcePath $banner  -DestPath (Join-Path $outDir "screenshot-1-hero-1280x800.png") -TargetW 1280 -TargetH 800 -Mode "contain"
Save-FittedPng24 -SourcePath $preview -DestPath (Join-Path $outDir "screenshot-2-ui-1280x800.png")   -TargetW 1280 -TargetH 800 -Mode "contain"
Save-FittedPng24 -SourcePath $banner  -DestPath (Join-Path $outDir "promo-small-440x280.png")        -TargetW 440  -TargetH 280 -Mode "cover"
Save-FittedPng24 -SourcePath $banner  -DestPath (Join-Path $outDir "promo-marquee-1400x560.png")     -TargetW 1400 -TargetH 560 -Mode "contain"
