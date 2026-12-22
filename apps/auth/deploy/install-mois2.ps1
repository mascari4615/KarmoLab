# One-time setup for the Karmo account server on MOIS2. Run in an admin PowerShell on MOIS2.
#   powershell -ExecutionPolicy Bypass -File <repo>\apps\auth\deploy\install-mois2.ps1
#
# What it does (idempotent, safe to re-run):
#   1. Creates C:\ProgramData\karmo-auth\{data,logs,repo}
#   2. Registers nssm service karmo-auth (LocalSystem, auto start, logs rotated)
#   3. Sets non-secret env in AppEnvironmentExtra, keeps secret entries that are already there
#   4. Restricts the service Parameters registry key and the data folders to SYSTEM + Administrators
# What it does NOT do:
#   - Clone code or start the service. The first enabled run of deploy-auth.yml does both.
#   - Create the database. The server refuses to start without data\auth.db.
#     Run the migration first (apps/auth/README.md, "Cutover").
#   - Set secrets. They come from GitHub secrets on each deploy.
#   - Touch tunnels, DNS or karmolab-bot-prod.
# ASCII only on purpose: Windows PowerShell 5.1 misreads non-BOM UTF-8.

[CmdletBinding()]
param(
  [string]$ServiceName = 'karmo-auth',
  [string]$Root = 'C:\ProgramData\karmo-auth',
  [int]$PublicPort = 4640,
  [int]$InternalPort = 4641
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
# The app runs .ts directly and uses node:sqlite, needs node >= 22.18.
$m = [regex]::Match($nodeVer, '^v(\d+)\.(\d+)')
if (-not $m.Success -or [int]$m.Groups[1].Value -lt 22 -or ([int]$m.Groups[1].Value -eq 22 -and [int]$m.Groups[2].Value -lt 18)) {
  throw "node $nodeVer is too old. Need >= 22.18."
}

$dataDir = Join-Path $Root 'data'
$logDir = Join-Path $Root 'logs'
$repoDir = Join-Path $Root 'repo'
$appDir = Join-Path $repoDir 'apps\auth'
foreach ($d in @($Root, $dataDir, $logDir, $repoDir)) {
  if (-not (Test-Path -LiteralPath $d)) { New-Item -ItemType Directory -Force -Path $d | Out-Null; Write-Host "created $d" }
}

# Ports must be free unless our own service already holds them.
$svcPid = (Get-CimInstance Win32_Service -Filter "Name='$ServiceName'" -ErrorAction SilentlyContinue).ProcessId
$children = @()
if ($svcPid) { $children = @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$svcPid" -ErrorAction SilentlyContinue | ForEach-Object { $_.ProcessId }) }
foreach ($port in @($PublicPort, $InternalPort)) {
  $listener = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($listener -and ($children -notcontains $listener.OwningProcess)) {
    throw "Port $port is already used by pid $($listener.OwningProcess) (not $ServiceName). Stop that first."
  }
}

if (-not (Get-Service -Name $ServiceName -ErrorAction SilentlyContinue)) {
  & $nssm install $ServiceName $node 'src\server.ts' | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "nssm install failed (exit $LASTEXITCODE)" }
  Write-Host "installed service $ServiceName"
} else {
  Write-Host "service $ServiceName already exists, updating settings"
}

$settings = @(
  @('AppParameters', '--disable-warning=ExperimentalWarning src\server.ts'),
  @('AppDirectory', $appDir),
  @('DisplayName', 'Karmo account server (auth.mascari4615.com)'),
  @('Description', 'Identity server on 127.0.0.1:4640 (public via tunnel) and 4641 (internal). Deployed by deploy-auth.yml.'),
  @('ObjectName', 'LocalSystem'),
  @('Start', 'SERVICE_AUTO_START'),
  @('AppStdout', (Join-Path $logDir 'stdout.log')),
  @('AppStderr', (Join-Path $logDir 'stderr.log')),
  @('AppRotateFiles', '1'),
  @('AppRotateOnline', '1'),
  @('AppRotateBytes', '10485760'),
  @('AppExit', 'Default', 'Restart'),
  @('AppRestartDelay', '5000'),
  @('AppThrottle', '10000')
)
foreach ($s in $settings) {
  $rest = @($s[1..($s.Count - 1)])
  & $nssm set $ServiceName $s[0] @rest | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "nssm set $($s[0]) failed (exit $LASTEXITCODE)" }
}

# Non-secret env. Secret entries already present are kept (the deploy workflow writes them).
$param = "HKLM:\SYSTEM\CurrentControlSet\Services\$ServiceName\Parameters"
$envList = @("AUTH_DATA=$dataDir", "AUTH_PUBLIC_PORT=$PublicPort", "AUTH_INTERNAL_PORT=$InternalPort", 'NODE_ENV=production')
$existing = (Get-ItemProperty -Path $param -Name 'AppEnvironmentExtra' -ErrorAction SilentlyContinue).AppEnvironmentExtra
foreach ($n in @('CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'ADMIN_IDS', 'AUTH_KEY_KL', 'AUTH_KEY_KARMOGG')) {
  $keep = @($existing | Where-Object { $_ -like "$n=*" })
  if ($keep.Count -gt 0) { $envList += $keep; Write-Host "kept existing $n entry (value not shown)" }
}
Set-ItemProperty -Path $param -Name 'AppEnvironmentExtra' -Value ([string[]]$envList) -Type MultiString -ErrorAction Stop
Write-Host "AppEnvironmentExtra: $($envList.Count) entries"

# Lock the Parameters key: SYSTEM and Administrators only (default lets Users read service keys).
$acl = Get-Acl -Path $param
$acl.SetAccessRuleProtection($true, $false)
foreach ($rule in @($acl.Access)) { [void]$acl.RemoveAccessRule($rule) }
foreach ($who in @('NT AUTHORITY\SYSTEM', 'BUILTIN\Administrators')) {
  $rule = New-Object System.Security.AccessControl.RegistryAccessRule($who, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
  $acl.AddAccessRule($rule)
}
Set-Acl -Path $param -AclObject $acl -ErrorAction Stop
Write-Host 'Parameters key restricted to SYSTEM + Administrators'

# The service runs this code as LocalSystem and the data is identity data.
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
Write-Host 'Next: create the database (apps/auth/README.md, Cutover), then set the repo variable'
Write-Host '  AUTH_DEPLOY_ENABLED=true and run deploy-auth.yml.'
