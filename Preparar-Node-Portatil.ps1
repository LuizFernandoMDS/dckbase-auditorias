param([Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$architecture = $env:PROCESSOR_ARCHITEW6432
if (!$architecture) { $architecture = $env:PROCESSOR_ARCHITECTURE }
switch ($architecture) {
    'AMD64' { $target = 'x64' }
    'ARM64' { $target = 'arm64' }
    default { throw "Arquitetura sem suporte no piloto portatil: $architecture" }
}
$baseUrl = 'https://nodejs.org/dist/latest-v22.x'
$manifest = (Invoke-WebRequest -UseBasicParsing "$baseUrl/SHASUMS256.txt" -TimeoutSec 45).Content
$pattern = '(?m)^([a-f0-9]{64})\s+(node-v22\.\d+\.\d+-win-' + $target + '\.zip)\s*$'
$release = [regex]::Match($manifest, $pattern)
if (!$release.Success) { throw 'A versao portatil nao foi encontrada no servidor do Node.js.' }
$expected = $release.Groups[1].Value
$archiveName = $release.Groups[2].Value
$staging = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $staging | Out-Null
try {
    $archive = Join-Path $staging $archiveName
    $version = $archiveName -replace '^node-(v22\.\d+\.\d+)-.*$', '$1'
    Write-Host 'Baixando o Node.js portatil para o piloto...'
    Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/$version/$archiveName" -OutFile $archive -TimeoutSec 180
    if ((Get-FileHash $archive -Algorithm SHA256).Hash -ine $expected) {
        throw 'O arquivo baixado falhou na verificacao de integridade.'
    }
    Expand-Archive -LiteralPath $archive -DestinationPath $staging
    $executable = Join-Path (Join-Path $staging ([IO.Path]::GetFileNameWithoutExtension($archiveName))) 'node.exe'
    New-Item -ItemType Directory -Force -Path $Destination | Out-Null
    Copy-Item -LiteralPath $executable -Destination (Join-Path $Destination 'node.exe.novo') -Force
    Move-Item -LiteralPath (Join-Path $Destination 'node.exe.novo') -Destination (Join-Path $Destination 'node.exe') -Force
} finally {
    Remove-Item -LiteralPath $staging -Recurse -Force
}
