#!/bin/bash
# Crea i pacchetti di Kaizen Docs da caricare su OVH.
#   tools/crea_zip.sh 1.3.0 "beta 1"  -> dist/kaizen-docs-prova_v1.3.0b1.zip  (cartella docs per /thegustibus-prova/)
#   tools/crea_zip.sh 1.3.0           -> anche dist/kaizen-docs_v1.3.0_produzione.zip (cartella docs per /thegustibus/)
# La cartella database/ e i test non vanno sul sito. Lo zip di produzione non contiene vendor/ (librerie già sul sito).
set -e
cd "$(dirname "$0")/.."
V="$1"; BETA="$2"
[ -z "$V" ] && { echo "uso: tools/crea_zip.sh VERSIONE [\"beta N\"]"; exit 1; }
ETI="$V"; [ -n "$BETA" ] && ETI="$V-beta${BETA#beta }"
CORTA="$V"; [ -n "$BETA" ] && CORTA="${V}b${BETA#beta }"
mkdir -p dist
prepara() { # $1 = cartella di lavoro, $2 = prova|produzione
  rm -rf "$1"; mkdir -p "$1/docs"; cp -r site/* "$1/docs/"
  sed -i "s/__VERSIONE__/$ETI/g" "$1/docs/index.html"
  python3 - "$1/docs/versione.json" "$ETI" <<'PY'
import json,sys
p,e=sys.argv[1],sys.argv[2];v=json.load(open(p));v['versione']=e;json.dump(v,open(p,'w'),ensure_ascii=False,indent=2)
PY
  if [ "$2" = prova ]; then sed -i "s/DEMO: false/DEMO: false,\n  AMBIENTE: 'prova'/" "$1/docs/config.js"; fi
  # dalla 2.0 il sito vero usa il database della App Kaizen (produzione); la chiave è quella pubblica
  if [ "$2" = produzione ]; then
    sed -i "s#https://xfjwdjbfovpzmmotedoi.supabase.co#https://duvhbvmiimwytxtnnbnx.supabase.co#; s#sb_publishable_f81ZydQFBMcYAi0efhiREg_nYP4vPPz#sb_publishable_mRDFaZxpkoBOAUFOAG39KA_NCi4XCEj#" "$1/docs/config.js"
    grep -q duvhbvmiimwytxtnnbnx "$1/docs/config.js" || { echo "config.js non è quello di produzione"; exit 1; }
  fi
}
T=$(mktemp -d)
prepara "$T/prova" prova
(cd "$T/prova" && zip -qr - docs) > "dist/kaizen-docs-prova_v$CORTA.zip"
echo "Creato dist/kaizen-docs-prova_v$CORTA.zip"
if [ -z "$BETA" ]; then
  prepara "$T/prod" produzione
  # in produzione le librerie (vendor/) sono già sul sito: non si toccano, così restano quelle collaudate
  rm -rf "$T/prod/docs/vendor"
  (cd "$T/prod" && zip -qr - docs) > "dist/kaizen-docs_v${V}_produzione.zip"
  echo "Creato dist/kaizen-docs_v${V}_produzione.zip"
fi
rm -rf "$T"
