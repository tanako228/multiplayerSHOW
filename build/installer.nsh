; Свой шаг удаления программы (подключается из package.json → build.nsis.include).
; При удалении спрашивает, стереть ли и данные программы: песни, презентации, профили, Библии, настройки,
; кэш и логи. При обновлении (старая версия удаляется молча перед установкой новой) не спрашивает и
; ничего не трогает. При тихом удалении (/S) данные остаются (/SD IDNO).
; Что удаляется (всё — у текущего пользователя Windows):
;   %APPDATA%\MP Show            — папка данных (там же кэш и логи Chromium)
;   %APPDATA%\church-presenter   — ссылка на неё со старым именем (или старая папка, если перенос не удался)
;   %APPDATA%\multiplayerSHOW, %APPDATA%\mp-show — стандартные папки Electron, если появились
;   %LOCALAPPDATA%\mp-show-updater — скачанные обновления
; Резервная копия, которую человек сам выбрал (папка на диске), и данные в облаке Google не удаляются.

!macro customUnInstall
  ${ifNot} ${isUpdated}
    ${if} $LANGUAGE == 1049
      StrCpy $R8 "Удалить также все данные программы?$\r$\n$\r$\nПесни, презентации, плейлисты, профили, переводы Библии, настройки, кэш и логи будут стёрты с этого компьютера без возможности вернуть.$\r$\n$\r$\nРезервная копия в выбранной вами папке и данные в облаке останутся.$\r$\n$\r$\n«Нет» — данные останутся на компьютере и подхватятся, если установить программу снова."
    ${elseif} $LANGUAGE == 1061
      StrCpy $R8 "Kas kustutada ka kõik programmi andmed?$\r$\n$\r$\nLaulud, esitlused, esitusloendid, profiilid, piiblitõlked, seaded, vahemälu ja logid kustutatakse sellest arvutist jäädavalt.$\r$\n$\r$\nVarukoopia teie valitud kaustas ja andmed pilves jäävad alles.$\r$\n$\r$\n„Ei” — andmed jäävad arvutisse ja on olemas, kui programmi uuesti paigaldate."
    ${else}
      StrCpy $R8 "Also delete all program data?$\r$\n$\r$\nSongs, presentations, playlists, profiles, Bible translations, settings, cache and logs will be permanently erased from this computer.$\r$\n$\r$\nThe backup in the folder you chose and your cloud data are kept.$\r$\n$\r$\n“No” — the data stays on this computer and is picked up if you install the program again."
    ${endIf}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "$R8" /SD IDNO IDYES mpsWipe IDNO mpsKeep
    mpsWipe:
      ; данные Electron всегда у текущего пользователя, даже если программа ставилась «для всех»
      SetShellVarContext current
      RMDir /r "$APPDATA\MP Show"
      ; старое имя: сначала пробуем убрать саму ссылку (папка, на которую она вела, уже удалена);
      ; если это была настоящая папка со старыми данными — удаляем её целиком
      RMDir "$APPDATA\church-presenter"
      ${if} ${FileExists} "$APPDATA\church-presenter\*.*"
        RMDir /r "$APPDATA\church-presenter"
      ${endIf}
      RMDir /r "$APPDATA\multiplayerSHOW"
      RMDir /r "$APPDATA\mp-show"
      RMDir /r "$LOCALAPPDATA\mp-show-updater"
      ${if} $installMode == "all"
        SetShellVarContext all
      ${endIf}
    mpsKeep:
  ${endIf}
!macroend
