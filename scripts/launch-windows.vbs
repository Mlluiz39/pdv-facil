Set shell = CreateObject("WScript.Shell")
shell.Run "wsl.exe -e bash -lc ""~/Development/projects/PdvReactNode/scripts/launch-app.sh""", 0, False
