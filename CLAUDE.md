# Istruzioni per chi lavora su questo repository (anche Claude)

Committente: Filippo Falsone (XAgile Srls). Si scrive in italiano, in modo semplice: chi legge non è uno sviluppatore.

## Procedura
- Ogni modifica va prima nell'ambiente di **prova**: ramo `prova`, zip `tools/crea_zip.sh VERSIONE "beta N"`, da caricare in /thegustibus-prova/docs/.
- Filippo prova. Solo dopo il suo via: backup, SQL in produzione, unione in `main`, `tools/crea_zip.sh VERSIONE`. Lo zip lo carica lui su OVH (/thegustibus/docs/).
- Fino al passaggio alla 2.0 il sito vero (1.x) usa il database Supabase `xfjwdjbfovpzmmotedoi`: ogni script SQL lì deve essere solo un'aggiunta compatibile con la versione in uso. Dalla 2.0 il sito vero usa il database della App Kaizen (`duvhbvmiimwytxtnnbnx`): script solo dopo il backup di Filippo.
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
- Dalla 2.0 (`ACCESSO: 'email'` in config.js): accesso Supabase con email e password (stesso account della App Kaizen, `pw_set` nei metadati come nella App), funzioni `kd_*` (script 10) senza token: chi sei lo dice l'email dell'accesso. Reparti = aree delle `categorie`; referente = A o R in `raci`. Lo zip di produzione punta al database della App Kaizen (`duvhbvmiimwytxtnnbnx`).
- Prove 2.0: `test/prova_reparti.mjs` (database) e `test/prova_email.py` (sito, con `test/server_email.mjs` che finge l'accesso).
