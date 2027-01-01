param([switch]$Native,[switch]$Debug,[switch]$Candidate,[switch]$MeshPreview)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
$sdk=if ($env:ANDROID_HOME) {$env:ANDROID_HOME} else {"$env:LOCALAPPDATA\Android\Sdk"}
$b="$sdk\build-tools\35.0.0"
$jar="$sdk\platforms\android-35\android.jar"
$out="$PWD\.cache\mobile"
$release=if($MeshPreview){"$PWD\release\local-mesh\android"}elseif($Candidate){"$PWD\release\scale\android"}else{"$PWD\release\android"}
function Invoke-GnodeTool($ToolName) {
  $arguments = @(foreach ($item in $args) { $item })
  & $ToolName @arguments
  if ($LASTEXITCODE -ne 0) {throw "Failed to run $ToolName"}
}
New-Item -ItemType Directory -Force -Path $release,"$out\classes","$out\dex" | Out-Null
if(!(Test-Path android/node_modules/jsqr) -or !(Test-Path android/node_modules/udx-native)){Invoke-GnodeTool npm.cmd ci --prefix android --ignore-scripts --no-audit --no-fund}
if($Native -or !(Test-Path "$out\lib\arm64-v8a\libudx_gnode.so")){
  if(!(Test-Path "$out\node.zip")){
    Invoke-GnodeTool curl.exe -fLsS --retry 2 https://github.com/nodejs-mobile/nodejs-mobile/releases/download/v18.20.4/nodejs-mobile-v18.20.4-android.zip -o "$out\node.zip"
  }
  if((Get-FileHash "$out\node.zip").Hash -ne "BD7321EAA1A7602FBE0BB87302DF2D79D87835CF4363FBDD17C350DBB485C2AF"){throw "Runtime hash mismatch"}
  Invoke-GnodeTool tar.exe -xf "$out\node.zip" -C $out
  $ndk=(wsl.exe -e wslpath -u ($sdk.Replace('\','/')+'/ndk/26.1.10909125')).Trim()
  Invoke-GnodeTool wsl.exe -e bash android/native.sh $ndk
}
Invoke-GnodeTool node android/bundle.cjs
if(!(Test-Path "$out\NODE-LICENSE.txt")){
  Invoke-GnodeTool curl.exe -fLsS --retry 2 https://raw.githubusercontent.com/nodejs-mobile/nodejs-mobile/v18.20.4/LICENSE -o "$out\NODE-LICENSE.txt"
}
if((Get-FileHash "$out\NODE-LICENSE.txt").Hash -ne "66233B87054D6BCA9B0C2F23B027BB2CAF1EBD961A6F981616D098DADE33AF34"){throw 'Unexpected runtime license'}
Get-Content -Encoding utf8 -LiteralPath LICENSE,THIRD_PARTY.md,android/node_modules/jsqr/LICENSE,android/node_modules/udx-native/LICENSE,"$out\NODE-LICENSE.txt","$sdk\ndk\26.1.10909125\NOTICE.toolchain" | Set-Content -Encoding utf8 "$out\assets\licenses.txt"
Invoke-GnodeTool javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$b\core-lambda-stubs.jar;$jar" -d "$out\classes" (Get-ChildItem android/java/*.java).FullName
Invoke-GnodeTool "$b\d8.bat" --min-api 26 --lib $jar --output "$out\dex" (Get-ChildItem "$out\classes" -Recurse -Filter *.class).FullName
Invoke-GnodeTool "$b\aapt2.exe" compile --dir "$out\res" -o "$out\res.zip"
$opt=@()
if($Debug){$opt+='--debug-mode'}
& "$b\aapt2.exe" link -I $jar --manifest android/AndroidManifest.xml -A "$out\assets" -o "$out\unsigned.apk" "$out\res.zip" @opt
if($LASTEXITCODE -ne 0){ throw 'resource build failed' }
Invoke-GnodeTool jar uf "$out\unsigned.apk" -C "$out\dex" classes.dex -C "$out" lib
Invoke-GnodeTool "$b\zipalign.exe" -f -p 4 "$out\unsigned.apk" "$out\aligned.apk"
$apk=if($Debug){"$out\test.apk"}else{"$release\gnode-Android-0.4.33.apk"}
$store="$out\local-test.p12"
if(!(Test-Path $store)){
  $random=New-Object byte[] 32
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($random)
  [Convert]::ToBase64String($random)|Set-Content -Encoding ascii "$out\local-test.pass"
  Invoke-GnodeTool keytool -genkeypair -keystore $store -alias gnode '-storepass:file' "$out\local-test.pass" -storetype PKCS12 -keyalg RSA -keysize 3072 -validity 8000 -dname 'CN=gnode Android local testing' -noprompt
}
Invoke-GnodeTool "$b\apksigner.bat" sign --ks $store --ks-pass "file:$out\local-test.pass" --out $apk "$out\aligned.apk"
Invoke-GnodeTool "$b\apksigner.bat" verify --print-certs $apk
if(!$Debug){ ((Get-FileHash $apk).Hash.ToLowerInvariant()+'  '+(Split-Path $apk -Leaf))|Set-Content -Encoding ascii "$release\SHA256SUMS.txt" }
Get-Item $apk | Select-Object FullName,Length
