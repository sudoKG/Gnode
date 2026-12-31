# Read-only test disc. Run exclusively from the isolated Windows boot agent.
$ErrorActionPreference='Stop'
if($env:COMPUTERNAME -ne 'DOTRPA-LAB' -or $env:USERNAME -ne 'Lab' -or (Get-CimInstance Win32_ComputerSystem).Model -notmatch 'VMware' -or !(Get-Command Write-LabStatus -ErrorAction SilentlyContinue)){throw 'Offline test guest required'}
$work='C:\GnodeQA'
if(Test-Path -LiteralPath $work){throw 'Expected the clean Windows snapshot'}
[void](New-Item -ItemType Directory -Path $work)
Set-Location $work
$meta=Get-Content "$PSScriptRoot\build.json" -Raw|ConvertFrom-Json
if($meta.packaged -and (Get-FileHash "$PSScriptRoot\Setup.exe").Hash -ne $meta.hash){throw 'Unexpected installer'}
Write-LabStatus "GNODE $($meta.version) $($meta.hash)"
& tar.exe -xf "$PSScriptRoot\tests.tar"
if($LASTEXITCODE){throw 'Extracting tests failed'}
$env:GNODE_BROWSER="$PSScriptRoot\Edge\msedge.exe"
$env:GNODE_PACKAGE="$env:LOCALAPPDATA\Programs\gnode\gnode.exe"
$env:PATH="$PSScriptRoot;$env:PATH"
$env:GNODE_DISC=$PSScriptRoot
function Invoke-GnodeCheck([string]$test){
    Write-LabStatus "RUN $test"
    $cmd=New-Object System.Diagnostics.Process
    $cmd.StartInfo.FileName="$PSScriptRoot\node.exe"
    $cmd.StartInfo.Arguments=$test
    $cmd.StartInfo.WorkingDirectory=$work
    $cmd.StartInfo.UseShellExecute=$false
    $cmd.StartInfo.CreateNoWindow=$true
    $cmd.StartInfo.RedirectStandardOutput=$true
    $cmd.StartInfo.RedirectStandardError=$true
    [void]$cmd.Start()
    $stdout=$cmd.StandardOutput.ReadToEndAsync()
    $stderr=$cmd.StandardError.ReadToEndAsync()
    $cmd.WaitForExit()
    $stdout.Result -split '\r?\n' | Where-Object {$_ -like 'PASS *'} | ForEach-Object {Write-LabStatus ($_ -replace '[^a-zA-Z0-9 ._/-]',' ')}
    if($cmd.ExitCode -ne 0){
        if($test -like '*--test *'){
            $details=$stdout.Result -split '\r?\n' | Where-Object {$_ -match '^(not ok | +(?:error|code|failureType|location):)'} | Select-Object -First 32
            foreach($line in $details){
                $plain=$line -replace '[^a-zA-Z0-9 .:_/-]',' '
                Write-LabStatus ("TEST "+$plain.Substring(0,[Math]::Min(190,$plain.Length)))
            }
        }
        $lines=($stdout.Result+"`n"+$stderr.Result) -split '\r?\n' | Where-Object {$_ -and $_ -notmatch 'ExperimentalWarning|trace-warnings'} | Select-Object -Last 18
        foreach($line in $lines){
            $plain=$line -replace '[^a-zA-Z0-9 .:_/-]',' '
            Write-LabStatus ("LOG "+$plain.Substring(0,[Math]::Min(205,$plain.Length)))
        }
        throw "$test failed $($cmd.ExitCode)"
    }
    if($test -like '*--test *'){
        $totals=$stdout.Result -split '\r?\n' | Where-Object {$_ -match '^# (pass|fail|skipped|tests) [0-9]+'}
        Write-LabStatus ('PASS '+($totals -join ' '))
    }
    $cmd.Dispose()
    Write-LabStatus "OK $test"
}
if($meta.packaged){
$setup=if($meta.upgrade){'Previous.exe'}else{'Setup.exe'}
$installer=Start-Process -FilePath "$PSScriptRoot\$setup" -ArgumentList @('/S') -PassThru -WindowStyle Hidden
if(!$installer.WaitForExit(150000) -or $installer.ExitCode -ne 0){throw 'Installer failed'}
if(!(Test-Path $env:GNODE_PACKAGE)){throw 'Installed app missing'}
Write-LabStatus "INSTALLED $((Get-Item $env:GNODE_PACKAGE).VersionInfo.ProductVersion)"
if($meta.upgrade){Invoke-GnodeCheck 'test/vm-update.cjs'}
if((Get-FileHash "$env:LOCALAPPDATA\Programs\gnode\resources\app.asar").Hash -ne $meta.asar){throw 'Installed payload differs'}
}else{
    $env:GNODE_PACKAGE=$null
    if((Get-FileHash dist/app.js).Hash -ne $meta.hash){throw 'Bundle digest mismatch'}
}
if($meta.suite -eq 'scale'){
    Invoke-GnodeCheck 'test/scale-ui.cjs'
    Invoke-GnodeCheck 'test/mobile-ui.cjs'
    Invoke-GnodeCheck '--require ./test/vm-network.cjs --test --test-concurrency=1 --test-reporter=tap test/*.test.cjs'
}
if($meta.suite -eq 'invites'){Invoke-GnodeCheck 'test/invites-ui.cjs'}
$failures=@()
foreach($suite in @('web','desktop','mobile','hosting','unit')){
    if($meta.suite -in @('all',$suite)){
        $test=@{unit='--require ./test/vm-network.cjs --test --test-concurrency=1 --test-reporter=tap test/*.test.cjs';web='test/web-ui.cjs';desktop='test/ui.cjs';mobile='test/mobile-ui.cjs';hosting='test/hosting-ui.cjs'}[$suite]
        try { Invoke-GnodeCheck $test } catch {
            $failures+=$suite
            Write-LabStatus ("ERROR "+$_.Exception.Message)
        }
    }
}
if($failures.Count){throw "Suites failed: $($failures -join ', ')"}
Write-LabStatus 'GNODE COMPLETE'
