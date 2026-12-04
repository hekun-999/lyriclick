<#
  把 lyriclick.online 从「NAS IPv6 直连」切到「Vercel」

  用法：
    .\cf-switch-to-vercel.ps1 -Token cfut_xxxx
    .\cf-switch-to-vercel.ps1 -Token cfut_xxxx -KeepNas      # 同时保留 nas.lyriclick.online -> NAS IPv6（推荐）
    .\cf-switch-to-vercel.ps1 -Token cfut_xxxx -DryRun       # 只看会发生什么，不改

  需要的 token 权限：Zone / DNS / Edit（只针对 lyriclick.online 这个 zone）
#>
param(
  [Parameter(Mandatory = $true)][string]$Token,
  [string]$ZoneName = 'lyriclick.online',
  [switch]$KeepNas,
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$api = 'https://api.cloudflare.com/client/v4'
$h = @{ Authorization = "Bearer $Token"; 'Content-Type' = 'application/json' }

function CF($method, $path, $body) {
  $p = @{ Method = $method; Uri = "$api$path"; Headers = $h; TimeoutSec = 30 }
  if ($body) { $p.Body = [Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Depth 6 -Compress)) }
  try {
    $r = Invoke-RestMethod @p
  } catch {
    # Invoke-RestMethod 会把 CF 的错误体吞掉 → 从 ErrorDetails 里捞出来，报清楚是鉴权还是参数问题
    $detail = ''
    try { $detail = $_.ErrorDetails.Message } catch {}
    $code = $null; try { $code = $_.Exception.Response.StatusCode.value__ } catch {}
    if (-not $detail) { $detail = '（Cloudflare 没返回详情 —— 通常=token 无效/过期，或权限没勾 Zone:DNS:Edit）' }
    throw "CF API $method $path 失败 (HTTP $code): $detail"
  }
  if (-not $r.success) { throw "CF API failed: $($r.errors | ConvertTo-Json -Compress)" }
  return $r.result
}

# --- 1. 找 zone ---
$zones = CF 'GET' "/zones?name=$ZoneName" $null
if (-not $zones -or $zones.Count -eq 0) { throw "token 看不到 $ZoneName（权限不对，或 token scope 没包含这个 zone）" }
$zoneId = $zones[0].id
Write-Host "[1] zone $ZoneName = $zoneId"

# --- 2. 摸清现有记录 ---
$recs = CF 'GET' "/zones/$zoneId/dns_records?per_page=100" $null
Write-Host "[2] 现有记录:"
$recs | ForEach-Object { Write-Host ("    {0,-6} {1,-28} {2,-45} proxied={3}" -f $_.type, $_.name, $_.content, $_.proxied) }

$rootAAAAs = $recs | Where-Object { $_.type -eq 'AAAA' -and ($_.name -eq $ZoneName -or $_.name -eq "www.$ZoneName") }
$nasIpv6 = ($rootAAAAs | Select-Object -First 1).content
if ($nasIpv6) { Write-Host "[3] 抓到 NAS 的 IPv6: $nasIpv6" } else { Write-Host "[3] 没抓到根域 AAAA（可能之前已经改过）" }

if ($DryRun) { Write-Host "[DRY RUN] 到此为止，未做任何修改"; return }

# --- 3. 规划：根域 A -> Vercel，www CNAME -> Vercel，根域 AAAA 删除（或转 nas）---
$targets = @(
  @{ type = 'A';     name = $ZoneName;       content = '76.76.21.21' }
  @{ type = 'CNAME'; name = "www.$ZoneName"; content = 'cname.vercel-dns.com' }
)

foreach ($t in $targets) {
  # 同一个名字上，别的类型会打架（CNAME 不能与 A/AAAA 共存）→ 先清掉该名字上的其余记录
  $clash = $recs | Where-Object {
    $_.name -eq $t.name -and ($_.type -ne $t.type) -and ($_.type -in @('A', 'AAAA', 'CNAME'))
  }
  foreach ($c in $clash) {
    if ($KeepNas -and $c.type -eq 'AAAA' -and $c.name -eq $ZoneName) {
      # 根域的 AAAA 不删，改挂到 nas 子域
      $body = @{ type = 'AAAA'; name = "nas.$ZoneName"; content = $c.content; ttl = 60; proxied = $false }
      CF 'POST' "/zones/$zoneId/dns_records" $body | Out-Null
      Write-Host "[4] AAAA $($c.content) -> 转挂 nas.$ZoneName ✅"
    }
    CF 'DELETE' "/zones/$zoneId/dns_records/$($c.id)" $null | Out-Null
    Write-Host "[4] 删除 $($c.type) $($c.name) $($c.content)"
  }

  $exist = $recs | Where-Object { $_.name -eq $t.name -and $_.type -eq $t.type } | Select-Object -First 1
  $body = @{ type = $t.type; name = $t.name; content = $t.content; ttl = 60; proxied = $false }
  if ($exist) {
    CF 'PUT' "/zones/$zoneId/dns_records/$($exist.id)" $body | Out-Null
    Write-Host "[5] 更新 $($t.type) $($t.name) -> $($t.content)（灰云）"
  } else {
    CF 'POST' "/zones/$zoneId/dns_records" $body | Out-Null
    Write-Host "[5] 新增 $($t.type) $($t.name) -> $($t.content)（灰云）"
  }
}

# --- 4. 回读确认 ---
Start-Sleep -Seconds 2
$after = CF 'GET' "/zones/$zoneId/dns_records?per_page=100" $null
Write-Host "[6] 改完:"
$after | ForEach-Object { Write-Host ("    {0,-6} {1,-28} {2,-45} proxied={3}" -f $_.type, $_.name, $_.content, $_.proxied) }
Write-Host "`n完成。DNS 有 60s TTL，等 1 分钟再访问：http://$ZoneName （或 https://$ZoneName，Vercel 自动发证书）"
