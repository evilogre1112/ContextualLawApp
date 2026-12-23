@echo off
setlocal
set "LAW_LAUNCHER=%~f0"
set "LAW_MODE=%~1"
powershell.exe -NoProfile -Command "$src = [IO.File]::ReadAllText($env:LAW_LAUNCHER); & ([scriptblock]::Create(($src -split '(?m)^:powershell\r?$', 2)[1]))"
if errorlevel 1 (
    if /i not "%~1"=="--check" pause
    exit /b 1
)
exit /b 0

:powershell
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $env:LAW_LAUNCHER
$app = Join-Path $root 'ContextualLaw'
$state = Join-Path $env:LOCALAPPDATA 'ContextualLaw'
$keyFile = Join-Path $state 'gemini.key'
$envFile = Join-Path $root '.env'
$check = $env:LAW_MODE -eq '--check'
$web = 'http://localhost:5173/'
$ai = 'http://127.0.0.1:8000/ner/status'
$backend = 'http://localhost:8080/api/neo4j/check'

function Test-LawService($url) {
    try {
        $reply = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 6
        if ($url -eq $web) { return $reply.Content -match 'ContextualLaw' }
        $data = $reply.Content | ConvertFrom-Json
        if ($url -eq $ai) { return $data.ready -eq $true }
        return $data.result -eq 1
    } catch {
        return $false
    }
}

function Start-LawService($name, $url, $folder, $command) {
    $process = $null
    if (Test-LawService $url) {
        Write-Host "$name da chay - $url"
        return
    }
    $port = ([uri]$url).Port
    $listeners = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
    if ($listeners.Port -contains $port) {
        Write-Host "Cong $port dang duoc dung. Dang cho $name san sang..."
    } else {
        if ($check) { throw "$name chua chay." }
        Write-Host "Dang bat $name..."
        $log = Join-Path $state "$name.log"
        $errors = Join-Path $state "$name.err.log"
        $arguments = '/d /c {0} > "{1}" 2> "{2}"' -f $command, $log, $errors
        $process = Start-Process -FilePath $env:ComSpec -ArgumentList $arguments -WorkingDirectory $folder -WindowStyle Hidden -PassThru
    }
    $deadline = (Get-Date).AddMinutes(5)
    do {
        if ($process -and $process.HasExited) {
            throw "$name da dung. Xem $log va $errors"
        }
        Start-Sleep -Seconds 2
        if (Test-LawService $url) {
            Write-Host "$name san sang - $url"
            return
        }
    } while (!$check -and (Get-Date) -lt $deadline)
    throw "$name chua san sang. Kiem tra cong $port va nhat ky tai $state"
}

function Get-LawKey {
    if ($env:LAW_MODE -ne '--key') {
        # Read only this setting. Never execute commands from .env.
        if (Test-Path -LiteralPath $envFile -PathType Leaf) {
            foreach ($line in [IO.File]::ReadAllLines($envFile)) {
                if ($line -match '^\s*(?:export\s+)?LAW_GEMINI_API_KEY\s*=\s*(.*)$') {
                    $value = ($Matches[1] -replace '\s*#.*$', '').Trim().Trim('"', "'").Trim()
                    if ($value) { return $value }
                }
            }
        }
        if ($env:LAW_GEMINI_API_KEY) { return $env:LAW_GEMINI_API_KEY }
        if (Test-Path -LiteralPath $keyFile) {
            $saved = [IO.File]::ReadAllText($keyFile)
            if (!$saved) { return '' }
            $secret = ConvertTo-SecureString $saved
            return [Net.NetworkCredential]::new('', $secret).Password
        }
        if (Test-Path -LiteralPath $envFile -PathType Leaf) { return '' }
    }
    Write-Host 'Chi can nhap mot lan. Nhan Enter de tim kiem khong dung Gemini.'
    $secret = Read-Host 'Gemini API key' -AsSecureString
    $encrypted = ''
    if ($secret.Length) { $encrypted = ConvertFrom-SecureString $secret }
    [IO.File]::WriteAllText($keyFile, $encrypted)
    return [Net.NetworkCredential]::new('', $secret).Password
}

$mutex = [Threading.Mutex]::new($false, 'Local\ContextualLawLauncher')
if (!$mutex.WaitOne(0)) { Write-Host 'ContextualLaw dang khoi dong.'; return }
try {
    $jdk = Get-ChildItem -Path "$env:ProgramFiles\Java\jdk-*" -Directory |
        Sort-Object Name -Descending | Select-Object -First 1
    if ($jdk) { $env:JAVA_HOME = $jdk.FullName }
    if (!(Test-Path "$env:JAVA_HOME\bin\javac.exe")) { throw 'Can JDK 17 tro len. Kiem tra JAVA_HOME.' }
    $env:Path = "$env:JAVA_HOME\bin;$env:Path"
    $env:HF_HUB_OFFLINE = '1'
    $env:PYTHONUTF8 = '1'
    if (!$check) {
        New-Item -ItemType Directory -Force -Path $state | Out-Null
        $key = Get-LawKey
        if ($key) { Write-Host 'Da co khoa Gemini.' } else { Write-Host 'Tim kiem khong dung Gemini.' }
    }
    $env:LAW_GEMINI_API_KEY = $null
    Start-LawService 'PythonAI' $ai (Join-Path $app 'python_ai') 'python -m uvicorn main:app --host 127.0.0.1 --port 8000'
    if (!$check -and (Test-LawService $backend)) {
        Write-Host 'Backend dang chay. Neu vua doi khoa, hay dung backend cu va chay lai file nay.'
    }
    $env:LAW_GEMINI_API_KEY = $key
    Start-LawService 'Backend' $backend $app 'mvnw.cmd spring-boot:run'
    $env:LAW_GEMINI_API_KEY = $null
    Start-LawService 'Frontend' $web (Join-Path $app 'frontend') 'npm.cmd run dev -- --host localhost --port 5173 --strictPort'
    if (!$check) { Start-Process $web }
} finally {
    $mutex.ReleaseMutex()
    $mutex.Dispose()
}
