# Compile the native sheet into row runs so PixelFX works without an asynchronous image load.
Add-Type -AssemblyName System.Drawing
function Draw-PixelPreview($Dest, $Files, $Columns, $Size) {
  $canvas = [Drawing.Bitmap]::new($Columns*$Size, [int][Math]::Ceiling($Files.Count/$Columns)*$Size)
  $g = [Drawing.Graphics]::FromImage($canvas)
  $g.Clear([Drawing.Color]::FromArgb(20,18,40))
  $g.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
  $g.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
  $i=0
  foreach ($file in $Files) {
    $img=[Drawing.Bitmap]::new((Resolve-Path $file).Path)
    $g.DrawImage($img, ($i%$Columns)*$Size, [int][Math]::Floor($i/$Columns)*$Size, $Size,$Size)
    $img.Dispose()
    $i++
  }
  $canvas.Save((Join-Path $PWD $Dest), [Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $canvas.Dispose()
}
$ids='shield_knight','wild_colossus','shadow_assassin','gunblade_dancer','frost_mage','flame_mage','thunder_mage','tide_mage','life_priest','holy_bishop','curse_warlock','war_bard'
Draw-PixelPreview 'assets/libresprite/hero-roster.png' ($ids | ForEach-Object {"assets/pixel/heroes/$_.png"}) 4 128
$selected = foreach($id in 'wild_colossus','gunblade_dancer'){
  "assets/pixel/heroes/$id.png"
  foreach($n in 1..3){"assets/pixel/gear/${id}_$n.png"}
}
Draw-PixelPreview 'assets/libresprite/field-preview.png' $selected 4 128
Draw-PixelPreview 'assets/libresprite/inventory-preview.png' (Get-ChildItem assets/pixel/gear,assets/pixel/materials -Filter '*.png' | Sort-Object Name | ForEach-Object {$_.FullName}) 10 96
$sheet = [Drawing.Bitmap]::new((Resolve-Path 'assets/pixel/fx/shield-bash.png').Path)
$data=Get-Content 'assets/pixel/fx/shield-bash.json' -Raw | ConvertFrom-Json
$frames = [Collections.Generic.List[string]]::new()
$colors = [Collections.Generic.List[int]]::new()
foreach($fr in $data.frames){
  $b=$fr.frame
  $runs=[Collections.Generic.List[int]]::new()
  for($y=0;$y -lt $b.h;$y++){
    for($x=0;$x -lt $b.w;){
      $p=$sheet.GetPixel(($b.x+$x),($b.y+$y))
      $start=$x
      $x++
      if(!$p.A){continue}
      while($x -lt $b.w -and $sheet.GetPixel(($b.x+$x),($b.y+$y)).ToArgb() -eq $p.ToArgb()){$x++}
      $rgba=([int]$p.A -shl 24) -bor ([int]$p.B -shl 16) -bor ([int]$p.G -shl 8) -bor [int]$p.R
      if(!$colors.Contains($rgba)){$colors.Add($rgba)}
      $runs.Add($start-56);$runs.Add($y-48);$runs.Add($x-$start);$runs.Add($colors.IndexOf($rgba))
    }
  }
  if(!$runs.Count){throw 'Empty shield frame'}
  $frames.Add('['+($runs -join ',')+']')
}
$preview = [Drawing.Bitmap]::new(672,320)
$graphics = [Drawing.Graphics]::FromImage($preview)
$graphics.Clear([Drawing.Color]::FromArgb(20,18,40))
$i=0
foreach ($fr in $data.frames) {
  $b=$fr.frame
  $dest=[Drawing.Rectangle]::new(($i%6)*112,[int][Math]::Floor($i/6)*80,112,80)
  $graphics.DrawImage($sheet,$dest,$b.x,$b.y,112,80,[Drawing.GraphicsUnit]::Pixel)
  $i++
}
$preview.Save((Join-Path $PWD 'assets/libresprite/shield-bash-preview.png'),[Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose()
$preview.Dispose()
$sheet.Dispose()
$js="// Generated from assets/pixel/fx/shield-bash.png by export-field-art.ps1`nexport const colors=["+($colors -join ',')+"]; `nexport const durations=["+($data.frames.duration -join ',')+"]; `nexport const frames=[`n"+($frames -join ",`n")+"`n];`n"
[IO.File]::WriteAllText((Join-Path $PWD 'assets/pixelfx/fx/melee/_shield-frames.js'),$js.Replace('; ',";"),[Text.UTF8Encoding]::new($false))
