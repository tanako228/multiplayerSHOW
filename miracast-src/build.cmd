@echo off
rem Build ..\miracast\mps-miracast.exe from receiver.cs
set N=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319
set M=%SystemRoot%\System32\WinMetadata
set OUT=%~dp0..\miracast
if not exist "%OUT%" mkdir "%OUT%"
"%N%\csc.exe" /nologo /codepage:65001 /optimize+ /platform:x64 /target:winexe /out:"%OUT%\mps-miracast.exe" /r:"%M%\Windows.Media.winmd" /r:"%M%\Windows.Foundation.winmd" /r:"%M%\Windows.Graphics.winmd" /r:"%M%\Windows.Storage.winmd" /r:"%M%\Windows.ApplicationModel.winmd" /r:"%M%\Windows.UI.winmd" /r:"%M%\Windows.System.winmd" /r:"%N%\System.Runtime.WindowsRuntime.dll" /r:"%N%\System.Runtime.dll" /r:"%N%\System.Runtime.InteropServices.WindowsRuntime.dll" /r:System.Windows.Forms.dll /r:System.Drawing.dll "%~dp0receiver.cs"
if errorlevel 1 exit /b 1
powershell -NoProfile -Command "$t=[IO.File]::ReadAllText('%~dp0receiver.cs').Replace(\"`r`n\",\"`n\"); $h=[BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($t))).Replace('-','').ToLower(); [IO.File]::WriteAllText('%OUT%\source.sha256',$h)"
