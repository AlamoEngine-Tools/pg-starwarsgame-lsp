<#
.SYNOPSIS
    Fails when a packaged VSIX lacks what it must ship, or ships what it must not.

.DESCRIPTION
    A VSIX is a zip whose extension files sit under extension/. Checked: the bundled server, the
    bundled Lua analyzer beside it, and the third-party notices - which have to name every
    component the two SBOMs list. The SBOMs are attached to the GitHub release; the package the
    Marketplace serves holds the notices alone.

    And nothing of the development tree: an installed extension reads its bundle, its resources
    and its server folder. The lint scripts and rigs, the sources, the UI tests, installed
    packages and a downloaded editor are refused by folder, and of out/ only what the bundle
    writes is let through: the host, the webviews and the icon font.

    A component is an SBOM entry with an npm or a NuGet purl, the server itself left out. The
    notices name it with a line of its own that begins "<name> <version>", which is the line
    scripts/third-party-notices.js writes for it.

.PARAMETER ServerSbom
    The server's SPDX JSON SBOM. Both SBOMs or neither: without them the notices are not held to
    anything, which the output says. Both workflows pass them, and scripts/workflows.test.js fails
    one that does not; a package built by hand has no SBOM to pass.

.PARAMETER ExtensionSbom
    The extension's SPDX JSON SBOM.

.EXAMPLE
    ./scripts/check-vsix.ps1 dist/aet-eaw-edit-0.6.0.vsix -ServerSbom server.sbom.spdx.json -ExtensionSbom extension.sbom.spdx.json
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string]$Vsix,
    [string]$ServerSbom,
    [string]$ExtensionSbom
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

if ([bool]$ServerSbom -ne [bool]$ExtensionSbom) {
    throw 'Pass both -ServerSbom and -ExtensionSbom, or neither.'
}

$noticesEntry = 'extension/ThirdPartyNotices.txt'
$required = @(
    'extension/server/PG.StarWarsGame.LSP.Server.exe',
    'extension/server/emmylua/emmylua_ls.exe',
    'extension/server/dotnet/LICENSE.TXT',
    'extension/server/dotnet/THIRD-PARTY-NOTICES.TXT',
    $noticesEntry
)

# The artifact the server SBOM describes is in its own list; it is no third party's.
$own = @('PG.StarWarsGame.LSP.Server')

# Folders of the development tree. MEASURED on a package built from a working tree: 447 files and
# 42.7 MB under scripts/ alone, and 68 files in out/ that an old compile had left beside the bundle.
$forbidden = @(
    'extension/scripts/',
    'extension/src/',
    'extension/ui-test/',
    'extension/node_modules/',
    'extension/.vscode-test/'
)

# What esbuild.js writes into out/. Anything else there is a compiled test or a leftover.
$bundleFile = 'extension/out/extension.js'
$bundleFolders = @('extension/out/webview/', 'extension/out/codicons/')

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path $Vsix))
try {
    $entries = $zip.Entries | ForEach-Object { $_.FullName }
    $notices = $null
    $entry = $zip.GetEntry($noticesEntry)
    if ($null -ne $entry) {
        $reader = [IO.StreamReader]::new($entry.Open())
        try { $notices = $reader.ReadToEnd() } finally { $reader.Dispose() }
    }
}
finally {
    $zip.Dispose()
}

$missing = $required | Where-Object { $entries -notcontains $_ }
if ($missing) {
    throw "The VSIX lacks: $($missing -join ', ')"
}

$unwanted = foreach ($folder in $forbidden) {
    # A zip may list a folder as an entry of its own; the files are what counts.
    $held = @($entries | Where-Object {
            $_.StartsWith($folder, [System.StringComparison]::OrdinalIgnoreCase) -and -not $_.EndsWith('/') })
    if ($held.Count -gt 0) { "$folder ($($held.Count) files)" }
}
$unwanted = @($unwanted)
$stray = @($entries | Where-Object {
        $name = $_
        $name.StartsWith('extension/out/', [System.StringComparison]::OrdinalIgnoreCase) -and -not $name.EndsWith('/') -and
        $name -ne $bundleFile -and
        -not ($bundleFolders | Where-Object { $name.StartsWith($_, [System.StringComparison]::OrdinalIgnoreCase) }) })
if ($stray.Count -gt 0) { $unwanted += "extension/out/ ($($stray.Count) files the bundle does not write)" }
if ($unwanted) {
    throw "The VSIX holds development files: $($unwanted -join ', '). List the folder in .vscodeignore."
}

if (-not $ServerSbom) {
    Write-Host "VSIX carries the bundled server and the analyzer; its notices were NOT checked, no SBOM was given: $Vsix"
    return
}

# What the notices name: each line as it is, and each line up to " - ", which is where the line of
# a component goes on to its licence.
$named = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)
foreach ($line in ($notices -split "`r?`n")) {
    $text = $line.TrimEnd()
    [void]$named.Add($text)
    $cut = $text.IndexOf(' - ')
    if ($cut -gt 0) { [void]$named.Add($text.Substring(0, $cut)) }
}

$unnamed = [System.Collections.Generic.List[string]]::new()
$count = 0
foreach ($sbom in $ServerSbom, $ExtensionSbom) {
    $doc = Get-Content -LiteralPath $sbom -Raw | ConvertFrom-Json
    foreach ($package in $doc.packages) {
        $purl = $null
        if ($package.PSObject.Properties['externalRefs']) {
            $purl = $package.externalRefs | Where-Object { $_.referenceType -eq 'purl' } |
                ForEach-Object { $_.referenceLocator } | Select-Object -First 1
        }
        if (-not $purl -or $purl -notmatch '^pkg:(npm|nuget)/') { continue }
        if ($own -contains $package.name) { continue }
        $count++
        $label = "$($package.name) $($package.versionInfo)"
        if (-not $named.Contains($label)) { $unnamed.Add("$label ($($Matches[1]))") }
    }
}
if ($count -eq 0) {
    throw "The two SBOMs list no component: $ServerSbom, $ExtensionSbom"
}
if ($unnamed.Count -gt 0) {
    throw "The notices in the VSIX do not name $($unnamed.Count) of $count components: $($unnamed -join ', ')"
}
Write-Host "VSIX carries the bundled server, the analyzer and notices that name all $count components: $Vsix"
