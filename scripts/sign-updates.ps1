# Keep the release key under the current Windows user, outside both repositories.
param([switch]$Initialize,[string[]]$Files)
$ErrorActionPreference='Stop'
$name='gnode.chat-update-v1'
if (!( [Security.Cryptography.CngKey]::Exists($name) )) {
    if (!$Initialize) {throw 'Run this on the Gnode release account.'}
    if (Test-Path core/update-key.cjs) {throw 'Missing original signing key. Do not replace the trusted public key.'}
    $params=[Security.Cryptography.CngKeyCreationParameters]::new()
    $params.KeyUsage=[Security.Cryptography.CngKeyUsages]::Signing
    $params.Parameters.Add([Security.Cryptography.CngProperty]::new('Length',[BitConverter]::GetBytes(3072),0))
    $created=[Security.Cryptography.CngKey]::Create([Security.Cryptography.CngAlgorithm]::Rsa,$name,$params)
    $created.Dispose()
}
$key=[Security.Cryptography.CngKey]::Open($name)
$rsa=[Security.Cryptography.RSACng]::new($key)
try {
    $pub=[Convert]::ToBase64String($rsa.ExportSubjectPublicKeyInfo())
    $line="module.exports = '$pub'"
    if ($Initialize -and !(Test-Path core/update-key.cjs)) {Set-Content -Encoding utf8 core/update-key.cjs $line}
    if((Get-Content -Raw core/update-key.cjs).Trim() -cne $line){throw 'Unexpected update signing key.'}
    foreach($path in $Files){
        $file=Get-Item -LiteralPath $path
        $hash=(Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
        $data=[Text.Encoding]::UTF8.GetBytes("$($file.Name) sha256:$hash")
        $sig=$rsa.SignData($data,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
        Write-Output "<!-- gnode-update $($file.Name) $([Convert]::ToBase64String($sig)) -->"
    }
} finally { $rsa.Dispose();$key.Dispose() }
