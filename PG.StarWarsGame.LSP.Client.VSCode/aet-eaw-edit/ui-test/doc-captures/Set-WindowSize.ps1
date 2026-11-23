<#
.SYNOPSIS
    Sizes the documentation capture window from outside: the driver cannot size an Electron window.

.DESCRIPTION
    Finds the VS Code window whose title contains TitlePart on the desktop this script runs on and sets its
    outer size without activating it. The caller reads the page's own size afterwards and corrects the
    difference.
#>
param(
    [Parameter(Mandatory)] [string] $TitlePart,
    [Parameter(Mandatory)] [int] $Width,
    [Parameter(Mandatory)] [int] $Height
)

$ErrorActionPreference = 'Stop'

Add-Type -Namespace AetDoc -Name Window -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int x, int y, int cx, int cy, uint flags);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
[DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr hWnd);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder text, int count);
[DllImport("user32.dll")] static extern bool EnumWindows(EnumProc proc, IntPtr lParam);
delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
public static string Title(IntPtr hWnd) {
    var text = new System.Text.StringBuilder(512);
    GetWindowText(hWnd, text, text.Capacity);
    return text.ToString();
}
public static IntPtr[] Titled(string part) {
    var found = new System.Collections.Generic.List<IntPtr>();
    EnumWindows((hWnd, l) => { if (IsWindowVisible(hWnd) && Title(hWnd).Contains(part)) found.Add(hWnd); return true; }, IntPtr.Zero);
    return found.ToArray();
}
'@

# Not through Get-Process and its MainWindowTitle: on a desktop of its own VS Code's process also has a
# visible, untitled input indicator window of Windows, and that one is taken for its main window.
$handle = [IntPtr]::Zero
$owner = [uint32]0
foreach ($candidate in [AetDoc.Window]::Titled($TitlePart)) {
    [void][AetDoc.Window]::GetWindowThreadProcessId($candidate, [ref]$owner)
    if ((Get-Process -Id $owner -ErrorAction SilentlyContinue).ProcessName -eq 'Code') {
        $handle = $candidate
        break
    }
}
if ($handle -eq [IntPtr]::Zero) { throw "No VS Code window whose title contains '$TitlePart'" }

$SW_SHOWNOACTIVATE = 4
$SWP_NOZORDER = 0x0004
$SWP_NOACTIVATE = 0x0010
# A minimised or maximised window cannot be sized; it is restored without being activated.
if ([AetDoc.Window]::IsIconic($handle) -or [AetDoc.Window]::IsZoomed($handle)) {
    [void][AetDoc.Window]::ShowWindow($handle, $SW_SHOWNOACTIVATE)
}
if (-not [AetDoc.Window]::SetWindowPos($handle, [IntPtr]::Zero, 0, 0, $Width, $Height, $SWP_NOZORDER -bor $SWP_NOACTIVATE)) {
    throw "SetWindowPos failed for process $owner"
}
Write-Output "$owner $([AetDoc.Window]::Title($handle))"
