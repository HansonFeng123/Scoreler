const {execFile}=require('node:child_process');
const path=require('node:path');

const helpers=`
using System;
using System.Runtime.InteropServices;
public static class ScorelerWidgetOrder {
 [DllImport("user32.dll")]
 private static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
 [DllImport("user32.dll")]
 private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
 [DllImport("user32.dll")]
 private static extern IntPtr GetShellWindow();
 [DllImport("user32.dll")]
 private static extern IntPtr GetWindow(IntPtr window, uint direction);
 public static bool Lower(long handle, uint owner) {
  IntPtr widget = new IntPtr(handle);
  uint actual;
  if (GetWindowThreadProcessId(widget, out actual) == 0 || actual != owner) return false;
  IntPtr shell = GetShellWindow();
  // Keep the widget above the desktop background and lower than application windows.
  IntPtr aboveShell = shell == IntPtr.Zero ? new IntPtr(1) : GetWindow(shell, 3);
  if (aboveShell == widget) return true;
  if (aboveShell == IntPtr.Zero) aboveShell = new IntPtr(1);
  const uint NoSize = 0x0001, NoMove = 0x0002, NoActivate = 0x0010;
  return SetWindowPos(widget, aboveShell, 0, 0, 0, 0, NoSize | NoMove | NoActivate);
 }
}
`;

function lowerDesktopWidget(win,signal){
 if(process.platform!=='win32'||win.isDestroyed()||!process.env.SystemRoot)return Promise.resolve(false);
 const buffer=win.getNativeWindowHandle();
 const handle=buffer.length>=8?buffer.readBigInt64LE():BigInt(buffer.readInt32LE());
 const source=`$ErrorActionPreference = 'Stop'
 Add-Type -TypeDefinition @'
${helpers}
'@
 if (-not [ScorelerWidgetOrder]::Lower(${handle}, ${process.pid})) { exit 1 }`;
 const encoded=Buffer.from(source,'utf16le').toString('base64');
 const shell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
 return new Promise(resolve=>execFile(shell,['-NoProfile','-NonInteractive','-EncodedCommand',encoded],
  {windowsHide:true,timeout:4500,signal},error=>resolve(!error)));
}

module.exports={lowerDesktopWidget};
