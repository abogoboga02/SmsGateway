param(
  [Parameter(Mandatory = $true)]
  [string]$GatewayUrl,
  [Parameter(Mandatory = $true)]
  [string]$ApiKey,
  [Parameter(Mandatory = $true)]
  [string]$To,
  [string]$Message = 'Pesan uji WilliamSMS',
  [ValidateSet(1, 2)]
  [int]$SimSlot = 1
)

$ErrorActionPreference = 'Stop'
$RequestId = [guid]::NewGuid().ToString()
$Headers = @{
  Authorization = "Bearer $ApiKey"
  'Idempotency-Key' = $RequestId
}
$Body = @{
  clientRequestId = $RequestId
  to = $To
  message = $Message
  simSlot = $SimSlot
} | ConvertTo-Json

Invoke-RestMethod -Method Post -Uri "$($GatewayUrl.TrimEnd('/'))/api/v1/messages" -Headers $Headers -ContentType 'application/json' -Body $Body
