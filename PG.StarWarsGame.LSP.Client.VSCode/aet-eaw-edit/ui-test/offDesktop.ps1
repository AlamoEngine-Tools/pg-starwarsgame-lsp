# Runs one command line on a desktop of its own in this Windows session and waits for it.
#
# The UI tests start a fresh VS Code for every spec, and each new window takes the foreground: over a full
# run that is some 190 windows taking the keyboard and the mouse away from whoever is at the machine. A
# window on another desktop can never become the foreground window of the desktop the user works on.
# The desktop belongs to the same window station, so the clipboard is the user's, and measured on
# 2026-11-29: the render loop, webview layout and the clipboard specs work there as on the user's desktop.
#
# The child's standard handles are this script's, so its output reaches the runner. Killed with its whole
# process tree after -TimeoutSeconds, exit code 124.
param(
    [Parameter(Mandatory)] [string] $CommandLine,
    [Parameter(Mandatory)] [string] $WorkingDirectory,
    [string] $Desktop = "AetUiTests",
    [int] $TimeoutSeconds = 900
)

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class AetOffDesktop
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct STARTUPINFO
    {
        public int cb; public string lpReserved; public string lpDesktop; public string lpTitle;
        public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags;
        public short wShowWindow, cbReserved2; public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct PROCESS_INFORMATION { public IntPtr hProcess, hThread; public int dwProcessId, dwThreadId; }

    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr CreateDesktop(string name, IntPtr device, IntPtr devmode, int flags, uint access, IntPtr sa);
    [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool CreateProcess(string app, string cmd, IntPtr pa, IntPtr ta, bool inherit, uint flags,
        IntPtr env, string cwd, ref STARTUPINFO si, out PROCESS_INFORMATION pi);
    [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int which);
    [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle, uint ms);
    [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr process, out uint code);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);

    const uint GENERIC_ALL = 0x10000000;
    const uint CREATE_NO_WINDOW = 0x08000000;
    const int STARTF_USESTDHANDLES = 0x100;
    const uint WAIT_TIMEOUT = 0x102;

    /// <summary>The child's exit code, or -1 when it ran past the timeout; its id comes back in pid.</summary>
    public static int Run(string desktopName, string commandLine, string cwd, uint timeoutMs, out int pid)
    {
        IntPtr desktop = CreateDesktop(desktopName, IntPtr.Zero, IntPtr.Zero, 0, GENERIC_ALL, IntPtr.Zero);
        if (desktop == IntPtr.Zero) throw new System.ComponentModel.Win32Exception();
        try
        {
            var si = new STARTUPINFO();
            si.cb = Marshal.SizeOf(si);
            si.lpDesktop = "WinSta0\\" + desktopName;
            si.dwFlags = STARTF_USESTDHANDLES;
            si.hStdInput = GetStdHandle(-10);
            si.hStdOutput = GetStdHandle(-11);
            si.hStdError = GetStdHandle(-12);
            PROCESS_INFORMATION pi;
            if (!CreateProcess(null, commandLine, IntPtr.Zero, IntPtr.Zero, true, CREATE_NO_WINDOW,
                    IntPtr.Zero, cwd, ref si, out pi))
                throw new System.ComponentModel.Win32Exception();
            pid = pi.dwProcessId;
            try
            {
                if (WaitForSingleObject(pi.hProcess, timeoutMs) == WAIT_TIMEOUT) return -1;
                uint code;
                GetExitCodeProcess(pi.hProcess, out code);
                return (int)code;
            }
            finally { CloseHandle(pi.hThread); CloseHandle(pi.hProcess); }
        }
        finally { CloseDesktop(desktop); }
    }
}
"@

$childId = 0
$code = [AetOffDesktop]::Run($Desktop, $CommandLine, $WorkingDirectory, [uint32]($TimeoutSeconds * 1000), [ref]$childId)
if ($code -eq -1) {
    Write-Host "offDesktop: timed out after $TimeoutSeconds s, ending process $childId and its children"
    taskkill /PID $childId /T /F | Out-Null
    exit 124
}
exit $code
