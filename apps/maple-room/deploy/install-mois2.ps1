# One-time setup for maple-room on MOIS2. Run in an admin PowerShell on MOIS2.
#   powershell -ExecutionPolicy Bypass -File <repo>\apps\maple-room\deploy\install-mois2.ps1
#
# What it does (idempotent, safe to re-run):
#   1. Creates C:\ProgramData\karmo-maple\{data,logs,repo}
#   2. Registers nssm service karmo-maple-room (LocalSystem, auto start, logs rotated)
#   3. Sets non-secret env in AppEnvironmentExtra (MAPLE_ROOM_DATA, PORT, HOST, NODE_ENV)
#   4. Restricts the service Parameters registry key to SYSTEM + Administrators
#      (the deploy workflow writes NEXON_API_KEY there), and the repo, data, logs folders likewise
# What it does NOT do:
#   - Clone code or start the service. The first run of deploy-maple-room.yml does both.
#   - Touch API keys. NEXON_API_KEY and RIOT_API_KEY are machine environment variables set from Dash
#     (Machines, Mois2). The app re-reads them, no restart needed (src/api-keys.ts).
#   - Touch MAPLE_ROOM_IP_SECRET. It comes from the GitHub secret of the same name on every deploy.
#     NEXON_API_KEY is also passed that way as a fallback until the move to Dash is finished.
#   - Make the owner secret (room creation, Riot ID add). The app makes it on first run (owner-secret.txt in the data folder).
#   - Touch karmo-maple-tunnel, karmolab-bot-prod, Cloudflared or laptop-ops.
# ASCII only on purpose: Windows PowerShell 5.1 misreads non-BOM UTF-8.

[CmdletBinding()]
param(
  [string]$ServiceName = 'karmo-maple-room',
  [string]$Root = 'C:\ProgramData\karmo-maple',
  [int]$Port = 4630
)

$ErrorActionPreference = 'Continue'

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw 'Run this in an elevated (admin) PowerShell.'
}

$nssm = (Get-Command nssm.exe -ErrorAction SilentlyContinue).Source
if (-not $nssm) { throw 'nssm.exe not found on PATH (winget install NSSM.NSSM).' }
$node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (-not $node) { throw 'node.exe not found on PATH.' }
$nodeVer = (& $node -v)
Write-Host "nssm: $nssm"
Write-Host "node: $node ($nodeVer)"
# The app runs .ts directly (type stripping) and needs node >= 22.18.
$m = [regex]::Match($nodeVer, '^v(\d+)\.(\d+)')
if (-not $m.Success -or [int]$m.Groups[1].Value -lt 22 -or ([int]$m.Groups[1].Value -eq 22 -and [int]$m.Groups[2].Value -lt 18)) {
  throw "node $nodeVer is too old. Need >= 22.18."
}

# 1. folders
$dataDir = Join-Path $Root 'data'
$logDir = Join-Path $Root 'logs'
$repoDir = Join-Path $Root 'repo'
$appDir = Join-Path $repoDir 'apps\maple-room'
foreach ($d in @($Root, $dataDir, $logDir, $repoDir)) {
  if (-not (Test-Path -LiteralPath $d)) { New-Item -ItemType Directory -Force -Path $d | Out-Null; Write-Host "created $d" }
}

# Port must be free unless our own service already holds it.
$listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) {
  $ownerPid = $listener.OwningProcess
  $svcPid = (Get-CimInstance Win32_Service -Filter "Name='$ServiceName'" -ErrorAction SilentlyContinue).ProcessId
  $children = @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$svcPid" -ErrorAction SilentlyContinue | ForEach-Object { $_.ProcessId })
  if (-not $svcPid -or ($children -notcontains $ownerPid)) {
    throw "Port $Port is already used by pid $ownerPid (not $ServiceName). Stop that first."
  }
}

# 2. service
if (-not (Get-Service -Name $ServiceName -ErrorAction SilentlyContinue)) {
  # AppParameters is the entry relative to AppDirectory. The deploy workflow re-sets all three every run.
  & $nssm install $ServiceName $node 'src\server.ts' | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "nssm install failed (exit $LASTEXITCODE)" }
  Write-Host "installed service $ServiceName"
} else {
  Write-Host "service $ServiceName already exists, updating settings"
}

$settings = @(
  @('AppDirectory', $appDir),
  @('DisplayName', 'Karmo Maple Room (maple.mascari4615.com)'),
  @('Description', 'Maple friend room web + API on 127.0.0.1:4630. Deployed by KarmoLab deploy-maple-room.yml.'),
  @('ObjectName', 'LocalSystem'),
  @('Start', 'SERVICE_AUTO_START'),
  @('AppStdout', (Join-Path $logDir 'stdout.log')),
  @('AppStderr', (Join-Path $logDir 'stderr.log')),
  @('AppRotateFiles', '1'),
  @('AppRotateOnline', '1'),
  @('AppRotateBytes', '10485760'),
  # nssm wants the subparameter as its own argument: nssm set <svc> AppExit Default Restart
  @('AppExit', 'Default', 'Restart'),
  @('AppRestartDelay', '5000'),
  @('AppThrottle', '10000'),
  # app drains in-flight work for up to 10s after Ctrl+C (SIGINT), then saves
  @('AppStopMethodConsole', '12000')
)
foreach ($s in $settings) {
  $rest = @($s[1..($s.Count - 1)])
  & $nssm set $ServiceName $s[0] @rest | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "nssm set $($s[0]) failed (exit $LASTEXITCODE)" }
}

# 3. non-secret env. The deploy workflow rewrites this list and appends NEXON_API_KEY.
$param = "HKLM:\SYSTEM\CurrentControlSet\Services\$ServiceName\Parameters"
$envList = @("MAPLE_ROOM_DATA=$dataDir", "PORT=$Port", 'HOST=127.0.0.1', 'NODE_ENV=production')
$existing = (Get-ItemProperty -Path $param -Name 'AppEnvironmentExtra' -ErrorAction SilentlyContinue).AppEnvironmentExtra
# Secret slots. Values come from GitHub secrets on each deploy; a re-run of this script keeps what is there.
#   NEXON_API_KEY             fallback only, the value set in Dash wins (remove after the move to Dash)
#   MAPLE_ROOM_IP_SECRET      IP pseudonym key secret (unset = in-memory key, IP limits reset on restart)
$secretNames = @('NEXON_API_KEY', 'MAPLE_ROOM_IP_SECRET')
foreach ($n in $secretNames) {
  $keep = @($existing | Where-Object { $_ -like "$n=*" })
  if ($keep.Count -gt 0) { $envList += $keep; Write-Host "kept existing $n entry (value not shown)" }
}
Set-ItemProperty -Path $param -Name 'AppEnvironmentExtra' -Value ([string[]]$envList) -Type MultiString -ErrorAction Stop
Write-Host "AppEnvironmentExtra: $($envList.Count) entries"

# 4. lock Parameters key: SYSTEM and Administrators only (default lets Users read service keys).
$acl = Get-Acl -Path $param
$acl.SetAccessRuleProtection($true, $false)
foreach ($rule in @($acl.Access)) { [void]$acl.RemoveAccessRule($rule) }
foreach ($who in @('NT AUTHORITY\SYSTEM', 'BUILTIN\Administrators')) {
  $rule = New-Object System.Security.AccessControl.RegistryAccessRule($who, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
  $acl.AddAccessRule($rule)
}
Set-Acl -Path $param -AclObject $acl -ErrorAction Stop
Write-Host 'Parameters key restricted to SYSTEM + Administrators'

# 5. lock repo, data, logs folders the same way. The service runs this code as LocalSystem,
#    and ProgramData lets Users create files by default. Root (tunnel config) is left as is.
foreach ($d in @($repoDir, $dataDir, $logDir)) {
  $facl = Get-Acl -LiteralPath $d
  $facl.SetAccessRuleProtection($true, $false)
  foreach ($rule in @($facl.Access)) { [void]$facl.RemoveAccessRule($rule) }
  foreach ($who in @('NT AUTHORITY\SYSTEM', 'BUILTIN\Administrators')) {
    $rule = New-Object System.Security.AccessControl.FileSystemAccessRule($who, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
    $facl.AddAccessRule($rule)
  }
  Set-Acl -LiteralPath $d -AclObject $facl -ErrorAction Stop
  Write-Host "$d restricted to SYSTEM + Administrators"
}

Write-Host ''
Write-Host 'Done. The service is registered but not started.'
Write-Host 'Next: trigger deploy (push to main under apps/maple-room, or'
Write-Host '  gh workflow run deploy-maple-room.yml --repo Mascari4615/KarmoLab --ref main)'
Write-Host "Then check: Invoke-WebRequest http://127.0.0.1:$Port/healthz -UseBasicParsing"
