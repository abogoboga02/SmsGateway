param(
  [string]$NodePath = (Get-Command node).Source
)

$ErrorActionPreference = 'Stop'
$ProjectDirectory = Split-Path -Parent $PSScriptRoot
$ServerPath = Join-Path $ProjectDirectory 'src\server.js'
$Action = New-ScheduledTaskAction -Execute $NodePath -Argument ('"' + $ServerPath + '"') -WorkingDirectory $ProjectDirectory
$Trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$Principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName 'WilliamSMS Control' -Action $Action -Trigger $Trigger -Principal $Principal -Description 'Menjalankan scheduler lokal WilliamSMS setelah login.' -Force
Write-Output 'Startup WilliamSMS Control sudah dipasang.'

