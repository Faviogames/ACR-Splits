# Build the Windows icon from the symbol-only PNG exported from logo.svg.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$source = [Drawing.Image]::FromFile((Join-Path $PSScriptRoot 'ui/assets/laps-online-logo-v2.png'))
$frames = @()
try {
  foreach ($size in @(16,24,32,48,64,128,256)) {
    $bitmap = [Drawing.Bitmap]::new($size,$size,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $graphics = [Drawing.Graphics]::FromImage($bitmap)
    $stream = [IO.MemoryStream]::new()
    try {
      $graphics.Clear([Drawing.Color]::Transparent)
      $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $graphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::HighQuality
      $scale = [Math]::Min($size / [double]$source.Width,$size / [double]$source.Height)
      $width = [int][Math]::Round($source.Width * $scale)
      $height = [int][Math]::Round($source.Height * $scale)
      $rect = [Drawing.Rectangle]::new([int](($size-$width)/2),[int](($size-$height)/2),$width,$height)
      $graphics.DrawImage($source,$rect)
      $bitmap.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
      $frames += @{Size=$size;Bytes=$stream.ToArray()}
    } finally {$stream.Dispose();$graphics.Dispose();$bitmap.Dispose()}
  }
} finally {$source.Dispose()}
$output = [IO.File]::Create((Join-Path $PSScriptRoot 'ui/assets/app.ico'))
$writer = [IO.BinaryWriter]::new($output)
try {
  $writer.Write([uint16]0);$writer.Write([uint16]1);$writer.Write([uint16]$frames.Count)
  $offset = 6+16*$frames.Count
  foreach ($frame in $frames) {
    $dimension = if($frame.Size -eq 256){0}else{$frame.Size}
    $writer.Write([byte]$dimension);$writer.Write([byte]$dimension)
    $writer.Write([byte]0);$writer.Write([byte]0);$writer.Write([uint16]1);$writer.Write([uint16]32)
    $writer.Write([uint32]$frame.Bytes.Length);$writer.Write([uint32]$offset)
    $offset += $frame.Bytes.Length
  }
  foreach ($frame in $frames) {$writer.Write([byte[]]$frame.Bytes)}
} finally {$writer.Dispose();$output.Dispose()}
