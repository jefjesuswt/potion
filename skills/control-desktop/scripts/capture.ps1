<#
.SYNOPSIS
Captura la ventana de Potion en Windows y guarda el PNG en EVIDENCE_DIR.
Imprime únicamente la ruta del archivo generado (para evidence_attach).
#>
param(
    [string]$Name = "desktop",
    [string]$Title = "Potion",
    [string]$OutDir = $(if ($env:EVIDENCE_DIR) { $env:EVIDENCE_DIR } else { ".potion/runs/manual" })
)

$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;

public static class PotionWinCap {
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }

    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint nFlags);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);
}
"@

[void][PotionWinCap]::SetProcessDPIAware()

$procs = Get-Process | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero -and $_.MainWindowTitle }
$target = $procs | Where-Object { $_.MainWindowTitle -eq $Title } | Select-Object -First 1
if (-not $target) {
    $target = $procs | Where-Object { $_.MainWindowTitle -like "*$Title*" } | Select-Object -First 1
}
if (-not $target) {
    [Console]::Error.WriteLine("control-desktop: no hay ninguna ventana abierta con título '$Title'")
    exit 1
}

$hwnd = $target.MainWindowHandle
$rect = New-Object PotionWinCap+RECT
$dwmOk = [PotionWinCap]::DwmGetWindowAttribute($hwnd, 9, [ref]$rect, [System.Runtime.InteropServices.Marshal]::SizeOf($rect)) -eq 0
if (-not $dwmOk) {
    if (-not [PotionWinCap]::GetWindowRect($hwnd, [ref]$rect)) {
        [Console]::Error.WriteLine("control-desktop: no se pudo leer el tamaño de la ventana '$($target.MainWindowTitle)'")
        exit 1
    }
}

$w = $rect.Right - $rect.Left
$h = $rect.Bottom - $rect.Top
if ($w -le 0 -or $h -le 0) {
    [Console]::Error.WriteLine("control-desktop: la ventana está minimizada o sin área visible (${w}x${h})")
    exit 1
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$outFile = Join-Path $OutDir "$Name-$stamp.png"

$bmp = New-Object System.Drawing.Bitmap($w, $h)
$g = [System.Drawing.Graphics]::FromImage($bmp)
try {
    $hdc = $g.GetHdc()
    $ok = [PotionWinCap]::PrintWindow($hwnd, $hdc, 2)
    $g.ReleaseHdc($hdc)
    if (-not $ok) {
        $g.CopyFromScreen($rect.Left, $rect.Top, 0, 0, (New-Object System.Drawing.Size($w, $h)))
    }
    $bmp.Save($outFile, [System.Drawing.Imaging.ImageFormat]::Png)
} finally {
    $g.Dispose()
    $bmp.Dispose()
}

Write-Output $outFile
