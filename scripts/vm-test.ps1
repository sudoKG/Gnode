# Use a clean, isolated clone. No guest credentials or VMware Tools required.
[CmdletBinding()]
param(
 [ValidateSet('all','desktop','web','mobile','hosting','unit','update','invites','scale')][string]$Suite='all',
 [switch]$Packaged,
 [switch]$MeshPreview,
 [string]$UpgradeFrom,
 [switch]$LocalSignatures,
 [ValidateRange(120,1800)][int]$TimeoutSeconds=700
)
$ErrorActionPreference='Stop'
$repo=(Resolve-Path "$PSScriptRoot\..").Path
Set-Location -LiteralPath $repo
$root=(Resolve-Path '.cache\gnode-vm').Path
if($root -ne "$repo\.cache\gnode-vm" -or (Get-Item $root).LinkType){throw 'Expected the local Gnode VM directory'}
$vmware=Join-Path ${env:ProgramFiles(x86)} 'VMware\VMware Workstation'
$vm=Join-Path $root 'Gnode.vmx'
$base='Gnode-Clean'
$log=Join-Path $root 'events.log'
$run=[guid]::NewGuid().ToString('N')
$disc=Join-Path $root "media-$run"
$reports=Join-Path $repo 'test-output\vm'
[void][IO.Directory]::CreateDirectory($reports)
$report=Join-Path $reports "$run.log"
function Invoke-GnodeVM {
    $result=& "$vmware\vmrun.exe" -T ws @args
    if($LASTEXITCODE){throw "VMware $($args[0]) failed. $result"}
    $result
}
function Test-GnodeRunning { return (@(Invoke-GnodeVM list) -contains $vm) }
function Assert-GnodeIsolation {
    $text=[IO.File]::ReadAllText($vm)
    foreach($line in @('displayName = "Gnode Offline QA"','isolation.tools.copy.disable = "TRUE"','isolation.tools.paste.disable = "TRUE"','isolation.tools.dnd.disable = "TRUE"','isolation.tools.hgfs.disable = "TRUE"','serial0.fileType = "file"','serial0.fileName = "events.log"','sata0:1.fileName = "tests.iso"')){
        if(!$text.Contains($line)){throw "Missing isolation setting: $line"}
    }
    if($text -match '(?im)^\s*(ethernet\d+\.present|sharedFolder\d+\.enabled|usb\.present|RemoteDisplay\.vnc\.enabled)\s*=\s*"true"'){throw 'Refusing non-isolated VM'}
    if($text -notmatch '(?im)^sata0:0.fileName = "[a-z0-9_-]+\.vmdk"'){throw 'Disk outside Gnode VM'}
}
function New-GnodeDisc {
    [void][IO.Directory]::CreateDirectory($disc)
    $version=(Get-Content package.json -Raw|ConvertFrom-Json).version
    $installer="release\$version\gnode-Setup-$version.exe"
    $asar="release\$version\win-unpacked\resources\app.asar"
    if($Suite -eq 'scale' -and $Packaged){
        $installer="release\scale\gnode-Setup-$version.exe"
        $asar="release\scale\win-unpacked\resources\app.asar"
    }
    if($MeshPreview){
        if(!$Packaged -or $UpgradeFrom){throw 'Use -MeshPreview with -Packaged only'}
        $installer="release\local-mesh\gnode-Setup-$version.exe"
        $asar="release\local-mesh\win-unpacked\resources\app.asar"
    }
    $meta=@{version=$version;suite=$Suite;packaged=[bool]($Packaged -or $UpgradeFrom);upgrade=$false}
    if($meta.packaged){
        $meta.hash=(Get-FileHash $installer).Hash
        $meta.asar=(Get-FileHash $asar).Hash
        Copy-Item -LiteralPath $installer -Destination "$disc\Setup.exe"
    }else{
        & npm.cmd run build
        if($LASTEXITCODE){throw 'Desktop build failed'}
        & node.exe android/bundle.cjs
        if($LASTEXITCODE){throw 'Mobile bundle failed'}
        $meta.hash=(Get-FileHash dist/app.js).Hash
    }
    if($UpgradeFrom){
        if($UpgradeFrom -notmatch '^\d+\.\d+\.\d+$' -or [version]$UpgradeFrom -ge [version]$version){throw 'Expected an earlier version'}
        $old="release\$UpgradeFrom\gnode-Setup-$UpgradeFrom.exe"
        Copy-Item -LiteralPath $old -Destination "$disc\Previous.exe"
        $meta.upgrade=$true
        $notes=if($LocalSignatures){Get-Content -Raw -LiteralPath '.cache/update-signatures.txt'}else{(Invoke-RestMethod "https://api.github.com/repos/sudoKG/Gnode/releases/tags/v$version").body}
        $meta.signature=($notes -split '\r?\n' | Where-Object { $_.StartsWith("<!-- gnode-update gnode-Setup-$version.exe ") })
        if(!$meta.signature){throw 'Signed release not available for this update test'}
    }elseif($Suite -eq 'update'){throw 'Specify -UpgradeFrom to test an upgrade'}
    [IO.File]::WriteAllText("$disc\build.json",($meta|ConvertTo-Json))
    [IO.File]::WriteAllText("$disc\run.txt",$run)
    Copy-Item -LiteralPath "$PSScriptRoot\vm-guest.ps1" -Destination "$disc\Test.ps1"
    Copy-Item -LiteralPath (Get-Command node.exe).Source -Destination "$disc\node.exe"
    # Only the release, test fixtures and required dependency directories go on the ISO.
    $deps=@((Get-Content package-lock.json -Raw | ConvertFrom-Json -AsHashtable).packages.GetEnumerator()|Where-Object {$_.Key -match '^node_modules/(@[^/]+/)?[^/]+$' -and !$_.Value.dev -and (Test-Path -LiteralPath $_.Key)}|ForEach-Object {$_.Key})
    $files=@('core','desktop','test/hosting-ui.cjs','package.json','test/web-ui.cjs','test/web-phone.cjs','web/standbys.cjs','test/vm-update.cjs','test/ui.cjs','test/gif-fixture.cjs','test/poll-ui.cjs','test/role-editor.cjs','test/mobile-ui.cjs','android/peer.cjs','android/store.cjs','dist','.cache/mobile/assets','node_modules/sharp','node_modules/@img/colour','node_modules/@img/sharp-win32-x64','node_modules/detect-libc','node_modules/semver','node_modules/playwright','node_modules/playwright-core','node_modules/axe-core')
    if($Suite -in @('all','desktop') -and (Test-Path -LiteralPath '.cache/youtube-api-lab.json')){ $files+='.cache/youtube-api-lab.json' }
    if($Suite -in @('all','desktop','mobile')){ $files+=@('assets/board/toot.wav') }
    if($Suite -eq 'scale'){ $files+=@('test/scale-ui.cjs') }
    if($Suite -in @('all','desktop','mobile','web','scale')){ $files+=@('test/watch-fixture.webm','test/watch-fixture.mpegts','test/watch-stream.cjs','test/formatting.cjs') }
    if($Suite -in @('all','web','unit','scale')){
        $files+=@('host/manager.cjs','host/manager.html','host/manager.js','host/manager.css')
    }
    if($Suite -in @('all','unit','scale')){
        $files+=@('test/vm-network.cjs','web/pool.cjs','web/mesh.cjs','examples/bot.cjs','ui/mention-draft.cjs','assets/community.webp','host/relay.cjs','host/replica.cjs','android/AndroidManifest.xml','android/node_modules/jsqr')
        $files+=@(Get-ChildItem test -File -Filter '*.test.cjs'|ForEach-Object {'test/'+$_.Name})
    }
    if($Suite -eq 'invites'){
        # This standalone page lives in the sibling website repo. Never copy the site or its deployment config.
        Copy-Item -LiteralPath "$repo\..\gnodeSite\join\index.html" -Destination "$disc\invite.html"
        foreach ($asset in @('index.html','directory.css','directory.js')) {
            Copy-Item -LiteralPath "$repo\..\gnodeSite\servers\$asset" -Destination "$disc\$asset"
        }
        $files+='test/invites-ui.cjs'
    }
    if(!$meta.packaged){$files+='node_modules/electron'}
    & tar.exe -cf "$disc\tests.tar" @files @deps
    if($LASTEXITCODE){throw 'Could not stage the test suite'}
    $edge=Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application'
    $version=(Get-Item "$edge\msedge.exe").VersionInfo.ProductVersion
    if($version -notmatch '^\d+\.\d+\.\d+\.\d+$' -or (Get-AuthenticodeSignature "$edge\msedge.exe").Status -ne 'Valid'){throw 'Edge publisher verification failed'}
    [void][IO.Directory]::CreateDirectory("$disc\Edge\$version")
    Copy-Item -LiteralPath "$edge\msedge.exe" -Destination "$disc\Edge"
    Get-ChildItem -LiteralPath "$edge\$version" -File|ForEach-Object {Copy-Item -LiteralPath $_.FullName -Destination "$disc\Edge\$version"}
    Copy-Item -LiteralPath "$edge\$version\Locales" -Destination "$disc\Edge\$version" -Recurse
    Push-Location $root
    try {
        & "$vmware\mkisofs.exe" -quiet -J -R -V DOTRPA_TEST -o tests.iso "media-$run"
        if($LASTEXITCODE){throw 'Test ISO creation failed'}
    }finally{Pop-Location}
}
$lock=[IO.File]::Open("$root\run.lock",'OpenOrCreate','ReadWrite','None')
$started=$false
try {
    Assert-GnodeIsolation
    if(Test-GnodeRunning){throw 'VM already running. Leaving it alone.'}
    Write-Output "Gnode QA $run · $Suite"
    New-GnodeDisc
    if(@(Invoke-GnodeVM listSnapshots $vm) -notcontains $base){
        if(Test-Path "$root\events.log" -PathType Leaf){throw 'Missing clean snapshot in previously used VM'}
        Invoke-GnodeVM snapshot $vm $base
    }
    Invoke-GnodeVM revertToSnapshot $vm $base
    Assert-GnodeIsolation
    [IO.File]::WriteAllText($log,'')
    Invoke-GnodeVM start $vm nogui
    $started=$true
    $time=[Diagnostics.Stopwatch]::StartNew()
    $printed=0
    do{
        Start-Sleep -Seconds 4
        $lines=@(Get-Content -LiteralPath $log|Where-Object {$_ -match '^DOTRPA '})
        while($printed -lt $lines.Count){Write-Output $lines[$printed]; $printed++}
        if($time.Elapsed.TotalSeconds -gt $TimeoutSeconds){throw 'Gnode VM timed out'}
    }while(Test-GnodeRunning)
    $lines=@(Get-Content -LiteralPath $log)
    if($lines -notcontains "DOTRPA BEGIN $run" -or $lines -notcontains 'DOTRPA GNODE COMPLETE' -or $lines -notcontains "DOTRPA PASS $run"){throw "Guest did not pass. Check $report"}
    Write-Output "PASS $report"
} finally {
    try {
        if($started){
            if(Test-GnodeRunning){Invoke-GnodeVM stop $vm hard}
            Copy-Item -LiteralPath $log -Destination $report
            Invoke-GnodeVM revertToSnapshot $vm $base
        }
        if((Test-Path $disc) -and (Resolve-Path -LiteralPath $disc).Path -eq "$root\media-$run" -and !(Get-Item -LiteralPath $disc).LinkType){
            Remove-Item -LiteralPath $disc -Recurse -Force
        }
    }finally{$lock.Dispose()}
}
