# What the tests need from Windows itself:  desk.ps1 picture <file> | size <across> <down> | minimise | big | close | windows | front | tray click|menu|close | quiet | note | links | startmenu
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
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr w);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr w);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint what, uint x, uint y, uint data, IntPtr more);
  [DllImport("ntdll.dll")] static extern int NtUpdateWnfStateData(ref ulong name, ref uint data, int size, IntPtr t, IntPtr s, uint stamp, bool check);
  public static int Loud() { ulong name = 0x0D83063EA3BF1C75UL; uint off = 0; return NtUpdateWnfStateData(ref name, ref off, 4, IntPtr.Zero, IntPtr.Zero, 0, false); }
  public static string Front() { var w = GetForegroundWindow(); var t = new StringBuilder(300); GetWindowText(w, t, 300); return w + " " + t; }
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
  "big" { foreach ($w in $all) { $null = [Desk]::ShowWindow($w, 3) } }
  "close" { foreach ($w in $all) { $null = [Desk]::PostMessage($w, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) } }
  "tray" { # what Windows itself sends when the icon by the clock is pressed, and then keys for its menu
    if ($A -eq "close") { Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait("{UP}"); Start-Sleep -Milliseconds 300; [System.Windows.Forms.SendKeys]::SendWait("{ENTER}"); return }
    $host1 = [Desk]::FindWindow("Electron_NotifyIconHostWindow", $null); if ($host1 -eq [IntPtr]::Zero) { "no icon"; return }; $press = if ($A -eq "menu") { 0x204, 0x205 } else { 0x201, 0x202 }
    foreach ($m in $press) { foreach ($id in 1..6) { $null = [Desk]::PostMessage($host1, 0x8001, [IntPtr]$id, [IntPtr]$m) } }; "pressed"
  }
  "front" { "$([Desk]::Front()) | $(@($all | Where-Object { [Desk]::IsIconic($_) }).Count) minimised" }
  "quiet" { "switched off, answer $([Desk]::Loud())" }   # Do not disturb holds notifications back, and GitHub's PC has it on
  "note" { Add-Type -AssemblyName System.Windows.Forms; $s = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $null = [Desk]::SetCursorPos($s.Width - 220, $s.Height - 200); Start-Sleep -Milliseconds 400; [Desk]::mouse_event(2, 0, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 80; [Desk]::mouse_event(4, 0, 0, 0, [IntPtr]::Zero); "pressed where the notification is" }
  "links" { $sh = New-Object -ComObject WScript.Shell; Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu\Programs" -Filter *lug*.lnk | ForEach-Object { "Start menu: $($_.Name) opens $($sh.CreateShortcut($_.FullName).TargetPath)" } }
  "startmenu" { Start-Process "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Plug Browser.lnk"; Start-Sleep -Seconds 4; [Desk]::Front() }
  "restore" { foreach ($w in $all) { $null = [Desk]::ShowWindow($w, 9) } }
  "windows" { foreach ($w in $all) { $box = New-Object Desk+Box; $null = [Desk]::GetWindowRect($w, [ref]$box); "$($box.right - $box.left)x$($box.bottom - $box.top)" } }
}
