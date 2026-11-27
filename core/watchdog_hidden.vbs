' West VPN supervisor launcher: runs watchdog.bat fully hidden with logging.
' Invoked by scheduled task "West VPN Supervisor" every 2 minutes.
Option Explicit

Dim fso, sh, base, bat, logFile, cmdLine

Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")

base = fso.GetParentFolderName(WScript.ScriptFullName)
bat = fso.BuildPath(base, "watchdog.bat")
logFile = fso.BuildPath(base, "supervisor.log")

If Not fso.FileExists(bat) Then
    WScript.Quit 1
End If

If fso.FileExists(logFile) Then
    If fso.GetFile(logFile).Size > 1048576 Then
        fso.DeleteFile logFile, True
    End If
End If

sh.CurrentDirectory = base

cmdLine = "cmd /c " & Chr(34) & Chr(34) & bat & Chr(34) & " >> " & Chr(34) & logFile & Chr(34) & " 2>&1" & Chr(34)

sh.Run cmdLine, 0, False
WScript.Quit 0
