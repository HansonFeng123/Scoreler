import {execFile} from 'node:child_process';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';

// Render only pages without a text layer. The Windows OCR engine uses installed
// languages and never sends the document or its page images to a service.
const winOcr = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
$null = [Windows.Data.Pdf.PdfDocument,Windows.Data.Pdf,ContentType=WindowsRuntime]
$null = [Windows.Data.Pdf.PdfPageRenderOptions,Windows.Data.Pdf,ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Globalization.Language,Windows.Globalization,ContentType=WindowsRuntime]
$methods = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
$asyncOp = $methods | Where-Object { $_.IsGenericMethod -and $_.GetGenericArguments().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq ('IAsyncOperation' + [char]96 + '1') }
$asyncAction = $methods | Where-Object { -not $_.IsGenericMethod -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' }
function Await($operation, [type]$resultType) {
  $task = if ($resultType) { $asyncOp.MakeGenericMethod($resultType).Invoke($null, @($operation)) } else { $asyncAction.Invoke($null, @($operation)) }
  $task.GetAwaiter().GetResult()
}
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
$englishLanguage = [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages | Where-Object { $_.LanguageTag -match '^en(-|$)' } | Select-Object -First 1
$english = if ($englishLanguage -and $engine -and $engine.RecognizerLanguage.LanguageTag -notmatch '^en(-|$)') {
  [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($englishLanguage)
}
if (!$engine) { throw 'No Windows OCR language is installed.' }
$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:SCORELER_OCR_PDF)) ([Windows.Storage.StorageFile])
$pdf = Await ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
$pages = @(foreach ($number in ($env:SCORELER_OCR_PAGES | ConvertFrom-Json)) {
  $page = $pdf.GetPage($number - 1)
  $stream = [Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
  $bitmap = $null
  try {
    $options = [Windows.Data.Pdf.PdfPageRenderOptions]::new()
    $options.IsIgnoringHighContrast = $true
    $ratio = [Math]::Min(4, [Math]::Min(2800, [Windows.Media.Ocr.OcrEngine]::MaxImageDimension) / [Math]::Max($page.Size.Width, $page.Size.Height))
    $options.DestinationWidth = [uint32][Math]::Max(1, [Math]::Floor($page.Size.Width * $ratio))
    $options.DestinationHeight = [uint32][Math]::Max(1, [Math]::Floor($page.Size.Height * $ratio))
    $null = Await ($page.RenderToStreamAsync($stream, $options)) $null
    $stream.Seek(0)
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    if ($english) {
      $letters = [regex]::Matches($result.Text, '\p{L}').Count
      # Three adjacent non-Latin letters are stronger evidence than stray
      # characters misread from English italics or punctuation.
      $nativeLetters = 0
      foreach ($match in [regex]::Matches($result.Text, '(?:(?!\p{IsBasicLatin}|\p{IsLatin-1Supplement})\p{L}){3,}')) {
        $nativeLetters += $match.Length
      }
      # Decide per page so an English preface does not override later Chinese pages.
      if ($nativeLetters -lt [Math]::Max(12, $letters * 0.12)) {
        $alternate = Await ($english.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
        if ([regex]::Matches($alternate.Text, '\b[A-Za-z]{3,}\b').Count -ge 20) {
          $result = $alternate
        }
      }
    }
    @{pageNumber=$number; text=($result.Lines.Text -join [char]10)}
  } catch {
    @{pageNumber=$number; text=""}
  } finally {
    if ($bitmap) { $bitmap.Dispose() }
    $stream.Dispose()
    $page.Dispose()
  }
})
ConvertTo-Json -InputObject $pages -Compress
`;
const script = Buffer.from(winOcr, 'utf16le').toString('base64');
const run = promisify(execFile);
let waitForSlot: Promise<unknown> = Promise.resolve();
export const MAX_OCR_PAGES = 80;

export function recognizePdfPages(path: string, pages: number[]): Promise<Map<number, string>> {
 if(process.platform!=='win32')return Promise.reject(new Error('Automatic scan OCR currently requires Windows.'));
 const task=waitForSlot.then(async()=>{
  const powershell=join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  try{
   const {stdout}=await run(powershell,['-NoProfile','-NonInteractive','-EncodedCommand',script],{
    windowsHide:true,timeout:420_000,maxBuffer:12*1024*1024,
    env:{...process.env,SCORELER_OCR_PDF:resolve(path),SCORELER_OCR_PAGES:JSON.stringify(pages.slice(0,MAX_OCR_PAGES))},
   });
   const result=JSON.parse(stdout) as {pageNumber:number;text:string}[];
   return new Map(result.filter(page=>typeof page.text==='string'&&page.text.trim()).map(page=>[page.pageNumber,page.text.trim()]));
  }catch{
   throw new Error('Windows OCR could not finish. Check that a Windows OCR language is installed and that the PDF opens, then try again.');
  }
 });
 waitForSlot=task.catch(()=>{});
 return task;
}
