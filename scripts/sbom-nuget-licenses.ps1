#!/usr/bin/env pwsh
<#
.SYNOPSIS
    Fills in the declared licence of every NuGet package in a Syft SPDX SBOM.

.DESCRIPTION
    Syft finds the server's NuGet dependencies through *.deps.json, which holds name, version and
    hash but no licence, so it writes NOASSERTION for each of them. No Syft release reads NuGet
    licences (checked up to 1.58.0). The licence is in each package's .nuspec, in the NuGet global
    packages folder the build has just restored into, and this script reads it from there: no
    network, and exactly the packages the build used.

    Not every entry Syft gives a nuget purl is a NuGet package. The *.deps.json files Syft read
    decide: a library of type "package" is one, and must have a .nuspec in the packages folder; a
    "project" (this solution's own) or a "reference" (an assembly built from source elsewhere) has
    no .nuspec. Neither has an entry Syft makes for a package's runtimeTargets asset, which it
    names with the DLL's file version rather than the package version; the package itself is in
    the SBOM under its real version. Those entries stay NOASSERTION and are listed in the output.

    Per package, from its <license> element:
      type="expression"  the expression becomes licenseDeclared as written (NuGet only accepts
                         SPDX expressions there)
      type="file"        licenseDeclared becomes LicenseRef-NuGet-<id>-<version>, and the file's
                         text goes into hasExtractedLicensingInfos
      no <license>       licenseDeclared stays NOASSERTION; the package and its licenseUrl, if any,
                         are listed in the output
    licenseConcluded is left alone, as Syft leaves it for the npm packages it reads licences for.

    The <copyright> element of a package, where it has one, becomes its copyrightText: a licence
    asks for that line beside its text, and the notices inside the VSIX are written from this SBOM.

    A NuGet package with no .nuspec in the packages folder fails the run and the SBOM is not
    written: it would mean the SBOM describes a package the build did not restore.

.PARAMETER Sbom
    The SPDX JSON SBOM to rewrite in place.

.PARAMETER BuildOutput
    The folder Syft scanned. Every *.deps.json beneath it is read.

.PARAMETER PackagesRoot
    The NuGet global packages folder. Defaults to what `dotnet nuget locals global-packages --list`
    reports, which honours NUGET_PACKAGES and nuget.config.
#>
param(
    [Parameter(Mandatory)][string]$Sbom,
    [Parameter(Mandatory)][string]$BuildOutput,
    [string]$PackagesRoot
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

if (-not $PackagesRoot) {
    $listing = dotnet nuget locals global-packages --list
    if ($LASTEXITCODE -ne 0) { throw "dotnet nuget locals failed with exit code $LASTEXITCODE." }
    $match = [regex]::Match(($listing -join "`n"), '(?m)^global-packages:\s*(.+?)\s*$')
    if (-not $match.Success) { throw "No global-packages folder in: $listing" }
    $PackagesRoot = $match.Groups[1].Value
}
if (-not (Test-Path -LiteralPath $PackagesRoot -PathType Container)) {
    throw "The NuGet packages folder does not exist: $PackagesRoot"
}
$PackagesRoot = (Resolve-Path -LiteralPath $PackagesRoot).Path

# "<name>/<version>" -> library type, over every deps.json in the build output.
$libraryTypes = @{}
$depsFiles = @(Get-ChildItem -LiteralPath $BuildOutput -Recurse -File -Filter '*.deps.json')
if ($depsFiles.Count -eq 0) { throw "No *.deps.json under $BuildOutput" }
foreach ($depsFile in $depsFiles) {
    $libraries = [System.Text.Json.Nodes.JsonNode]::Parse([System.IO.File]::ReadAllText($depsFile.FullName))['libraries']
    if ($null -eq $libraries) { continue }
    foreach ($library in $libraries.AsObject()) {
        $libraryTypes[$library.Key] = $library.Value['type'].GetValue[string]()
    }
}

$doc = [System.Text.Json.Nodes.JsonNode]::Parse([System.IO.File]::ReadAllText($Sbom))
$packages = $doc['packages']
if ($null -eq $packages) { throw "No packages array in $Sbom" }

function Get-Text([System.Text.Json.Nodes.JsonNode]$node) {
    if ($null -eq $node) { return $null }
    return $node.GetValue[string]()
}

function Get-Purl([System.Text.Json.Nodes.JsonNode]$package) {
    $refs = $package['externalRefs']
    if ($null -eq $refs) { return $null }
    foreach ($ref in $refs) {
        if ((Get-Text $ref['referenceType']) -eq 'purl') { return Get-Text $ref['referenceLocator'] }
    }
    return $null
}

function Select-Metadata([xml]$nuspec, [string]$name) {
    return $nuspec.SelectSingleNode("/*[local-name()='package']/*[local-name()='metadata']/*[local-name()='$name']")
}

$missing = [System.Collections.Generic.List[string]]::new()
$noLicense = [System.Collections.Generic.List[string]]::new()
$notPackages = [System.Collections.Generic.List[string]]::new()
$extracted = [System.Collections.Generic.List[System.Text.Json.Nodes.JsonObject]]::new()
$nugetCount = 0
$declaredCount = 0

foreach ($package in $packages) {
    $purl = Get-Purl $package
    if (-not $purl -or -not $purl.StartsWith('pkg:nuget/')) { continue }

    $id = Get-Text $package['name']
    $version = Get-Text $package['versionInfo']
    $libraryType = $libraryTypes["$id/$version"]
    if ($libraryType -ne 'package') {
        $notPackages.Add("$id $version - $(if ($libraryType) { $libraryType } else { 'not in any deps.json' })")
        continue
    }
    $nugetCount++

    $dir = Join-Path $PackagesRoot $id.ToLowerInvariant() $version.ToLowerInvariant()
    $nuspecPath = Join-Path $dir "$($id.ToLowerInvariant()).nuspec"
    if (-not (Test-Path -LiteralPath $nuspecPath -PathType Leaf)) {
        $missing.Add("$id $version")
        continue
    }

    $nuspec = [xml]::new()
    $nuspec.Load($nuspecPath)

    $copyright = Select-Metadata $nuspec 'copyright'
    if ($null -ne $copyright -and $copyright.InnerText.Trim()) {
        $package['copyrightText'] = $copyright.InnerText.Trim()
    }

    $license = Select-Metadata $nuspec 'license'

    if ($null -eq $license) {
        $url = Select-Metadata $nuspec 'licenseUrl'
        $noLicense.Add("$id $version - $(if ($url) { $url.InnerText.Trim() } else { 'no licenseUrl' })")
        continue
    }

    $type = $license.GetAttribute('type')
    $value = $license.InnerText.Trim()
    switch ($type) {
        'expression' {
            $declared = $value
            $comment = 'licenseDeclared read from the license expression in the package .nuspec.'
        }
        'file' {
            # Both through GetFullPath: on Windows it expands an 8.3 short name (RUNNER~1 on the
            # Actions runner), so only two paths it produced compare.
            $packageDir = [System.IO.Path]::GetFullPath($dir) + [System.IO.Path]::DirectorySeparatorChar
            $filePath = [System.IO.Path]::GetFullPath((Join-Path $dir $value))
            if (-not $filePath.StartsWith($packageDir, [System.StringComparison]::OrdinalIgnoreCase) -or
                -not (Test-Path -LiteralPath $filePath -PathType Leaf)) {
                throw "$id $version names the licence file '$value', which is not in $dir"
            }
            $declared = 'LicenseRef-NuGet-' + ("$id-$version" -replace '[^A-Za-z0-9.-]', '-')
            $info = [System.Text.Json.Nodes.JsonObject]::new()
            $info['licenseId'] = $declared
            $info['extractedText'] = [System.IO.File]::ReadAllText($filePath)
            $info['name'] = "$id $version licence file $value"
            $extracted.Add($info)
            $comment = "licenseDeclared refers to the licence file $value in the package."
        }
        default { throw "$id $version has a <license> of type '$type', which NuGet does not define." }
    }

    $package['licenseDeclared'] = $declared
    $package['licenseComments'] = $comment
    $declaredCount++
}

if ($missing.Count -gt 0) {
    throw "No .nuspec under $PackagesRoot for: $($missing -join ', '). The SBOM was not changed."
}

if ($extracted.Count -gt 0) {
    $infos = $doc['hasExtractedLicensingInfos']
    if ($null -eq $infos) {
        $infos = [System.Text.Json.Nodes.JsonArray]::new()
        $doc['hasExtractedLicensingInfos'] = $infos
    }
    foreach ($info in $extracted) { $infos.Add($info) }
}

$options = [System.Text.Json.JsonSerializerOptions]::new()
$options.Encoder = [System.Text.Encodings.Web.JavaScriptEncoder]::UnsafeRelaxedJsonEscaping
[System.IO.File]::WriteAllText($Sbom, $doc.ToJsonString($options))

Write-Output "Declared licence set on $declaredCount of $nugetCount NuGet packages."
if ($noLicense.Count -gt 0) {
    Write-Output "No <license> element, licenseDeclared left NOASSERTION ($($noLicense.Count)):"
    $noLicense | ForEach-Object { Write-Output "  $_" }
}
if ($notPackages.Count -gt 0) {
    Write-Output "Entries with a nuget purl that are not NuGet packages, left NOASSERTION ($($notPackages.Count)):"
    $notPackages | ForEach-Object { Write-Output "  $_" }
}
