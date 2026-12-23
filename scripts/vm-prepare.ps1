[CmdletBinding()]
param([Parameter(Mandatory)][string]$Template,[string]$Snapshot='DotRPA-Clean-Windows')
$ErrorActionPreference='Stop'
$repo=(Resolve-Path "$PSScriptRoot\..").Path
$root=Join-Path $repo '.cache\gnode-vm'
$guest=Join-Path $root 'Gnode.vmx'
$vmrun=Join-Path ${env:ProgramFiles(x86)} 'VMware\VMware Workstation\vmrun.exe'
$source=(Resolve-Path -LiteralPath $Template).Path
function Invoke-GnodeVM {
    $result=& $vmrun -T ws @args
    if($LASTEXITCODE){throw "VMware failed: $result"}
    $result
}
if(Test-Path -LiteralPath $root){throw "A Gnode lab already exists in $root."}
if(@(Invoke-GnodeVM list) -contains $source){throw 'Source VM is running.'}
if(@(Invoke-GnodeVM listSnapshots $source) -notcontains $Snapshot){throw 'Offline Windows snapshot not found.'}
if((Get-Content -LiteralPath $source -Raw) -notmatch 'displayName = "DotRPA Offline QA"'){throw 'Expected the offline QA template.'}
New-Item -ItemType Directory -Path $root | Out-Null
Invoke-GnodeVM clone $source $guest full "-snapshot=$Snapshot" '-cloneName=Gnode Offline QA'
if(!(Test-Path $guest)){throw 'Clone missing'}
$text=[IO.File]::ReadAllText($guest)
$text=$text -replace '(?im)^sata0:1.fileName\s*=.*$','sata0:1.fileName = "tests.iso"' -replace '(?im)^serial0.fileName\s*=.*$','serial0.fileName = "events.log"'
if($text -match '(?im)^.*(\.vmdk|\.iso|\.log)"' -and $text -match '(?im)^.*fileName\s*=\s*"[^"]*[:\\/][^"]*\.(vmdk|iso|log)"'){throw 'Check clone devices before boot.'}
[IO.File]::WriteAllText($guest,$text)
Write-Output "Prepared offline clone at $guest"
