<#
.SYNOPSIS
    Creates every file and folder the 0.6.0 test protocol's setups name, so no test needs one made by hand.

.DESCRIPTION
    fixtures\<TEST-ID>\<ROOT>\... holds each test's files, ROOT being C or D (that drive) or REPO (this
    repository, for the scripts the Lua tests add to the vanilla eaw\ folder). Without -Test, every test is
    set up: each C:\temp and D:\temp folder a test uses is deleted and written again, so a test that edited
    its files starts clean. With -Test, only the folders that test uses are reset, and every test sharing
    them is set up again before it.

    On demand only, because they are another state of files other tests use: XML-14 (the XML-01 files with
    stray backticks), XML-15 (Xml_Test.xml as XML-12's first step leaves it), PRJ-15 (beta\beta.pgproj
    renamed to beta.pgproj.off), LUA-26 (no launch.json in eaw\.vscode - an existing one is renamed to
    launch.json.aet-off), LUA-27 and LUA-28 (their launch.json), LUA-34 (stages the bundled executables and
    packs the win32-x64 VSIX to C:\temp\aet-vscode\LUA-34-vsix - minutes, so not part of a full set-up).

    Also done here: PRJ-17 and PRJ-18 copy the archives they read, PRJ-30 makes the junction its window
    opens the projects through, LUA-25 copies the schema and edits its
    Find_Player annotation, PRV-36 generates its two particle files, PRV-45 copies a model, its twin and
    their textures from the local game workspace, PRV-46 copies a model and its textures from there too,
    PRV-56 copies a model from there and generates a TGA texture for it, PRV-58 copies two models from
    there, PRV-59 copies a model from there twice under renamed textures and generates PNG, TGA and DDS
    textures for them, and PRJ-24, PRJ-25, XML-29 and XML-30 copy the
    repository's e2e-workspace-load-order to C:\temp\aet-test-load-order, which they edit. XML-34 copies a
    model from the local game workspace, PRV-111 two of the FoC one, PRV-112 a model whose copy it gives an
    effect with a detail level in its name, and PRV-136 a model whose root bone its unit turns.

.PARAMETER Test
    One test id, e.g. XML-14. Omit to set up every test.

.PARAMETER EawGameData
    The Empire at War install's GameData folder, for the archives PRJ-18 copies.

.EXAMPLE
    pwsh ./test-protocol/0.6.0/Setup-TestProtocol.ps1
    pwsh ./test-protocol/0.6.0/Setup-TestProtocol.ps1 -Test LUA-27
#>
param(
    [string] $Test,
    [string] $EawGameData = 'G:\Games\SteamLibrary\steamapps\common\Star Wars Empire at War\GameData'
)

$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$repo = (Resolve-Path (Join-Path $here '..\..')).Path
$fixtures = Join-Path $here 'fixtures'
$onDemand = @('XML-14', 'XML-15', 'PRJ-15', 'LUA-26', 'LUA-27', 'LUA-28', 'LUA-34')
$loadOrderTests = @('PRJ-24', 'PRJ-25', 'XML-29', 'XML-30')
$extras = @('LUA-25', 'LUA-26', 'LUA-34', 'PRJ-15', 'PRJ-17', 'PRJ-18', 'PRV-36', 'PRV-45', 'PRV-46', 'PRV-56', 'PRV-58', 'PRV-59', 'PRV-61', 'PRV-111', 'PRV-112') + $loadOrderTests

function Get-RootOf([string] $root) {
    switch ($root) {
        'REPO' { return $repo }
        default { return "${root}:\" }
    }
}

# Each fixture file and folder as (test, target path).
function Get-Entries([string] $testId) {
    $testDir = Join-Path $fixtures $testId
    if (-not (Test-Path $testDir)) { return @() }
    foreach ($rootDir in Get-ChildItem $testDir -Directory) {
        $target = Get-RootOf $rootDir.Name
        foreach ($item in Get-ChildItem $rootDir.FullName -Recurse -Force) {
            $relative = $item.FullName.Substring($rootDir.FullName.Length + 1)
            [pscustomobject]@{ Test = $testId; Source = $item; Target = Join-Path $target $relative }
        }
    }
}

# The C:\temp or D:\temp folder a target lies in; null for anything else.
function Get-TempRoot([string] $path) {
    if ($path -match '^([CD]:\\temp\\[^\\]+)') { return $Matches[1] }
    return $null
}

function Copy-Entries($entries) {
    foreach ($e in $entries) {
        if ($e.Source.PSIsContainer) {
            New-Item -ItemType Directory -Force $e.Target | Out-Null
        } elseif ($e.Source.Name -ne '.keep') {
            New-Item -ItemType Directory -Force (Split-Path $e.Target) | Out-Null
            Copy-Item $e.Source.FullName $e.Target -Force
        }
    }
}

function Invoke-Extra([string] $testId) {
    if ($loadOrderTests -contains $testId) {
        $dest = 'C:\temp\aet-test-load-order'
        if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
        # Without the index cache the end-to-end runs leave in the repository's copy.
        New-Item -ItemType Directory -Force $dest | Out-Null
        Get-ChildItem (Join-Path $repo 'e2e-workspace-load-order') -Force | Where-Object Name -ne '.aetswg' |
                Copy-Item -Destination $dest -Recurse -Force
        return
    }
    switch ($testId) {
        'PRJ-15' {
            $beta = 'C:\temp\aet-test-PRJ-multi\beta\beta.pgproj'
            if (Test-Path $beta) { Move-Item $beta "$beta.off" -Force }
        }
        'PRJ-30' {
            # The window opens both projects through a junction to the folder that holds them.
            New-Item -ItemType Junction -Path 'C:\temp\aet-test-PRJ-link\linked' -Target 'C:\temp\aet-test-PRJ-link\real' -Force | Out-Null
        }
        'PRJ-17' {
            python (Join-Path $here 'make_archive.py') 'C:\temp\aet-test-PRJ-meg\Data\ScratchScripts.meg'
        }
        'LUA-34' {
            # The shipped package: the bundled server and analyzer staged beside the client, then packed.
            $dest = 'C:\temp\aet-vscode\LUA-34-vsix'
            New-Item -ItemType Directory -Force $dest | Out-Null
            & (Join-Path $repo 'scripts\stage-bundled-executables.ps1')
            Push-Location (Join-Path $repo 'PG.StarWarsGame.LSP.Client.VSCode\aet-eaw-edit')
            try {
                npx --yes @vscode/vsce package --no-dependencies --target win32-x64 -o (Join-Path $dest 'aet-eaw-edit.vsix')
                if ($LASTEXITCODE -ne 0) { throw "LUA-34: packaging the VSIX failed." }
            }
            finally { Pop-Location }
        }
        'PRJ-18' {
            # Named as MegaFiles.xml lists them.
            foreach ($pair in @(@('models.meg', 'Models.meg'), @('textures.meg', 'Textures.meg'))) {
                $source = Join-Path $EawGameData "Data\$($pair[0])"
                $dest = Join-Path 'C:\temp\aet-test-PRJ-preview\Data' $pair[1]
                if (Test-Path $source) { Copy-Item $source $dest -Force }
                else { Write-Warning "PRJ-18: $source not found; $dest is missing." }
            }
        }
        'LUA-25' {
            $dest = 'C:\temp\aet-test-lua25\schema'
            if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
            New-Item -ItemType Directory -Force $dest | Out-Null
            Get-ChildItem (Join-Path $repo 'schema') -Force | Where-Object Name -ne '.git' |
                    Copy-Item -Destination $dest -Recurse -Force
            $api = Join-Path $dest 'lua\api.d.lua'
            $lines = [System.IO.File]::ReadAllLines($api)
            # The stub is generated and its line numbers move with every regeneration, so the
            # annotation is found by content: the Faction reference tag right above Find_Player.
            $function = [Array]::FindIndex($lines, [Predicate[string]] { param($l) $l -like 'function Find_Player(*' })
            $tag = -1
            if ($function -gt 0) {
                for ($i = $function - 1; $i -ge 0 -and $lines[$i] -like '---*'; $i--) {
                    if ($lines[$i] -eq '---@aetref XmlObject:Faction') { $tag = $i; break }
                }
            }
            if ($tag -lt 0) {
                Write-Warning "LUA-25: no '---@aetref XmlObject:Faction' above Find_Player in $api; left as it is."
            } else {
                $lines[$tag] = '---@xmlref XmlObject:Faction'
                [System.IO.File]::WriteAllLines($api, $lines)
            }
        }
        'LUA-26' {
            $launch = Join-Path $repo 'eaw\.vscode\launch.json'
            if (Test-Path $launch) { Move-Item $launch "$launch.aet-off" -Force }
        }
        'PRV-36' {
            $source = Join-Path $repo 'eaw\Data\Art\Models\P_fire_small00.alo'
            if (Test-Path $source) {
                python (Join-Path $here 'make_particles.py') $source 'C:\temp\aet-prv-pe\Data\Art\Models\P_prv'
            } else { Write-Warning "PRV-36: $source not found; the particle files are missing." }
        }
        'PRV-38' {
            # The mod's mega texture is a Windows bitmap under the .tga name, as two shipped mods keep theirs.
            python (Join-Path $here 'make_icons.py') 'C:\temp\aet-test-PRV-bmp\Data\Art\Textures\mt_commandbar'
        }
        'PRV-35' {
            # The game loads an object file only when its registry lists it, and of two definitions the
            # first read counts: the mod's list names its file, then the base's, then the game's own.
            # Written from the local game workspace, so no game file is part of the fixture.
            $source = Join-Path $repo 'foc\Data\Xml\Gameobjectfiles.xml'
            $dest = 'C:\temp\aet-prv-ovr\mod\Data\XML\GameObjectFiles.xml'
            if (Test-Path $source) {
                $list = [System.IO.File]::ReadAllText($source) -replace '<Game_Object_Files>',
                    "<Game_Object_Files>`r`n`t<File>PrvModUnits.xml</File>`r`n`t<File>PrvBaseUnits.xml</File>"
                [System.IO.File]::WriteAllText($dest, $list)
            } else { Write-Warning "PRV-35: $source not found; $dest is missing and no object file loads." }
        }
        'PRV-45' {
            # A model, its byte-identical twin and the textures it names, as loose files; and beside the
            # project's folders, where nothing indexes them, another model and another texture for the
            # test to write over them. Copied from the local game workspace, so no game file is part of
            # the fixture.
            $art = Join-Path $repo 'eaw\Data\Art'
            $dest = 'C:\temp\aet-test-PRV-load'
            $copies = @(
                @('Models\Ev_tiefighter.alo', 'Data\Art\Models\Prv_load.alo'),
                @('Models\Ev_tiefighter.alo', 'Data\Art\Models\Prv_load_twin.alo'),
                @('Textures\Ev_tie01.dds', 'Data\Art\Textures\Ev_tie01.dds'),
                @('Textures\Ev_tie01_gloss.dds', 'Data\Art\Textures\Ev_tie01_gloss.dds'),
                @('Textures\W_laser_small.dds', 'Data\Art\Textures\W_laser_small.dds'),
                @('Models\Rv_xwing.alo', 'swap\Prv_other.alo'),
                @('Textures\Rv_xwing.dds', 'swap\Other.dds'),
                # What the test puts back: it writes over the model and one texture, and a fixture
                # left that way draws the wrong texture for whoever opens it next.
                @('Models\Ev_tiefighter.alo', 'swap\Prv_load.orig.alo'),
                @('Textures\Ev_tie01.dds', 'swap\Ev_tie01.orig.dds'))
            foreach ($pair in $copies) {
                $source = Join-Path $art $pair[0]
                if (Test-Path $source) { Copy-Item $source (Join-Path $dest $pair[1]) -Force }
                else { Write-Warning "PRV-45: $source not found; $(Join-Path $dest $pair[1]) is missing." }
            }
        }
        'PRV-46' {
            # The Star Destroyer model, the two effects its damage bones carry and the textures they name,
            # as loose files. Its hardpoints are the fixture's own: one names a bone with a mesh and effects
            # below it, one names the bone of an effect the file hides. Copied from the local game
            # workspace, so no game file is part of the fixture.
            $art = Join-Path $repo 'eaw\Data\Art'
            $dest = 'C:\temp\aet-test-PRV-damage\Data\Art'
            $copies = @(
                @('Models\Ev_stardestroyer.alo', 'Models\Prv_damage.alo'),
                @('Models\P_hp_imperial_damage.alo', 'Models\P_hp_imperial_damage.alo'),
                @('Models\Pi_damage_elec_sd00.alo', 'Models\Pi_damage_elec_sd00.alo'),
                @('Textures\P_particle_master.dds', 'Textures\P_particle_master.dds'),
                @('Textures\P_particle_depth_master.dds', 'Textures\P_particle_depth_master.dds'),
                @('Textures\Ev_girders00.dds', 'Textures\Ev_girders00.dds'),
                @('Textures\Ev_stardestroyer.dds', 'Textures\Ev_stardestroyer.dds'),
                @('Textures\Ev_stardestroyer_bc.dds', 'Textures\Ev_stardestroyer_bc.dds'),
                @('Textures\W_blast00.dds', 'Textures\W_blast00.dds'),
                @('Textures\W_buildinglights.dds', 'Textures\W_buildinglights.dds'))
            foreach ($pair in $copies) {
                $source = Join-Path $art $pair[0]
                if (Test-Path $source) { Copy-Item $source (Join-Path $dest $pair[1]) -Force }
                else { Write-Warning "PRV-46: $source not found; $(Join-Path $dest $pair[1]) is missing." }
            }
        }
        'PRV-56' {
            # The waypoint beacon - a shadow mesh, a hull and two additive rings, all drawn by default - and
            # a generated TGA under the name of its hull texture, which the mod's copy wins over the game's.
            # The model is copied from the local game workspace, so no game file is part of the fixture.
            $source = Join-Path $repo 'eaw\Data\Art\Models\W_waypoint_beacon.alo'
            $dest = 'C:\temp\aet-test-PRV-filter\Data\Art'
            if (Test-Path $source) { Copy-Item $source (Join-Path $dest 'Models\Prv_filter.alo') -Force }
            else { Write-Warning "PRV-56: $source not found; the model is missing." }
            python (Join-Path $here 'make_textures.py') (Join-Path $dest 'Textures\EB_Basewall.tga')
        }
        'PRV-58' {
            # A unit whose parts arrive one by one: the AT-AT as its hull, which tags two detail levels, and
            # a crate pile as the model its hardpoint attaches, which tags none and is a sixteenth of the
            # size, so it arrives first. Copied from the local game workspace, so no game file is part of
            # the fixture.
            $models = Join-Path $repo 'eaw\Data\Art\Models'
            $dest = 'C:\temp\aet-test-PRV-lod\Data\Art\Models'
            $copies = @(
                @('Ev_at-at.alo', 'Prv_lod_walker.alo'),
                @('W_crates24.alo', 'Prv_lod_crate.alo'))
            foreach ($pair in $copies) {
                $source = Join-Path $models $pair[0]
                if (Test-Path $source) { Copy-Item $source (Join-Path $dest $pair[1]) -Force }
                else { Write-Warning "PRV-58: $source not found; $(Join-Path $dest $pair[1]) is missing." }
            }
        }
        'PRV-59' {
            # The waypoint beacon twice, its two texture names renamed in place (same length): Prv_png.alo names a
            # PNG and a .dds backed only by a .tga, Prv_mislabel.alo names a .tga holding a PNG and a plain TGA.
            # The model is copied from the local game workspace and every texture is generated, so no game file
            # is part of the fixture.
            $source = Join-Path $repo 'eaw\Data\Art\Models\W_waypoint_beacon.alo'
            $dest = 'C:\temp\aet-test-PRV-png\Data\Art'
            $make = Join-Path $here 'make_textures.py'
            if (Test-Path $source) {
                Copy-Item $source (Join-Path $dest 'Models\Prv_png.alo') -Force
                python $make rename (Join-Path $dest 'Models\Prv_png.alo') 'EB_Basewall.tga=Prv59_HullP.png' 'w_galaxy_line.tga=Prv59_DdsOnly.dds'
                Copy-Item $source (Join-Path $dest 'Models\Prv_mislabel.alo') -Force
                python $make rename (Join-Path $dest 'Models\Prv_mislabel.alo') 'EB_Basewall.tga=Prv59_Mislb.tga' 'w_galaxy_line.tga=Prv59_RingTga.tga'
            }
            else { Write-Warning "PRV-59: $source not found; the models are missing." }
            $textures = @(
                @('png', 'Prv59_HullP.png'),
                @('tga', 'Prv59_DdsOnly.tga'),
                @('png', 'Prv59_Mislb.tga'),
                @('tga', 'Prv59_RingTga.tga'),
                @('png', 'Prv59_Icon.png'),
                @('dds', 'Prv59_Two.dds'),
                # Under the name of a texture the game ships as a .tga: the project's .dds is never opened for it.
                @('dds', 'Mt_commandbar.dds'))
            foreach ($pair in $textures) { python $make $pair[0] (Join-Path $dest "Textures\$($pair[1])") }
        }
        'PRV-61' {
            # A mod that ships a model of the base game under its own name and none of its animation files:
            # the walker, spelt as the report spells it. Copied from the local game workspace, so no game
            # file is part of the fixture.
            $source = Join-Path $repo 'eaw\Data\Art\Models\Ev_at-at.alo'
            $dest = 'C:\temp\aet-test-PRV-anim\Data\Art\Models\EV_AT-AT.ALO'
            if (Test-Path $source) { Copy-Item $source $dest -Force }
            else { Write-Warning "PRV-61: $source not found; $dest is missing." }
        }
        'PRV-111' {
            # A hull with a BaseMesh, a stealth part and parts named for neither, and a gun a hardpoint puts on
            # it. Copied from the local game workspace, so no game file is part of the fixture.
            $models = Join-Path $repo 'foc\Data\Art\Models'
            $dest = 'C:\temp\aet-test-PRV-cloak\Data\Art\Models'
            $copies = @(
                @('Uv_vengeance.alo', 'Prv_cloak.alo'),
                @('Uv_vengeance_hp_lft_tb.alo', 'Prv_cloak_gun.alo'))
            foreach ($pair in $copies) {
                $source = Join-Path $models $pair[0]
                if (Test-Path $source) { Copy-Item $source (Join-Path $dest $pair[1]) -Force }
                else { Write-Warning "PRV-111: $source not found; $(Join-Path $dest $pair[1]) is missing." }
            }
        }
        'PRV-112' {
            # A hull that tags two detail levels, its engine effect renamed in place (same length) to carry the
            # tag of the lower one, and that effect under its new name: no shipped model tags an effect with a
            # level. Copied from the local game workspace, so no game file is part of the fixture.
            $models = Join-Path $repo 'eaw\Data\Art\Models'
            $dest = 'C:\temp\aet-test-PRV-marks\Data\Art\Models'
            $hull = Join-Path $dest 'Prv_marks.alo'
            if (Test-Path (Join-Path $models 'Ev_missile_ship.alo')) {
                Copy-Item (Join-Path $models 'Ev_missile_ship.alo') $hull -Force
                python (Join-Path $here 'make_textures.py') rename $hull 'pe_missile_ship=pe_misship_LOD0'
                Copy-Item (Join-Path $models 'Pe_missile_ship.alo') (Join-Path $dest 'Pe_misship.alo') -Force
            }
            else { Write-Warning "PRV-112: Ev_missile_ship.alo is not in $models; the models are missing." }
        }
        'PRV-136' {
            # A model with muzzle bones, which the fixture's unit turns and elevates by its root bone: the T4B
            # tank's, whose root bone stands far enough from its ends that a track round all of it is most of
            # the model's span. Copied from the local game workspace, so no game file is part of the fixture.
            $source = Join-Path $repo 'eaw\Data\Art\Models\Rv_t4btank.alo'
            $dest = 'C:\temp\aet-test-PRV-root\Data\Art\Models\Prv_root_turret.alo'
            if (Test-Path $source) { Copy-Item $source $dest -Force }
            else { Write-Warning "PRV-136: $source not found; $dest is missing." }
        }
        'PRV-93' {
            # A texture of each format at its own size, a DDS cut off in its header and one cut off after it:
            # every one generated, so no game file is part of the fixture.
            $dest = 'C:\temp\aet-test-PRV-tex\Data\Art\Textures'
            $make = Join-Path $here 'make_textures.py'
            python $make dds (Join-Path $dest 'Prv93_Dds.dds') 64
            python $make tga (Join-Path $dest 'Prv93_Tga.tga') 32
            python $make png (Join-Path $dest 'Prv93_Png.png') 16
            python $make broken (Join-Path $dest 'Prv93_Broken.dds')
            python $make cut (Join-Path $dest 'Prv93_Cut.dds')
            # A whole mip chain, each level its own colour, for the texture viewer.
            python $make ddsmips (Join-Path $dest 'Prv93_Mips.dds') 64
        }
        'PRV-94' {
            # The project's own command bar mega texture, packing one button no file holds. It replaces the
            # game's, so this project lists the game's buttons not at all.
            $make = Join-Path $here 'make_textures.py'
            python $make megatexture 'C:\temp\aet-test-PRV-mt\Data\Art\Textures'
        }
        'PRV-95' {
            # A WAV tone, a silent MP3 and a WAV whose codec nothing decodes: every one generated, so no game file
            # is part of the fixture.
            $dest = 'C:\temp\aet-test-PRV-snd\Data\Audio\SFX'
            $make = Join-Path $here 'make_sounds.py'
            python $make wav (Join-Path $dest 'Prv95_Tone.wav') 3
            python $make mp3 (Join-Path $dest 'Prv95_Silence.mp3') 3
            python $make unplayable (Join-Path $dest 'Prv95_Unplayable.wav')
        }
        'XML-34' {
            # The model Go to Definition opens: the waypoint beacon under a name of the fixture's own. Copied
            # from the local game workspace, so no game file is part of the fixture.
            $source = Join-Path $repo 'eaw\Data\Art\Models\W_waypoint_beacon.alo'
            $dest = 'C:\temp\aet-test-XML-goto\Data\Art\Models\Xml_goto.alo'
            if (Test-Path $source) { Copy-Item $source $dest -Force }
            else { Write-Warning "XML-34: $source not found; $dest is missing." }
        }
    }
}

$allTests = Get-ChildItem $fixtures -Directory | ForEach-Object Name
$allTests = @($allTests) + ($extras | Where-Object { $allTests -notcontains $_ })
$selected = if ($Test) { @($Test.ToUpperInvariant()) } else { $allTests | Where-Object { $onDemand -notcontains $_ } }

# Reset the temp folders the selected tests use, then set up every test that shares one, the selected last.
$roots = $selected | ForEach-Object { Get-Entries $_ } | ForEach-Object { Get-TempRoot $_.Target } |
        Where-Object { $_ } | Sort-Object -Unique
$sharing = $allTests | Where-Object { $onDemand -notcontains $_ -and $selected -notcontains $_ } | Where-Object {
    $t = $_; Get-Entries $t | Where-Object { $roots -contains (Get-TempRoot $_.Target) }
}
# A window or a server still holding a file open in a folder makes the delete fail part-way: the files
# are then written over what is left, and only what the test does not write survives.
foreach ($root in $roots) {
    if (-not (Test-Path $root)) { continue }
    try { Remove-Item $root -Recurse -Force -ErrorAction Stop }
    catch { Write-Warning "Could not remove all of $root (a file is in use); writing over it: $($_.Exception.Message)" }
}

foreach ($t in @($sharing) + @($selected)) {
    Copy-Entries (Get-Entries $t)
    Invoke-Extra $t
    Write-Host "set up $t"
}
