# GiraffeBench 2.0 im Astra-Fork

Der Generator arbeitet zusätzlich zum Classic-Build. Er aktualisiert auch die Classic-Versionslinks, den lokalen Einbettungskatalog und die gemeinsame Sitemap. Die Website bleibt statisch. Zum Ansehen genügt es, `v2/de.html` oder `v2/index.html` zu öffnen.

## Erste vier Läufe

Mit `python3 tools/build_v2.py` werden die vier geprüften Web-Ausgaben aus `g-4090-mutter-kalb` über `tools/waterhole-runs.json` geladen. Ein weiterer Batch ergänzt die vier Läufe. Ordnernamen dürfen sich nicht überschneiden. Der Generator prüft den SHA-256-Wert des Originalprompts.

Die Zeiten stammen aus dem Runner-Log. Bei Inkling 2 Mini mit pi zählen beide Modellversuche (1.031 s und 3.650 s). Der abgebrochene Infrastrukturversuch von Qwen4 mit OpenCode bleibt unberücksichtigt. Neue Tokens entsprechen der Gesamtzahl abzüglich Cache-Tokens. Die Freigabe erfasst nur, ob die Szene läuft.

## Läufe vorbereiten

Verwende einen eigenen, leeren Batch-Ordner außerhalb der Website. Der bestehende Runner unterstützt `--root` und `--prompt`. Lege den tatsächlich übergebenen Text als `_runner/prompt.txt` im Batch ab. Die Vorlage ist `v2/prompt.txt`. Bestehende Testordner mit anderen Prompts dürfen nicht umetikettiert werden. Der Import prüft den Batch-Text. Eine unabhängige Kontrolle der einzelnen Modellaufrufe kann er nicht leisten.

Der Import liest die originale `_runner/results.tsv` und veröffentlicht nur ausdrücklich ausgewählte Zeilen. `pi` steht für pi, `oc` für OpenCode. Für neue Läufe ergänzt dieser Befehl eine private Freigabetabelle, ohne vorhandene Zeilen zu ändern.

```sh
python3 tools/build_v2.py --batch "$BATCH" --review-sheet
```

Bearbeite `$BATCH/_runner/review.tsv`. Lass `status` für ungeprüfte Läufe leer. Mit `ok` erscheint die Szene in der Galerie und im Duell, mit `fail` nur in der Galerie. `name` bezeichnet das konkrete Setup und `model` die gemeinsame Gruppe der Modellrangliste. Beide verwenden standardmäßig die Modellkennung des Runners. Setze `open` bei offenen Gewichten und `extreme` bei einer 1- oder 2-Bit-Extremquantisierung auf 1. Letztere sind nur in der Einzelrangliste enthalten.

Ältere Tabellen dürfen zusätzliche Spalten hinter extreme enthalten. Diese bleiben beim Ergänzen erhalten und werden beim Import ignoriert.

Lege die geprüften Webdateien jedes freigegebenen Laufs in `v2/g/<folder>/` ab, für die Veröffentlichung auch das Standbild in `v2/bilder/<folder>.jpg`. Private Logs, Schlüssel und Rohdaten bleiben außerhalb der Website. Bei mehreren Versuchen mit demselben Ordner zuerst den gewerteten Versuch in einer separaten Batch-Kopie eindeutig auswählen.

```sh
python3 tools/build_v2.py --batch "$BATCH"
```

## Abstimmung freischalten

Bis zur Freischaltung zeigen die Duellseiten einen Hinweis und laden keine API. Bei mindestens zwei verschiedenen Modellen mit funktionierenden Szenen kann ein eigener Worker vorbereitet werden.

```sh
python3 tools/build_v2.py --batch "$BATCH" --worker-out "$BATCH/worker-v2-first" --worker-source "$DUEL_WORKER"
```

Das Ziel muss neu sein. Die Vorlage liest den vorhandenen Quellcode aus dem privaten Duell-Worker-Verzeichnis, das `--worker-source` angibt. Sie übernimmt den Bradley-Terry-Algorithmus und die beiden SQL-Dateien, aber weder Classic-Datenbankbindung noch Schlüssel. Die private Datei `_runner/waterhole-id.key` dauerhaft sichern und für alle späteren Exporte desselben 2.0-Pools beibehalten. Die Zuordnung von Ordner zu Lauf darf nach Abstimmungsbeginn nicht wechseln.

Für das Deployment eine neue leere D1-Datenbank für `giraffen-duell-v2` anlegen und den Platzhalter in der neuen wrangler.toml ersetzen. Nur in der neuen Datenbank zuerst `schema.sql`, dann `migrate-last.sql` ausführen. Einen eigenen SIGN_KEY sowie das zum öffentlichen Turnstile-Schlüssel passende TURNSTILE_SECRET im neuen Worker konfigurieren. Die voreingestellte PAGES_BASE erwartet die Szenen auf giraffebench.net unter /v2/g/. Für lokale Duelltests den neuen Worker auf Port 8788 und die Seite auf localhost:8791 betreiben.

Nach Prüfung des separaten Endpunkts `https://giraffen-duell-v2.ct3003.workers.dev` die Funktion für beide Sprachen aktivieren.

```sh
python3 tools/build_v2.py --batch "$BATCH" --live-duel
```

Mit `--ranking` holt der Build vorher den aktuellen Stand der Rangliste nach `tools/v2-ranking.json`. Daraus stammen Platz und Punkte auf den Karten sowie die Sortierung „Beste zuerst“. Die Galerie selbst fragt den Worker nicht ab. Einmal täglich erledigt das der GitHub-Job `.github/workflows/ranking.yml` mit `tools/refresh_ranking.py`: Er tauscht nur Plätze, Punkte und das Datum in der Methodik aus, committet nach main und startet den Pages-Build. Deshalb vor jedem Build erst `git pull --rebase` ausführen und beim Upload `--ranking` mitgeben. Die kleinen Vorschaubilder der Rangliste (`v2/bilder/klein`) erzeugt der Build mit `sips`, wenn sie fehlen.

Auch bei Folge-Builds `--live-duel` setzen, solange die Abstimmung geöffnet bleiben soll. Bei Ergänzungen den vollständigen Batch mit derselben Schlüsseldatei in ein neues Worker-Verzeichnis exportieren und die aktualisierte `src/runs.json` in den 2.0-Worker übernehmen. Die bestehende 1.0-Datenbank bleibt unberührt.

## Galerie und Einbettungen

Beide Galerien verwenden `gallery.js`, `compare.js` und `site.css`. Der 2.0-Generator liest die Filterleiste und die Dialoge aus der jeweiligen Classic-Startseite. Die Modellstammdaten der ersten beiden Setups, die SHA-256-Werte und die Vergleichstarife aus Classic stehen in `tools/waterhole-models.json`. Die Token- und Zeitangaben kommen aus den Waterhole-Läufen. Tempo bezeichnet die Anzahl der Ausgabetokens pro Sekunde Coding-Zeit. Die Stromschätzung verwendet die Lastaufnahme des Classic-Testrechners.

Der Build erzeugt die zweite Embed-Seite sowie die lokalen Kataloge beider Versionen. Über HTTP lädt jede Version ihre eigene `embed.json`, bei `file://` das benachbarte `embed-local.js`. Der im lokalen Dialog kopierte HTML-Code setzt die Veröffentlichung unter giraffebench.net bzw. giraffebench.net/v2/ voraus. Auf gehosteten Seiten verwendet er die tatsächlich geöffnete Basis-URL. Die Liste der Drittanbieter im Katalog muss bei neuen Szenen geprüft werden.
