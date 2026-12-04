$ErrorActionPreference = 'Stop'
$root = 'D:\tools\piper'
$hf   = 'https://hf-mirror.com/rhasspy/piper-voices/resolve/main'
$gh   = 'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip'

New-Item -ItemType Directory -Force -Path $root, "$root\voices" | Out-Null

Write-Host '[1/2] piper binary (22MB)...'
if (!(Test-Path "$root\piper\piper.exe")) {
    curl.exe -L --retry 3 -o "$root\piper.zip" $gh
    tar.exe -xf "$root\piper.zip" -C $root
    Write-Host "  extracted: $(Test-Path "$root\piper\piper.exe")"
} else { Write-Host '  already present' }

Write-Host '[2/2] voice models...'
$models = @(
    @{ p = 'vi/vi_VN/vais1000/medium'; f = 'vi_VN-vais1000-medium' },
    @{ p = 'th/th_TH/tsync2/medium';   f = 'th_TH-tsync2-medium' },
    @{ p = 'id/id_ID/news_tts/medium'; f = 'id_ID-news_tts-medium' }
)
foreach ($m in $models) {
    foreach ($ext in @('.onnx', '.onnx.json')) {
        $name = $m.f + $ext
        $dst  = "$root\voices\$name"
        $need = (!(Test-Path $dst)) -or ((Get-Item $dst -ErrorAction SilentlyContinue).Length -lt 2000)
        if ($need) { Write-Host "  downloading $name"; curl.exe -L --retry 3 -o $dst "$hf/$($m.p)/$name" }
        $sz = if (Test-Path $dst) { [math]::Round((Get-Item $dst).Length / 1MB, 1) } else { 0 }
        Write-Host "  $name = $sz MB"
    }
}
Write-Host 'DONE'
