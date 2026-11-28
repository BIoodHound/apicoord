# WARNING: injects real keyboard/mouse input. Run only on an attended desktop with the spike window in front;
# if the window is not foreground, the keys go to whatever app is (SetForegroundWindow is refused for background callers).
# Usage: powershell -File drive.ps1 -exe <path>\apicoord-spike.exe -log <path>\spike.log
param([string]$exe, [string]$log)
Add-Type @"
using System; using System.Runtime.InteropServices;
public class U {
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr e);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
 [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
 [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
 public static void Key(byte vk, bool ctrl) {
   if (ctrl) keybd_event(0x11, 0, 0, UIntPtr.Zero);
   keybd_event(vk, 0, 0, UIntPtr.Zero); keybd_event(vk, 0, 2, UIntPtr.Zero);
   if (ctrl) keybd_event(0x11, 0, 2, UIntPtr.Zero);
 }
}
"@
$env:SPIKE_LOG = $log
if (Test-Path $log) { Remove-Item $log }
$p = Start-Process -FilePath $exe -PassThru
for ($i=0; $i -lt 60; $i++) { Start-Sleep -Milliseconds 500; if ((Test-Path $log) -and (Select-String -Path $log -Pattern 'REPORT' -Quiet)) { break } }
$p.Refresh(); $h = $p.MainWindowHandle
[U]::ShowWindow($h, 9) | Out-Null
[U]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 500
$r = New-Object U+RECT; [U]::GetWindowRect($h, [ref]$r) | Out-Null
[U]::SetCursorPos($r.L + 200, $r.T + 200) | Out-Null
Start-Sleep -Milliseconds 500
"FOREGROUND_IS_SPIKE=$([U]::GetForegroundWindow() -eq $h)" | Add-Content $log
[U]::Key(0x41, $false); Start-Sleep -Milliseconds 400   # 'a'
"SEND Ctrl+S" | Add-Content $log
[U]::Key(0x53, $true); Start-Sleep -Milliseconds 800    # Ctrl+S
"SEND Ctrl+O" | Add-Content $log
[U]::Key(0x4F, $true); Start-Sleep -Milliseconds 1200   # Ctrl+O
"SEND Ctrl+S (focus on menu bar host: click title area skipped)" | Out-Null
Stop-Process -Id $p.Id
Get-Content $log
