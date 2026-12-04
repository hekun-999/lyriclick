<#
  公网验收：连测 5 次，报「成功 N/5 + 平均耗时」，并给局域网对照组
  用法：
    .\verify-public.ps1                                  # 默认测 https://lyriclick.online
    .\verify-public.ps1 -Base https://lyriclick.online
    .\verify-public.ps1 -Base http://192.168.31.231:8787  # 局域网对照
#>
param(
  [string]$Base = 'https://lyriclick.online',
  [int]$Rounds = 5
)

$ErrorActionPreference = 'Continue'
$tmp = Join-Path $env:TEMP ("lyrclick-verify-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $tmp | Out-Null

function Stat($label, $times, $ok, $total) {
  if ($ok -gt 0) {
    $avg = [math]::Round(($times | Measure-Object -Average).Average, 0)
    $min = ($times | Measure-Object -Minimum).Minimum
    $max = ($times | Measure-Object -Maximum).Maximum
    Write-Host ("  {0,-12} {1}/{2} 平均 {3}ms  (最快 {4} / 最慢 {5})" -f $label, $ok, $total, $avg, $min, $max)
  } else {
    Write-Host ("  {0,-12} 0/{1} 全部失败" -f $label, $total)
  }
}

Write-Host "`n=== 目标: $Base ===`n"

# ---------- 1. 首页 ----------
Write-Host "[首页 /]"
$t = @(); $ok = 0
for ($i = 1; $i -le $Rounds; $i++) {
  $r = curl.exe -s -o "$tmp\page.html" -m 30 -w "%{http_code} %{time_total}" "$Base/" 2>&1
  $parts = "$r" -split '\s+'
  $code = $parts[0]; $sec = [double]($parts[1] -replace ',', '.')
  $ms = [int]($sec * 1000)
  $size = (Get-Item "$tmp\page.html" -ErrorAction SilentlyContinue).Length
  if ($code -eq '200' -and $size -gt 10000) { $ok++; $t += $ms; Write-Host "  #$i 200 $([math]::Round($size/1KB))KB ${ms}ms" }
  else { Write-Host "  #$i FAIL code=$code size=$size ${ms}ms" }
}
Stat '首页' $t $ok $Rounds

# ---------- 2. 真实分词（越南语）----------
Write-Host "`n[分词 /api/split]"
$body = '{"langName":"Tiếng Việt","langCode":"vi","text":"Xin chào các bạn, hôm nay trời rất đẹp"}'
[IO.File]::WriteAllText("$tmp\split.json", $body, (New-Object Text.UTF8Encoding $false))
$t = @(); $ok = 0
for ($i = 1; $i -le $Rounds; $i++) {
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $res = curl.exe -s -m 60 -X POST "$Base/api/split" -H 'Content-Type: application/json' --data-binary "@$tmp\split.json" 2>&1
  $sw.Stop()
  $n = 0
  try { $n = ($res | ConvertFrom-Json).words.Count } catch {}
  if ($n -gt 0) { $ok++; $t += $sw.ElapsedMilliseconds; Write-Host "  #$i OK $n 个词 $($sw.ElapsedMilliseconds)ms" }
  else { Write-Host "  #$i FAIL $($sw.ElapsedMilliseconds)ms  $("$res".Substring(0, [Math]::Min(120, "$res".Length)))" }
}
Stat '分词' $t $ok $Rounds

# ---------- 3. 真实发音（泰语，只能走云端）----------
Write-Host "`n[发音 /api/tts 泰语]"
$tb = '{"text":"สวัสดี","langCode":"th","rate":1}'
[IO.File]::WriteAllText("$tmp\tts.json", $tb, (New-Object Text.UTF8Encoding $false))
$t = @(); $ok = 0
for ($i = 1; $i -le $Rounds; $i++) {
  $sw = [Diagnostics.Stopwatch]::StartNew()
  curl.exe -s -m 60 -X POST "$Base/api/tts" -H 'Content-Type: application/json' --data-binary "@$tmp\tts.json" -o "$tmp\o$i.mp3"
  $sw.Stop()
  $f = Get-Item "$tmp\o$i.mp3" -ErrorAction SilentlyContinue
  if ($f -and $f.Length -gt 1000) {
    $magic = ($([IO.File]::ReadAllBytes($f.FullName)[0..2] | ForEach-Object { $_.ToString('x2') }) -join '')
    $ok++; $t += $sw.ElapsedMilliseconds
    Write-Host "  #$i OK $([math]::Round($f.Length/1KB,1))KB magic=$magic $($sw.ElapsedMilliseconds)ms"
  } else {
    Write-Host "  #$i FAIL $($sw.ElapsedMilliseconds)ms size=$($f.Length)"
  }
}
Stat '发音' $t $ok $Rounds

Write-Host "`n判据：交互式应用单次 < 2 秒才算「可以交付」；首页 < 1 秒才不别扭。"
Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
