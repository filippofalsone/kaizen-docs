# Kaizen Docs

Piattaforma di XAgile per consultare online i manuali operativi di The Gustibus:
indice cliccabile, ricerca su tutti i manuali, accesso con numero di cellulare e
codice, filigrana personale, presa visione delle revisioni, schede PDF senza download.

- Sito: www.xagile.eu/thegustibus/docs/ (prova: www.xagile.eu/thegustibus-prova/docs/)
- Database: Supabase, tabelle e funzioni con prefisso `man_`

## Cartelle
- `site/` — il sito (HTML, CSS e JavaScript senza framework; librerie in `site/vendor/`)
- `database/` — script SQL (vedi `database/LEGGIMI.txt`)
- `test/` — prove automatiche con un database in memoria e dati inventati
- `tools/crea_zip.sh` — crea i pacchetti da caricare su OVH

## Prove
```
cd test && npm i && cd ..
python3 test/esegui_tutte.py
```

## Versioni
Lo storico è in `site/versione.json` (lo stesso che l'app mostra cliccando su "Kaizen Docs by XAgile").
