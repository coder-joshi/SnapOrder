import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

interface SyntheticLine {
  text: string;
  crossedOut?: boolean;
}

interface SyntheticSpec {
  filename: string;
  fontName: string;
  fontSize: number;
  bgHex: string;
  inkHex: string;
  ruled: boolean;
  slantDeg: number;
  lines: SyntheticLine[];
}

const EVAL_DIR = dirname(fileURLToPath(import.meta.url));
const IMAGES_DIR = resolve(EVAL_DIR, "images");

const SPECS: SyntheticSpec[] = [
  {
    filename: "synthetic-cursive.png",
    fontName: "Segoe Script",
    fontSize: 28,
    bgHex: "#FAF8F2",
    inkHex: "#1A3A7A",
    ruled: true,
    slantDeg: -1.5,
    lines: [
      { text: "2 Parle G 100g" },
      { text: "1 Amul Butter 500g" },
      { text: "1 Maggi" },
      { text: "Amul Milk 1L" },
      { text: "2 Dragon Fruit" },
    ],
  },
  {
    filename: "synthetic-block-caps.png",
    fontName: "Segoe Print",
    fontSize: 26,
    bgHex: "#F5F0E1",
    inkHex: "#1F1F1F",
    ruled: false,
    slantDeg: 1.2,
    lines: [
      { text: "3 TATA TEA GOLD 250G" },
      { text: "1 OREO 120G", crossedOut: true },
      { text: "2 MADHUR SUGAR 1KG" },
      { text: "1 NESCAFE" },
      { text: "1 AVOCADO OIL" },
    ],
  },
  {
    filename: "synthetic-low-light.png",
    fontName: "Ink Free",
    fontSize: 28,
    bgHex: "#B8B5AD",
    inkHex: "#2A2A2E",
    ruled: true,
    slantDeg: -2.5,
    lines: [
      { text: "2 Haldiram Aloo Bhujia 150g" },
      { text: "1 Amul Paneer 200g" },
      { text: "Amul Dahi 400g" },
      { text: "1 Good Day" },
      { text: "2 Oat Milk 1L" },
    ],
  },
  {
    filename: "synthetic-hindi-aliases.png",
    fontName: "Segoe Script",
    fontSize: 27,
    bgHex: "#FBF9F1",
    inkHex: "#1B3B82",
    ruled: true,
    slantDeg: 1.8,
    lines: [
      { text: "2x tata namak 1kg" },
      { text: "1 ashirvad atta 5kg" },
      { text: "1 chawal" },
      { text: "toor dal 1kg" },
      { text: "1 quinoa 500g" },
    ],
  },
  {
    filename: "synthetic-numbered-list.png",
    fontName: "Segoe Print",
    fontSize: 25,
    bgHex: "#F7F2E7",
    inkHex: "#2B2118",
    ruled: false,
    slantDeg: -1.0,
    lines: [
      { text: "1. 2 Fortune Oil 1 ltr" },
      { text: "2) 1 Rajdhani Besan 500gm" },
      { text: "- 3 maggie 70g" },
      { text: "4. 1 Kurkure" },
      { text: "5. 2 Almond Milk 1L" },
    ],
  },
  {
    filename: "synthetic-clean-all-matched.png",
    fontName: "Ink Free",
    fontSize: 28,
    bgHex: "#FFFFFF",
    inkHex: "#141414",
    ruled: true,
    slantDeg: 0.5,
    lines: [
      { text: "2 Tata Salt 1kg" },
      { text: "1 India Gate Basmati Rice 5kg" },
      { text: "2 Madhur Sugar 1kg" },
      { text: "1 Rajdhani Poha 500g" },
    ],
  },
];

function renderWithPowerShell(spec: SyntheticSpec, outPath: string): void {
  const linesJson = JSON.stringify(spec.lines).replace(/'/g, "''");
  const psScript = `
Add-Type -AssemblyName System.Drawing
$width = 900
$height = 560
$bmp = New-Object System.Drawing.Bitmap($width, $height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAlias

$bgColor = [System.Drawing.ColorTranslator]::FromHtml("${spec.bgHex}")
$g.Clear($bgColor)

if ($${spec.ruled}) {
  $linePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(70, 130, 170, 220), 1.5)
  for ($y = 85; $y -lt $height; $y += 72) {
    $g.DrawLine($linePen, 30, $y, $width - 30, $y)
  }
  $marginPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(80, 210, 90, 90), 1.5)
  $g.DrawLine($marginPen, 75, 20, 75, $height - 20)
}

$inkColor = [System.Drawing.ColorTranslator]::FromHtml("${spec.inkHex}")
$brush = New-Object System.Drawing.SolidBrush($inkColor)
$strikePen = New-Object System.Drawing.Pen($inkColor, 3.0)
$font = New-Object System.Drawing.Font("${spec.fontName}", ${spec.fontSize}, [System.Drawing.FontStyle]::Regular)

$g.TranslateTransform(90, 45)
$g.RotateTransform(${spec.slantDeg})

$lines = ConvertFrom-Json '${linesJson}'
$yPos = 0
foreach ($line in $lines) {
  $g.DrawString($line.text, $font, $brush, 0, $yPos)
  if ($line.crossedOut -eq $true) {
    $size = $g.MeasureString($line.text, $font)
    $midY = $yPos + ($size.Height * 0.52)
    $g.DrawLine($strikePen, -5, $midY, $size.Width + 5, $midY - 3)
    $g.DrawLine($strikePen, -3, $midY + 4, $size.Width + 3, $midY + 1)
  }
  $yPos += 72
}

$bmp.Save("${outPath.replace(/\\/g, "\\\\")}", [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$bmp.Dispose()
`;

  execFileSync(
    "powershell",
    ["-NoProfile", "-NonInteractive", "-Command", psScript],
    { stdio: "pipe" },
  );
}

export function generateSyntheticImages(force = false): string[] {
  mkdirSync(IMAGES_DIR, { recursive: true });
  const generated: string[] = [];

  for (const spec of SPECS) {
    const outPath = resolve(IMAGES_DIR, spec.filename);
    if (!force && existsSync(outPath)) {
      continue;
    }
    renderWithPowerShell(spec, outPath);
    generated.push(outPath);
  }

  return generated;
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const force = process.argv.includes("--force");
  const files = generateSyntheticImages(force);
  if (files.length === 0) {
    console.log("Synthetic images already exist. Pass --force to regenerate.");
  } else {
    for (const f of files) {
      console.log(`Generated ${f}`);
    }
  }
}
