# What the tests need from Windows itself:  desk.ps1 picture <file> | size <across> <down> | minimise | close | windows
param([string]$What, [string]$A, [string]$B)
$ErrorActionPreference = "Stop"
Add-Type @"
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class Desk {
  delegate bool Each(IntPtr w, IntPtr x);
  [StructLayout(LayoutKind.Sequential)] public struct Box { public int left, top, right, bottom; }
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr x);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr w, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr w, out Box b);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr w, int x, int y, int cx, int cy, bool draw);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr w, int how);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr w, uint m, IntPtr a, IntPtr b);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  public static IntPtr[] Mine() {
    var found = new List<IntPtr>();
    EnumWindows((w, x) => { var t = new StringBuilder(300); var c = new StringBuilder(200); GetWindowText(w, t, 300); GetClassName(w, c, 200);
      if (IsWindowVisible(w) && t.ToString() == "Plug Browser" && c.ToString().StartsWith("Chrome_WidgetWin")) found.Add(w); return true; }, IntPtr.Zero);
    return found.ToArray();
  }
}
"@
$null = [Desk]::SetProcessDPIAware()
$all = @([Desk]::Mine())
switch ($What) {
  "picture" {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $s = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp = New-Object System.Drawing.Bitmap $s.Width, $s.Height
    [System.Drawing.Graphics]::FromImage($bmp).CopyFromScreen(0, 0, 0, 0, $bmp.Size); $bmp.Save($A, [System.Drawing.Imaging.ImageFormat]::Png)
  }
  "size" { foreach ($w in $all) { $null = [Desk]::ShowWindow($w, 9); $null = [Desk]::MoveWindow($w, 40, 40, [int]$A, [int]$B, $true) } }
  "minimise" { foreach ($w in $all) { $null = [Desk]::ShowWindow($w, 6) } }
  "close" { foreach ($w in $all) { $null = [Desk]::PostMessage($w, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) } }
  "windows" { foreach ($w in $all) { $box = New-Object Desk+Box; $null = [Desk]::GetWindowRect($w, [ref]$box); "$($box.right - $box.left)x$($box.bottom - $box.top)" } }
}
