# Istruzioni per chi lavora su questo repository (anche Claude)

Committente: Filippo Falsone (XAgile Srls). Si scrive in italiano, in modo semplice: chi legge non è uno sviluppatore.

## Procedura
- Ogni modifica va prima nell'ambiente di **prova**: ramo `prova`, zip `tools/crea_zip.sh VERSIONE "beta N"`, da caricare in /thegustibus-prova/docs/.
- Filippo prova. Solo dopo il suo via: backup, SQL in produzione, unione in `main`, `tools/crea_zip.sh VERSIONE`. Lo zip lo carica lui su OVH (/thegustibus/docs/).
- Oggi (dic 2026) Kaizen Docs usa il database Supabase `xfjwdjbfovpzmmotedoi` anche per il sito vero: ogni script SQL deve essere solo un'aggiunta compatibile con la versione in uso.
- Ogni nuovo script SQL: numerato in `database/`, rieseguibile, elencato in `database/LEGGIMI.txt`.
- Aggiornare `site/versione.json` (novità) a ogni versione.
- Prima di consegnare: `python3 test/esegui_tutte.py` deve passare; una prova per ogni funzione nuova.

## Sicurezza
- Mai chiavi segrete, codici di accesso, password o credenziali FTP nel repository o nel sito.
- Mai dati veri (manuali, numeri di telefono, nomi dei collaboratori) nel repository: solo dati inventati in `test/`.

## Cose da sapere sul codice
- `site/api.js`: tutte le chiamate al database (funzioni `man_*` con il token della sessione).
- `site/app.js`: interfaccia. Dalla 1.3.0 l'apertura usa `man_avvio` + `man_sezioni_attive` in parallelo e una copia salvata sul dispositivo (`localStorage` "kdocs-cache"), cancellata all'uscita.
- `site/split.js`: divide il .docx (convertito con mammoth) in sezioni.
