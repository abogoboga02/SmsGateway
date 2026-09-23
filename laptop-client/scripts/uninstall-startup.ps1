$ErrorActionPreference = 'Stop'
Unregister-ScheduledTask -TaskName 'WilliamSMS Control' -Confirm:$false
Write-Output 'Startup WilliamSMS Control sudah dihapus.'

