param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('PlayPause', 'Next', 'Previous')]
  [string] $Action
)

$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class MediaKeySender
{
    [DllImport("user32.dll", SetLastError = true)]
    private static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extraInfo);

    public static void Send(byte key)
    {
        keybd_event(key, 0, 0, UIntPtr.Zero);
        keybd_event(key, 0, 2, UIntPtr.Zero);
    }
}
'@

$keys = @{
  PlayPause = 0xB3
  Next = 0xB0
  Previous = 0xB1
}

try {
  [MediaKeySender]::Send([byte] $keys[$Action])
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
