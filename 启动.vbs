Option Explicit
' Double-click launcher: starts the local preview server with no console window,
' then opens the browser. All logic lives in start.ps1 (same folder).
Dim fso, sh, dir, ps1, sysroot, exe, cmd

Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")

dir = fso.GetParentFolderName(WScript.ScriptFullName)
ps1 = dir & "\start.ps1"

If Not fso.FileExists(ps1) Then
  MsgBox "start.ps1 is missing next to this launcher." & vbCrLf & vbCrLf & dir, 16, "Launch failed"
  WScript.Quit 1
End If

sysroot = sh.ExpandEnvironmentStrings("%SystemRoot%")
exe = sysroot & "\System32\WindowsPowerShell\v1.0\powershell.exe"
If Not fso.FileExists(exe) Then exe = "powershell.exe"

cmd = """" & exe & """" & " -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & ps1 & """"
sh.Run cmd, 0, False
