$ErrorActionPreference = 'Stop'
$file = Join-Path (Split-Path $PSScriptRoot -Parent) '.env'
$original = [IO.File]::ReadAllText($file)
$match = [regex]::Match($original, '(?m)^MONGODB_URI=mongodb\+srv://([^@\r\n]+@clarity\.ytsavex\.mongodb\.net)/clarity\?')
if (!$match.Success) { throw 'Expected Clarity Atlas URI missing. No changes made.' }
$placeholder = $match.Groups[1].Value
$user = Read-Host 'Dedicated Atlas database username'
$password = Read-Host 'Newly rotated database password' -AsSecureString
if ([string]::IsNullOrWhiteSpace($user) -or !$password.Length) { throw 'Both values are required.' }
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($password)
try {
    $encoded = [Uri]::EscapeDataString([Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr))
    $replacement = [Uri]::EscapeDataString($user.Trim()) + ':' + $encoded + '@clarity.ytsavex.mongodb.net'
    [IO.File]::WriteAllText($file, $original.Replace($placeholder, $replacement), [Text.UTF8Encoding]::new($false))
    Write-Host 'Atlas credentials saved locally.'
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    $password.Dispose()
    $encoded = $replacement = $original = $null
}
