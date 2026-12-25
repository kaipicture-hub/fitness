# client_id-Seite

Inhalt dieses Ordners in das öffentliche Repo `<owner>.github.io` kopieren (inklusive `.nojekyll` und `.well-known/`),
danach unter Settings → Pages den Branch `main`, Ordner `/` wählen.

- `fitness/index.html`: client_id `https://<owner>.github.io/fitness/`.
- `.well-known/assetlinks.json`: Fingerabdruck (Nullen = Platzhalter) nach Keystore-Erzeugung ersetzen.
- `fitness/auth-callback.html`: Ziel des verifizierten App-Links (vorbereitet, in der App noch nicht aktiv).

Aktiv ist derzeit die Rückleitung über das Custom-Scheme `fitapp://auth-callback`.
