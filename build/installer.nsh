!macro customInstall
  ReadRegStr $R7 SHCTX "Software\Classes\gnode\shell\open\command" ""
  ${If} $R7 == ""
  ${OrIf} $R7 == '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" -- "%1"'
    WriteRegStr SHCTX "Software\Classes\gnode" "" "URL:gnode invitation"
    WriteRegStr SHCTX "Software\Classes\gnode" "URL Protocol" ""
    WriteRegStr SHCTX "Software\Classes\gnode\DefaultIcon" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
    WriteRegStr SHCTX "Software\Classes\gnode\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" -- "%1"'
  ${EndIf}
!macroend
!macro customUnInstall
  ReadRegStr $R7 SHCTX "Software\Classes\gnode\shell\open\command" ""
  ${If} $R7 == '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" -- "%1"'
    DeleteRegKey SHCTX "Software\Classes\gnode"
  ${EndIf}
!macroend
