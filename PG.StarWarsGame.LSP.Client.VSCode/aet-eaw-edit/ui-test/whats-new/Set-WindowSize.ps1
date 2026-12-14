<#
.SYNOPSIS
    Sizes a VS Code window from outside, since the driver cannot: Chromedriver's window commands are not
    implemented for Electron ("Browser.getWindowForTarget wasn't found").

.DESCRIPTION
    Finds the first visible window of a Code process whose title contains TitlePart, restores it if
    maximized, and sets its outer size. The caller reads the page's own size afterwards and corrects the
    difference. The windows are read one by one, on the desktop this script runs on: a process's "main
    window" is its first visible one, and on the UI tests' own desktop (offDesktop.ps1) that is an
    untitled helper window, so the process's main window title is empty there.
#>
param(
    [Parameter(Mandatory)] [string] $TitlePart,
    [Parameter(Mandatory)] [int] $Width,
    [Parameter(Mandatory)] [int] $Height
)

$ErrorActionPreference = 'Stop'

Add-Type -Namespace AetUi -Name Win32 -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int x, int y, int cx, int cy, uint flags);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
[DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc callback, IntPtr lParam);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder text, int count);
'@

$codes = @((Get-Process Code -ErrorAction SilentlyContinue).Id)
$script:window = $null
$each = [AetUi.Win32+EnumProc] {
    param($hWnd, $lParam)
    $owner = 0
    [void][AetUi.Win32]::GetWindowThreadProcessId($hWnd, [ref]$owner)
    if ($codes -notcontains $owner -or -not [AetUi.Win32]::IsWindowVisible($hWnd)) { return $true }
    $text = [System.Text.StringBuilder]::new(512)
    [void][AetUi.Win32]::GetWindowText($hWnd, $text, 512)
    if ($text.ToString() -notlike "*$TitlePart*") { return $true }
    $script:window = [pscustomobject]@{ Id = $owner; MainWindowHandle = $hWnd; MainWindowTitle = $text.ToString() }
    return $false
}
[void][AetUi.Win32]::EnumWindows($each, [IntPtr]::Zero)
$window = $script:window
if (-not $window) { throw "No VS Code window whose title contains '$TitlePart'" }

$SW_RESTORE = 9
$SWP_NOZORDER = 0x0004
$SWP_SHOWWINDOW = 0x0040
[void][AetUi.Win32]::ShowWindow($window.MainWindowHandle, $SW_RESTORE)
if (-not [AetUi.Win32]::SetWindowPos($window.MainWindowHandle, [IntPtr]::Zero, 0, 0, $Width, $Height, $SWP_NOZORDER -bor $SWP_SHOWWINDOW)) {
    throw "SetWindowPos failed for process $($window.Id)"
}
Write-Output "$($window.Id) $($window.MainWindowTitle)"
